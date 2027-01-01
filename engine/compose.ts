import {
  degrees,
  PDFDocument,
  type PDFEmbeddedPage,
  type PDFImage,
  type PDFPage,
  PrintScaling,
  rgb,
} from "@cantoo/pdf-lib";
import { MM, type Rect, type Size, toPdfBox } from "./geometry.ts";
import type { Label } from "./layouts.ts";
import { planSheets, type Slots } from "./sheets.ts";

/** A page with labels of one size, side by side. With one label, it is a label of its own. */
export interface Paper {
  widthMm: number;
  heightMm: number;
  columns: number;
  rows: number;
}

/** The papers of the website. */
const PAPERS = {
  "a4-2x2": { widthMm: 210, heightMm: 297, columns: 2, rows: 2 },
  "4x6": { widthMm: 101.6, heightMm: 152.4, columns: 1, rows: 1 },
} satisfies Record<string, Paper>;

export type OutputFormat = keyof typeof PAPERS;

export interface ComposeOptions {
  /** A name for a common paper, or any other paper. */
  format?: OutputFormat | Paper;
  /** Free slots on each planned sheet. Extra labels go on new sheets. Ignored when a page has one label. */
  plannedSheets?: readonly Slots[];
  /** Draw cutting lines between the labels on a sheet. */
  dividers?: boolean;
  /**
   * Space to keep free around each label, from 0 to 20 mm. Full pages ignore it.
   * Defaults to 5 mm on sheets and 2 mm on single labels.
   */
  marginMm?: number;
  /** Moves labels and cutting lines, for a printer that prints a little off. Full pages stay where they are. */
  offsetMm?: Offset;
}

/** How far to move the print, from -10 to 10 mm each way. */
export interface Offset {
  right: number;
  down: number;
}

/** A source PDF that cannot be used. The message is meant for the user. */
export class SourcePdfError extends Error {}

const A4: Size = { width: 210 * MM, height: 297 * MM };
/** Most desktop printers cannot print closer than 5 mm to the edge. */
const SHEET_MARGIN_MM = 5;
const LABEL_MARGIN_MM = 2;
const MAX_MARGIN_MM = 20;
export const MAX_OFFSET_MM = 10;
/** Height of a note in points, and the space it takes with the gap above it. */
const NOTE = { height: 12, space: 14 };

/**
 * Build the PDF to print. Labels keep their original size unless they are too
 * large for the space, and stay vector graphics. Pictures fill the space. A note
 * goes below its label and never on it. Full pages follow the labels.
 */
export async function composeLabels(labels: readonly Label[], options: ComposeOptions = {}): Promise<Uint8Array> {
  const { plannedSheets = [], dividers = false } = options;
  const paper = toPaper(options.format);
  const { size } = paper;
  const margin = toMargin(options.marginMm, paper);
  const offset = toOffset(options.offsetMm);

  const output = await createOutput();

  const embedded = await embedLabels(output, labels);
  const stickers = embedded.filter(({ label }) => !label.fullPage);

  const perSheet = paper.columns * paper.rows;
  const remaining = [...stickers];
  for (const slots of planSheets(stickers.length, perSheet > 1 ? plannedSheets : [], perSheet)) {
    if (!remaining.length) {
      break;
    }
    const page = output.addPage([size.width, size.height]);
    for (const slot of slots) {
      const item = remaining.shift();
      if (item) {
        drawInside(page, item, move(slotArea(slot, paper), offset), margin);
      }
    }
    if (dividers) {
      drawDividers(page, paper, offset);
    }
  }

  for (const item of embedded.filter(({ label }) => label.fullPage)) {
    const { width, height } = item.label.crop;
    // A dispatch note is wider than high but still fits upright, also one from a Letter page.
    const sheet = width > height && width > A4.width * 1.1 ? { width: A4.height, height: A4.width } : A4;
    // Forms have margins of their own, but a picture can have ink up to its edge.
    const edge = item.label.image ? SHEET_MARGIN_MM * MM : 0;
    drawInside(output.addPage([sheet.width, sheet.height]), item, wholeArea(sheet), edge);
  }

  return output.save();
}

/** An empty PDF that viewers do not shrink, which would move labels off their stock. */
export async function createOutput(): Promise<PDFDocument> {
  const output = await PDFDocument.create();
  output.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  return output;
}

interface PaperInPoints {
  size: Size;
  columns: number;
  rows: number;
}

export function toPaper(format: OutputFormat | Paper = "a4-2x2"): PaperInPoints {
  const { widthMm, heightMm, columns, rows } = typeof format === "string" ? PAPERS[format] : format;
  if (![widthMm, heightMm, columns, rows].every((value) => value > 0 && Number.isFinite(value))) {
    throw new RangeError("The paper needs a size and at least one label.");
  }
  return { size: { width: widthMm * MM, height: heightMm * MM }, columns, rows };
}

/** The margin in points. */
export function toMargin(marginMm: number | undefined, { size, columns, rows }: PaperInPoints): number {
  const wanted = marginMm ?? (columns * rows > 1 ? SHEET_MARGIN_MM : LABEL_MARGIN_MM);
  if (!(wanted >= 0 && wanted <= MAX_MARGIN_MM)) {
    throw new RangeError(`The margin must be from 0 to ${MAX_MARGIN_MM} mm.`);
  }
  if (Math.min(size.width / columns, size.height / rows - NOTE.space) <= wanted * MM * 2) {
    throw new RangeError("The margin leaves no space for the label.");
  }
  return wanted * MM;
}

/** The offset in points, in PDF coordinates. */
export function toOffset({ right, down }: Offset = { right: 0, down: 0 }): { x: number; y: number } {
  if (![right, down].every((mm) => Math.abs(mm) <= MAX_OFFSET_MM)) {
    throw new RangeError(`The offset must be from -${MAX_OFFSET_MM} to ${MAX_OFFSET_MM} mm.`);
  }
  return { x: right * MM, y: -down * MM };
}

interface EmbeddedLabel {
  label: Label;
  content: PDFEmbeddedPage;
  /** Clockwise turn from user space to the upright label. */
  rotation: number;
  note: PDFImage | null;
}

async function embedLabels(output: PDFDocument, labels: readonly Label[]): Promise<EmbeddedLabel[]> {
  const results = new Map<Label, EmbeddedLabel>();

  for (const source of new Set(labels.map((label) => label.source))) {
    const pdf = await openSource(source);
    const items = labels
      .filter((label) => label.source === source)
      .map((label) => {
        const page = pdf.getPage(label.pageIndex);
        const pageRotation = normalizeAngle(page.getRotation().angle);
        return {
          label,
          page,
          box: toPdfBox(label.crop, visibleBox(page), pageRotation),
          rotation: normalizeAngle(pageRotation - label.turn),
        };
      });
    // Embedding a whole file at once lets its labels share fonts and images.
    const contents = await output.embedPages(
      items.map(({ page }) => page),
      items.map(({ box }) => box),
    );
    for (const [index, { label, rotation }] of items.entries()) {
      const note = label.note && !label.fullPage ? await output.embedPng(label.note) : null;
      results.set(label, { label, content: contents[index]!, rotation, note });
    }
  }

  return labels.map((label) => results.get(label)!);
}

async function openSource(source: Uint8Array): Promise<PDFDocument> {
  try {
    // The blank password opens files that are only protected against changes.
    return await PDFDocument.load(source, { password: "" });
  } catch (error) {
    const locked = await PDFDocument.load(source, { ignoreEncryption: true }).then(
      (pdf) => pdf.isEncrypted,
      () => false,
    );
    const message = locked
      ? "This PDF needs a password. Save an unlocked copy and add that instead."
      : "This PDF is damaged and cannot be read.";
    throw new SourcePdfError(message, { cause: error });
  }
}

/** Check that a PDF can be used, so problems show when a file is added. */
export async function checkSource(source: Uint8Array): Promise<void> {
  await openSource(source);
}

/** The part of a page that viewers show: its crop box, limited to the media box. */
function visibleBox(page: PDFPage): Rect {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  return {
    x,
    y,
    width: Math.min(media.x + media.width, crop.x + crop.width) - x,
    height: Math.min(media.y + media.height, crop.y + crop.height) - y,
  };
}

/** How much larger a label must print sideways before it is turned. */
const TURN_GAIN = 1.1;

/** Draw a label centred in an area, in PDF coordinates, keeping the margin free. */
function drawInside(page: PDFPage, item: EmbeddedLabel, area: Rect, margin: number): void {
  const { content, note } = item;
  const noteSpace = note ? NOTE.space : 0;
  const space = { width: area.width - margin * 2, height: area.height - margin * 2 - noteSpace };
  const largest = item.label.image ? Infinity : 1;
  const upright = fit(content, item.rotation, space, largest);
  const turned = fit(content, normalizeAngle(item.rotation - 90), space, largest);
  const { rotation, width, height, scale } = turned.scale > upright.scale * TURN_GAIN ? turned : upright;
  const left = area.x + (area.width - width * scale) / 2;
  const bottom = area.y + (area.height + noteSpace - height * scale) / 2;

  // pdf-lib turns content around its own bottom left corner.
  page.drawPage(content, {
    x: rotation === 180 || rotation === 270 ? left + width * scale : left,
    y: rotation === 90 || rotation === 180 ? bottom + height * scale : bottom,
    xScale: scale,
    yScale: scale,
    rotate: degrees(normalizeAngle(-rotation)),
  });
  if (note) {
    const size = note.scaleToFit(space.width, NOTE.height);
    page.drawImage(note, { x: area.x + (area.width - size.width) / 2, y: bottom - noteSpace, ...size });
  }
}

/** Size and scale of turned content in a space. */
function fit(content: Size, rotation: number, space: Size, largest: number): Size & { rotation: number; scale: number } {
  const sideways = rotation % 180 !== 0;
  const width = sideways ? content.height : content.width;
  const height = sideways ? content.width : content.height;
  return { rotation, width, height, scale: Math.min(largest, space.width / width, space.height / height) };
}

function drawDividers(page: PDFPage, { size, columns, rows }: PaperInPoints, offset: { x: number; y: number }): void {
  const line = { thickness: 0.5, color: rgb(0.2, 0.2, 0.2) };
  for (let column = 1; column < columns; column += 1) {
    const x = (size.width * column) / columns + offset.x;
    page.drawLine({ start: { x, y: 0 }, end: { x, y: size.height }, ...line });
  }
  for (let row = 1; row < rows; row += 1) {
    const y = (size.height * row) / rows + offset.y;
    page.drawLine({ start: { x: 0, y }, end: { x: size.width, y }, ...line });
  }
}

function move(area: Rect, offset: { x: number; y: number }): Rect {
  return { ...area, x: area.x + offset.x, y: area.y + offset.y };
}

function wholeArea({ width, height }: Size): Rect {
  return { x: 0, y: 0, width, height };
}

function slotArea(slot: number, { size, columns, rows }: PaperInPoints): Rect {
  const width = size.width / columns;
  const height = size.height / rows;
  return { x: (slot % columns) * width, y: (rows - 1 - Math.floor(slot / columns)) * height, width, height };
}

function normalizeAngle(angle: number): number {
  return ((angle % 360) + 360) % 360;
}
