import { type PDFPage, rgb, StandardFonts } from "@cantoo/pdf-lib";
import { type ComposeOptions, createOutput, MAX_OFFSET_MM, toMargin, toOffset, toPaper } from "./compose.ts";
import { MM } from "./geometry.ts";

export type TestPageOptions = Pick<ComposeOptions, "format" | "marginMm" | "offsetMm">;

const BLACK = rgb(0, 0, 0);
const WHITE = rgb(1, 1, 1);
/** Long side of a bank card, which is the same everywhere. */
const CARD_MM = 85.6;
/** The instructions need this much space. Smaller paper gets only the scales. */
const TEXT_MM = { width: 100, height: 135 };

/**
 * Build a page that shows on plain paper whether a printer scales or moves the
 * print. Folding the paper finds its true middle, so nobody needs a ruler. The
 * scales never move, so they always show the whole offset. The edges of the
 * labels do move, and are on the folds once the offset is right.
 */
export async function composeTestPage(options: TestPageOptions = {}): Promise<Uint8Array> {
  const paper = toPaper(options.format);
  const { size } = paper;
  const margin = toMargin(options.marginMm, paper);
  const offset = toOffset(options.offsetMm);
  const output = await createOutput();
  const font = await output.embedFont(StandardFonts.Helvetica);
  const page = output.addPage([size.width, size.height]);

  const edge = { thickness: 0.75, color: BLACK };
  const x = size.width / 2 + offset.x;
  const y = size.height / 2 + offset.y;
  page.drawLine({ start: { x, y: 0 }, end: { x, y: size.height }, dashArray: [6, 4], ...edge });
  page.drawLine({ start: { x: 0, y }, end: { x: size.width, y }, dashArray: [6, 4], ...edge });

  // The rest is in mm right of and above the middle.
  const middle = { x: size.width / 2, y: size.height / 2 };
  const point = (right: number, up: number) => ({ x: middle.x + right * MM, y: middle.y + up * MM });
  const line = (from: [number, number], to: [number, number], thickness = 0.5) =>
    page.drawLine({ start: point(...from), end: point(...to), thickness, color: BLACK });
  const text = (value: string, right: number, up: number, fontSize = 9) => {
    const width = font.widthOfTextAtSize(value, fontSize);
    const at = point(right, up);
    clear(page, at.x - width / 2 - 2, at.y - 3, width + 4, fontSize + 3);
    page.drawText(value, { x: at.x - width / 2, y: at.y, size: fontSize, font, color: BLACK });
  };

  const hasText = size.width >= TEXT_MM.width * MM && size.height >= TEXT_MM.height * MM;
  if (hasText) {
    text("Test page", 0, 62, 14);
    text("1. Print at actual size. This line is as long as a bank card.", 0, 52);
    line([-CARD_MM / 2, 44], [CARD_MM / 2, 44]);
    for (const end of [-1, 1]) {
      line([(end * CARD_MM) / 2, 41], [(end * CARD_MM) / 2, 47], 1);
    }
    text("2. Fold the paper in half both ways, then open it again.", 0, 32);
    text("Set the numbers at the two folds in the app.", 0, 27);
    text("3. Print this page again. The dashed lines should be on the folds.", 0, -49);
    text("If the frame is not complete, set a larger margin.", 0, -59);
  }

  // Where the fold is, is where the middle of the print has to go.
  // Close to the middle when there is no text, so they fit on a label of 50 x 50 mm.
  const across = hasText ? -28 : -16;
  const along = hasText ? -25 : -15.5;
  for (let mm = -MAX_OFFSET_MM; mm <= MAX_OFFSET_MM; mm += 1) {
    const length = mm % 5 === 0 ? 3 : 1.5;
    line([mm, across - length], [mm, across + length]);
    line([along - length, mm], [along + length, mm]);
    if (mm % 5 === 0) {
      text(String(Math.abs(mm)), mm, across + 4, 8);
      text(String(Math.abs(mm)), along - 5.5, mm - 1, 8);
    }
  }
  text("left", -14.5, across - 1, 8);
  text("right", 15, across - 1, 8);
  text("up", along, 11.5, 8);
  text("down", along, -13, 8);

  // Last, because the space behind a text would hide a part of it.
  page.drawRectangle({
    x: margin + offset.x,
    y: margin + offset.y,
    width: size.width - margin * 2,
    height: size.height - margin * 2,
    borderWidth: 0.75,
    borderColor: BLACK,
  });
  return output.save();
}

function clear(page: PDFPage, x: number, y: number, width: number, height: number): void {
  page.drawRectangle({ x, y, width, height, color: WHITE });
}
