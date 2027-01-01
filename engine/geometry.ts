/** Points per millimetre. All engine sizes are in PDF points. */
export const MM = 72 / 25.4;

export interface Size {
  width: number;
  height: number;
}

/** A box on a page as it is displayed, measured from the top left corner. */
export interface Rect extends Size {
  x: number;
  y: number;
}

/** A box in PDF user space, measured from the bottom left corner. */
export interface PdfBox {
  left: number;
  bottom: number;
  right: number;
  top: number;
}

/** Grow a box on every side without leaving the given bounds. */
export function padWithin(rect: Rect, padding: number, bounds: Rect): Rect {
  const x = Math.max(bounds.x, rect.x - padding);
  const y = Math.max(bounds.y, rect.y - padding);
  const right = Math.min(bounds.x + bounds.width, rect.x + rect.width + padding);
  const bottom = Math.min(bounds.y + bounds.height, rect.y + rect.height + padding);
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * Convert a box on the displayed page to PDF user space.
 *
 * @param rect Box measured from the top left of the page as displayed.
 * @param page Visible page box in user space.
 * @param rotation Clockwise page rotation: 0, 90, 180 or 270.
 */
export function toPdfBox(rect: Rect, page: Rect, rotation: number): PdfBox {
  const { x, y, width, height } = rect;
  const pageRight = page.x + page.width;
  const pageTop = page.y + page.height;

  switch (rotation) {
    case 90:
      return { left: page.x + y, right: page.x + y + height, bottom: page.y + x, top: page.y + x + width };
    case 180:
      return { left: pageRight - x - width, right: pageRight - x, bottom: page.y + y, top: page.y + y + height };
    case 270:
      return { left: pageRight - y - height, right: pageRight - y, bottom: pageTop - x - width, top: pageTop - x };
    default:
      return { left: page.x + x, right: page.x + x + width, bottom: pageTop - y - height, top: pageTop - y };
  }
}
