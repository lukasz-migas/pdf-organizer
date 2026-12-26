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
