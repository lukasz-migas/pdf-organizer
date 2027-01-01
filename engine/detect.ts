import { hasBarcode } from "./barcode.ts";
import { MM, type Rect, type Size } from "./geometry.ts";
import { findInkBounds, type InkMap } from "./ink.ts";
import { findBottomLabel, findIntegratedLabel, getLayout, isLabelSized, type LayoutId } from "./layouts.ts";

/** Half the width of the strip that must be empty between 2x2 labels. */
const GUTTER = 3;
/** Empty space between two labels that share a page. */
const LABEL_GAP = 6 * MM;
/** Two labels of one carrier print about equally large, within this many points. */
const SAME_SIZE = 30;
/** Smaller than this, a barcode at the bottom of a page is part of it, as on an invoice. */
const MIN_INTEGRATED: Size = { width: 90 * MM, height: 55 * MM };

/** A piece of text on a page, with its middle in points from the top left of the page as displayed. */
export interface PageText {
  text: string;
  x: number;
  y: number;
  /** Whether it reads from top to bottom or from bottom to top. */
  sideways: boolean;
}

/** Fewer characters than this say nothing about the direction of a label. */
const MIN_CHARACTERS = 20;

/**
 * Work out how labels are arranged on a page.
 *
 * What is printed on the page decides. Labels that are not told apart by their
 * size have a large barcode, which forms do not. For a sideways label that shares a page
 * with other content, two of three signs must agree: it stands alone at the
 * bottom, its content is sideways, or the file name looks like one of Vinted.
 *
 * @param text The text of the page, if it is known. Pages that are images have none.
 */
export function detectLayout(ink: InkMap, fileName: string, text: readonly PageText[] = []): LayoutId {
  const { width, height } = ink.page;
  const name = fileName.trim().toLowerCase().replace(/\.pdf$/, "");

  if (name.startsWith("ebay.co.uk_rtn_return_returnsdetail_")) {
    return "ebay-return";
  }

  const bounds = findInkBounds(ink, { x: 0, y: 0, width, height });
  if (!bounds || isLabelSized(bounds)) {
    return "whole-page";
  }

  const gutters = [
    { x: width / 2 - GUTTER, y: 0, width: GUTTER * 2, height },
    { x: 0, y: height / 2 - GUTTER, width, height: GUTTER * 2 },
  ];
  if (gutters.every((gutter) => findInkBounds(ink, gutter) === null)) {
    return "a4-quadrants";
  }

  // Before the integrated page, so a second label is never taken for a dispatch note.
  if (isSheet(ink.page) && hasTwoLabels(ink)) {
    return "a4-halves";
  }
  if (isSheet(ink.page) && hasIntegratedLabel(ink, text)) {
    return "integrated";
  }

  const alone = findBottomLabel(ink);
  const area = alone ?? getLayout("bottom-40-rotated").regions(ink.page, ink)[0]!;
  const direction = textDirection(text, area);
  const sideways = direction === null ? hasBarcode(ink, area, "horizontal") : direction === "sideways";
  const named = name.startsWith("vinted") || looksHashLike(name);
  const agrees = alone ? sideways || (named && direction !== "upright") : sideways && named;
  return agrees ? "bottom-40-rotated" : "full-page";
}

/** Whether a page is upright A4 or Letter. Other sizes hold one label, or are not for labels. */
function isSheet({ width, height }: Size): boolean {
  return width > 560 && width < 640 && height > 760 && height < 880;
}

/** Whether each half of a page holds a label, of the same size and apart from each other. */
function hasTwoLabels(ink: InkMap): boolean {
  const { width, height } = ink.page;
  if (findInkBounds(ink, { x: 0, y: (height - LABEL_GAP) / 2, width, height: LABEL_GAP })) {
    return false;
  }
  const halves = getLayout("a4-halves").regions(ink.page, ink);
  const [top, bottom] = halves.map((half) => findInkBounds(ink, half));
  if (!top || !bottom || Math.abs(top.width - bottom.width) > SAME_SIZE || Math.abs(top.height - bottom.height) > SAME_SIZE) {
    return false;
  }
  return halves.every((half) => hasBarcode(ink, half, "vertical") || hasBarcode(ink, half, "horizontal"));
}

/** Whether an upright label stands alone at the bottom of a page. */
function hasIntegratedLabel(ink: InkMap, text: readonly PageText[]): boolean {
  const area = findIntegratedLabel(ink);
  if (!area || area.width < MIN_INTEGRATED.width || area.height < MIN_INTEGRATED.height || !hasBarcode(ink, area, "vertical")) {
    return false;
  }
  const direction = textDirection(text, area);
  // A label can have a second barcode that is turned, so without text it is not clear which way is up.
  return direction === null ? !hasBarcode(ink, area, "horizontal") : direction === "upright";
}

/** How most of the text in an area reads, or null when there is hardly any. */
function textDirection(text: readonly PageText[], area: Rect): "sideways" | "upright" | null {
  let sideways = 0;
  let upright = 0;
  for (const item of text) {
    if (item.x >= area.x && item.x <= area.x + area.width && item.y >= area.y && item.y <= area.y + area.height) {
      const characters = item.text.replace(/\s/g, "").length;
      if (item.sideways) {
        sideways += characters;
      } else {
        upright += characters;
      }
    }
  }
  if (sideways + upright < MIN_CHARACTERS) {
    return null;
  }
  return sideways > upright ? "sideways" : "upright";
}

function looksHashLike(name: string): boolean {
  const characters = name.replace(/[-_]/g, "");
  if (/^(orders?|ebay|returnlabel)/.test(name) || name.length > 48 || !/^[a-z0-9]{10,}$/.test(characters)) {
    return false;
  }
  const vowels = characters.match(/[aeiou]/g)?.length ?? 0;
  return /[a-z]/.test(characters) && /\d/.test(characters) && vowels / characters.length < 0.25;
}
