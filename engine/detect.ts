import type { Rect } from "./geometry.ts";
import { findInkBounds, type InkMap } from "./ink.ts";
import type { LayoutId } from "./layouts.ts";

/** Slightly more than A6 and 4x6 inch, the largest usual labels. */
const MAX_LABEL = { short: 320, long: 455 };
/** Half the width of the strip that must be empty between 2x2 labels. */
const GUTTER = 3;

/**
 * Work out how labels are arranged on a page.
 *
 * What is printed on the page decides. The file name is only used for sideways
 * labels that share a page with other content.
 */
export function detectLayout(ink: InkMap, fileName: string): LayoutId {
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

  return name.startsWith("vinted") || looksHashLike(name) ? "bottom-40-rotated" : "full-page";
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
