import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument, type PDFPage, rgb } from "@cantoo/pdf-lib";
import { createInkMap, type InkMap } from "../index.ts";

export const A4: [number, number] = [595, 842];
export const RED = rgb(1, 0, 0);
export const BLACK = rgb(0, 0, 0);

export interface RenderedPage {
  width: number;
  height: number;
  ink: InkMap;
  /** Color at a point measured from the top left of the page. */
  colorAt: (x: number, y: number) => number[];
}

/** Build a PDF with one page per drawing function. */
export async function makePdf(size: [number, number], ...draw: Array<(page: PDFPage) => void>): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const drawPage of draw) {
    drawPage(pdf.addPage(size));
  }
  return pdf.save();
}

/** Render pages the way the website does. */
export async function renderPdf(bytes: Uint8Array): Promise<RenderedPage[]> {
  const scale = 2;
  const pdf = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const pages: RenderedPage[] = [];

  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    await page.render({ canvas: canvas as never, canvasContext: context as never, viewport }).promise;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const size = { width: viewport.width / scale, height: viewport.height / scale };
    pages.push({
      ...size,
      ink: createInkMap(data, canvas.width, canvas.height, size),
      colorAt: (x, y) => {
        const offset = (Math.floor(y * scale) * canvas.width + Math.floor(x * scale)) * 4;
        return Array.from(data.slice(offset, offset + 3));
      },
    });
  }
  return pages;
}

/**
 * Draw a barcode with bars of 1 to 4 modules, as on a shipping label. [x] and [y]
 * are its bottom left corner, and [length] is how long the bars are.
 */
export function barcode(page: PDFPage, x: number, y: number, bars: "horizontal" | "vertical", { length = 60, count = 48, module = 0.75 } = {}): void {
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    const thickness = module * (1 + ((index * 7) % 4));
    const size = bars === "vertical" ? { x: x + at, y, width: thickness, height: length } : { x, y: y + at, width: length, height: thickness };
    page.drawRectangle({ ...size, color: BLACK });
    at += thickness + module * (1 + ((index * 5) % 3));
  }
}
