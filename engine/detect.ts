import { hasBarcode } from "./barcode.ts";
import type { Rect } from "./geometry.ts";
import { findInkBounds, type InkMap } from "./ink.ts";
import { findBottomLabel, findIntegratedLabel, getLayout, isLabelSized, type LayoutId } from "./layouts.ts";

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
  const halves = getLayout("a4-halves").regions(ink.page, ink);
  const hasLabel = (area: Rect) => hasBarcode(ink, area, "vertical") || hasBarcode(ink, area, "horizontal");
  if (findInkBounds(ink, gutters[1]!) === null && halves.every(hasLabel)) {
    return "a4-halves";
  }

  const integrated = findIntegratedLabel(ink);
  if (integrated && hasBarcode(ink, integrated, "vertical") && textDirection(text, integrated) !== "sideways") {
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
