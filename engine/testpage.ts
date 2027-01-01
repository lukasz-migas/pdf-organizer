import { type PDFPage, rgb, StandardFonts } from "@cantoo/pdf-lib";
import { A4, type ComposeOptions, createOutput, DEFAULT_MARGIN_MM, LABEL_4X6, MAX_OFFSET_MM, toMargin, toOffset } from "./compose.ts";
import { MM } from "./geometry.ts";

export type TestPageOptions = Pick<ComposeOptions, "format" | "marginMm" | "offsetMm">;

const BLACK = rgb(0, 0, 0);
const WHITE = rgb(1, 1, 1);
/** Long side of a bank card, which is the same everywhere. */
const CARD_MM = 85.6;

/**
 * Build a page that shows on plain paper whether a printer scales or moves the
 * print. Folding the paper finds its true middle, so nobody needs a ruler. The
 * scales never move, so they always show the whole offset. The edges of the
 * labels do move, and are on the folds once the offset is right.
 */
export async function composeTestPage(options: TestPageOptions = {}): Promise<Uint8Array> {
  const { format = "a4-2x2" } = options;
  const { marginMm = DEFAULT_MARGIN_MM[format] } = options;
  const margin = toMargin(marginMm);
  const offset = toOffset(options.offsetMm);
  const size = format === "4x6" ? LABEL_4X6 : A4;
  const output = await createOutput();
  const font = await output.embedFont(StandardFonts.Helvetica);
  const page = output.addPage([size.width, size.height]);

  const edge = { thickness: 0.75, color: BLACK };
  const x = size.width / 2 + offset.x;
  const y = size.height / 2 + offset.y;
  page.drawLine({ start: { x, y: 0 }, end: { x, y: size.height }, dashArray: [6, 4], ...edge });
  page.drawLine({ start: { x: 0, y }, end: { x: size.width, y }, dashArray: [6, 4], ...edge });

  // The rest fits on a 4x6 label, in mm right of and above the middle.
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

  text("Test page", 0, 62, 14);
  text("1. Print at actual size. This line is as long as a bank card.", 0, 52);
  line([-CARD_MM / 2, 44], [CARD_MM / 2, 44]);
  for (const end of [-1, 1]) {
    line([(end * CARD_MM) / 2, 41], [(end * CARD_MM) / 2, 47], 1);
  }
  text("2. Fold the paper in half both ways, then open it again.", 0, 32);
  text("Set the numbers at the two folds in the app.", 0, 27);

  // Where the fold is, is where the middle of the print has to go.
  for (let mm = -MAX_OFFSET_MM; mm <= MAX_OFFSET_MM; mm += 1) {
    const length = mm % 5 === 0 ? 3 : 1.5;
    line([mm, -28 - length], [mm, -28 + length]);
    line([-25 - length, mm], [-25 + length, mm]);
    if (mm % 5 === 0) {
      text(String(Math.abs(mm)), mm, -35.5, 8);
      text(String(Math.abs(mm)), -19, mm - 1, 8);
    }
  }
  text("left", -17, -29, 8);
  text("right", 17.5, -29, 8);
  text("up", -25, 14.5, 8);
  text("down", -25, -17, 8);

  text("3. Print this page again. The dashed lines should be on the folds.", 0, -49);
  text("If the frame is not complete, set a larger margin.", 0, -59);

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
