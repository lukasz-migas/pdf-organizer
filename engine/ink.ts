import type { Rect, Size } from "./geometry.ts";

const INK_LUMINANCE = 245;

/** Which pixels of a rendered page are printed on. */
export interface InkMap {
  columns: number;
  rows: number;
  /** Page size in points. */
  page: Size;
  /** One byte per pixel, 1 where there is ink. */
  pixels: Uint8Array;
}

/**
 * Build an ink map from a page rendered on a white background.
 *
 * @param rgba Pixel data, as returned by `getImageData().data`.
 * @param columns Width of the rendering in pixels.
 * @param rows Height of the rendering in pixels.
 * @param page Size of the displayed page in points.
 */
export function createInkMap(rgba: ArrayLike<number>, columns: number, rows: number, page: Size): InkMap {
  const pixels = new Uint8Array(columns * rows);
  for (let index = 0; index < pixels.length; index += 1) {
    const offset = index * 4;
    const luminance = (rgba[offset]! + rgba[offset + 1]! + rgba[offset + 2]!) / 3;
    pixels[index] = rgba[offset + 3]! >= 10 && luminance < INK_LUMINANCE ? 1 : 0;
  }
  return { columns, rows, page, pixels };
}

/** Find the smallest box around all ink inside an area, or null when it is blank. */
export function findInkBounds(ink: InkMap, area: Rect): Rect | null {
  const scaleX = ink.columns / ink.page.width;
  const scaleY = ink.rows / ink.page.height;
  const startColumn = Math.max(0, Math.floor(area.x * scaleX));
  const endColumn = Math.min(ink.columns, Math.ceil((area.x + area.width) * scaleX));
  const startRow = Math.max(0, Math.floor(area.y * scaleY));
  const endRow = Math.min(ink.rows, Math.ceil((area.y + area.height) * scaleY));
  let left = endColumn;
  let right = -1;
  let top = endRow;
  let bottom = -1;

  for (let row = startRow; row < endRow; row += 1) {
    for (let column = startColumn; column < endColumn; column += 1) {
      if (ink.pixels[row * ink.columns + column]) {
        left = Math.min(left, column);
        right = Math.max(right, column);
        top = Math.min(top, row);
        bottom = row;
      }
    }
  }

  if (right < 0) {
    return null;
  }
  return {
    x: left / scaleX,
    y: top / scaleY,
    width: (right + 1 - left) / scaleX,
    height: (bottom + 1 - top) / scaleY,
  };
}
