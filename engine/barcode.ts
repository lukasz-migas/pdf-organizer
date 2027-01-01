import { MM, type Rect } from "./geometry.ts";
import type { InkMap } from "./ink.ts";

/** Bars of a carrier barcode are at least this long. */
const BAR_LENGTH = 10 * MM;
/** Thicker bars or wider gaps end a barcode. Generous, because thin gaps blur together in a coarse rendering. */
const MAX_STRIPE = 10;
const MIN_BARS = 15;
/** From one bar to the next, on average. The lines of a table are further apart. */
const MAX_PITCH = 6.5;
/** Shortest barcode, measured across its bars. */
const MIN_EXTENT = 30 * MM;

/**
 * Whether an area holds a large barcode of parallel bars, as carriers print it.
 *
 * @param bars Direction of the bars on the displayed page. They are horizontal on a sideways label.
 */
export function hasBarcode(ink: InkMap, area: Rect, bars: "horizontal" | "vertical"): boolean {
  const scaleX = ink.columns / ink.page.width;
  const scaleY = ink.rows / ink.page.height;
  const columns = [Math.max(0, Math.floor(area.x * scaleX)), Math.min(ink.columns, Math.ceil((area.x + area.width) * scaleX))] as const;
  const rows = [Math.max(0, Math.floor(area.y * scaleY)), Math.min(ink.rows, Math.ceil((area.y + area.height) * scaleY))] as const;
  // "Along" follows the bars and "across" crosses them.
  const horizontal = bars === "horizontal";
  const [alongStart, alongEnd] = horizontal ? columns : rows;
  const [acrossStart, acrossEnd] = horizontal ? rows : columns;
  const alongScale = horizontal ? scaleX : scaleY;
  const acrossScale = horizontal ? scaleY : scaleX;
  const length = Math.round(BAR_LENGTH * alongScale);
  const maxStripe = MAX_STRIPE * acrossScale;
  const maxPitch = MAX_PITCH * acrossScale;
  const minExtent = MIN_EXTENT * acrossScale;

  /** Unbroken ink that ends at the current place, for every line of pixels along the bars. */
  const unbroken = new Uint32Array(Math.max(0, acrossEnd - acrossStart));

  for (let along = alongStart; along < alongEnd; along += 1) {
    let bars = 0;
    let first = 0;
    let stripe = 0;
    let inBar = false;
    for (let across = acrossStart; across < acrossEnd; across += 1) {
      const pixel = horizontal ? across * ink.columns + along : along * ink.columns + across;
      const index = across - acrossStart;
      unbroken[index] = ink.pixels[pixel] ? unbroken[index]! + 1 : 0;
      const isBar = unbroken[index]! >= length;
      if (isBar !== inBar) {
        inBar = isBar;
        stripe = 0;
        if (isBar) {
          first = bars === 0 ? across : first;
          bars += 1;
        }
      }
      stripe += 1;
      if (stripe > maxStripe) {
        bars = 0;
      }
      const extent = across - first;
      if (bars >= MIN_BARS && extent >= minExtent && extent <= bars * maxPitch) {
        return true;
      }
    }
  }
  return false;
}
