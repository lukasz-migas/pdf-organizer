import { hasBarcode } from "./barcode.ts";
import { MM, type Rect } from "./geometry.ts";
import { findInkBounds, type InkMap } from "./ink.ts";
import { getLayout, type LayoutId, MIN_LABEL_SIDE } from "./layouts.ts";

/** Slightly more than A6 and 4x6 inch, the largest usual labels. */
const MAX_LABEL = { short: 320, long: 455 };
/** Half the width of the strip that must be empty between 2x2 labels. */
const GUTTER = 3;

/** A piece of text on a page, with its middle in points from the top left of the page as displayed. */
export interface PageText {
  text: string;
  x: number;
  y: number;
  /** Whether it reads from top to bottom or from bottom to top. */
  sideways: boolean;
}

/** Fewer sideways characters than this can be a remark in the margin. */
const MIN_SIDEWAYS_CHARACTERS = 20;
/** Empty space above a label. More than between the lines or paragraphs of a text. */
const CLEAR_SPACE = 6 * MM;

/**
 * Work out how labels are arranged on a page.
 *
 * What is printed on the page decides. The file name only tips the balance when
 * a page looks like it has a sideways label, but nothing on it proves that.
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

  const [region] = getLayout("bottom-40-rotated").regions(ink.page);
  if (hasBarcode(ink, region!, "horizontal") || readsSideways(text, region!)) {
    return "bottom-40-rotated";
  }
  const named = name.startsWith("vinted") || looksHashLike(name);
  return named && standsAlone(ink, region!) ? "bottom-40-rotated" : "full-page";
}

/** Whether most of the text in an area is sideways. */
function readsSideways(text: readonly PageText[], area: Rect): boolean {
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
  return sideways >= MIN_SIDEWAYS_CHARACTERS && sideways > upright;
}

/** Whether an area at the bottom holds something the size of a label, with nothing beside it or close above it. */
function standsAlone(ink: InkMap, area: Rect): boolean {
  const { width } = ink.page;
  const bounds = findInkBounds(ink, { ...area, x: 0, width });
  return (
    bounds !== null &&
    isLabelSized(bounds) &&
    Math.min(bounds.width, bounds.height) >= MIN_LABEL_SIDE &&
    // One pixel less, because the edge of the label can touch the first one.
    findInkBounds(ink, { x: 0, y: bounds.y - CLEAR_SPACE, width, height: CLEAR_SPACE - width / ink.columns }) === null
  );
}

function isLabelSized({ width, height }: Rect): boolean {
  return Math.min(width, height) <= MAX_LABEL.short && Math.max(width, height) <= MAX_LABEL.long;
}

function looksHashLike(name: string): boolean {
  const characters = name.replace(/[-_]/g, "");
  if (/^(orders?|ebay|returnlabel)/.test(name) || name.length > 48 || !/^[a-z0-9]{10,}$/.test(characters)) {
    return false;
  }
  const vowels = characters.match(/[aeiou]/g)?.length ?? 0;
  return /[a-z]/.test(characters) && /\d/.test(characters) && vowels / characters.length < 0.25;
}
