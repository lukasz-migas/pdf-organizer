import { MM, padWithin, type Rect, type Size } from "./geometry.ts";
import { findInkBounds, type InkMap } from "./ink.ts";

export type LayoutId = "a4-quadrants" | "whole-page" | "bottom-40-rotated" | "ebay-return" | "full-page";

/** Where labels sit on a source page. */
export interface Layout {
  id: LayoutId;
  name: string;
  /** Turn needed to make the label upright, in degrees counter-clockwise. */
  turn: 0 | 90;
  /** Keep the page whole and print it on its own sheet. */
  fullPage: boolean;
  /** Areas that hold one label each, in reading order. */
  regions: (page: Size, ink: InkMap) => Rect[];
}

/** One label to print: a crop of a source page that is never rasterised. */
export interface Label {
  /** Bytes of the source PDF. */
  source: Uint8Array;
  pageIndex: number;
  /** Part of the page as displayed, in points from the top left. */
  crop: Rect;
  turn: 0 | 90;
  fullPage: boolean;
}

/** Anything narrower or shorter than this is a stray mark, not a label. */
const MIN_LABEL_SIDE = 72;
/** Slightly more than A6 and 4x6 inch, the largest usual labels. */
const MAX_LABEL = { short: 320, long: 455 };
/** Empty space above a label. More than between the lines or paragraphs of a text. */
const CLEAR_SPACE = 6 * MM;
/** Keeps thin outer borders whole after measuring them on a coarse rendering. */
const CROP_PADDING = 2;

const wholePage = ({ width, height }: Size): Rect[] => [{ x: 0, y: 0, width, height }];

export const LAYOUTS: readonly Layout[] = [
  {
    id: "a4-quadrants",
    name: "2x2",
    turn: 0,
    fullPage: false,
    regions: ({ width, height }) =>
      [0, 1].flatMap((row) =>
        [0, 1].map((column) => ({
          x: (column * width) / 2,
          y: (row * height) / 2,
          width: width / 2,
          height: height / 2,
        })),
      ),
  },
  { id: "whole-page", name: "1x1", turn: 0, fullPage: false, regions: wholePage },
  {
    id: "bottom-40-rotated",
    name: "2x1 (cropped)",
    turn: 90,
    fullPage: false,
    // Without a clear label, leave out the sides of the page.
    regions: ({ width, height }, ink) => [
      findBottomLabel(ink) ?? { x: width * 0.15, y: height * 0.6, width: width * 0.73, height: height * 0.4 },
    ],
  },
  {
    id: "ebay-return",
    name: "eBay return",
    turn: 90,
    fullPage: false,
    // A sideways half-page label centred in the top half.
    regions: ({ width, height }) => [
      { x: (width - height / 2) / 2, y: height / 4 - width / 4, width: height / 2, height: width / 2 },
    ],
  },
  { id: "full-page", name: "Full page (not a label)", turn: 0, fullPage: true, regions: wholePage },
];

/** Look up a layout by ID. */
export function getLayout(id: LayoutId): Layout {
  const layout = LAYOUTS.find((candidate) => candidate.id === id);
  if (!layout) {
    throw new Error(`Unknown layout: ${id}`);
  }
  return layout;
}

/**
 * Find the labels on one page. Each crop follows the printed area, so labels
 * stay whole wherever they sit, and blank areas give no label.
 */
export function findLabels(source: Uint8Array, pageIndex: number, ink: InkMap, layoutId: LayoutId): Label[] {
  const { turn, fullPage, regions } = getLayout(layoutId);

  return regions(ink.page, ink).flatMap((region) => {
    const bounds = findInkBounds(ink, region);
    if (!bounds || bounds.width < MIN_LABEL_SIDE || bounds.height < MIN_LABEL_SIDE) {
      return [];
    }
    const crop = fullPage ? region : padWithin(bounds, CROP_PADDING, region);
    return [{ source, pageIndex, crop, turn, fullPage }];
  });
}

/** Whether something is small enough for a label. */
export function isLabelSized({ width, height }: Rect): boolean {
  return Math.min(width, height) <= MAX_LABEL.short && Math.max(width, height) <= MAX_LABEL.long;
}

/**
 * Find a label at the bottom of a page that has other content above it, or null
 * when nothing there has the size of a label and clear space around it.
 */
export function findBottomLabel(ink: InkMap): Rect | null {
  const { width, height } = ink.page;
  const step = height / ink.rows;
  let wasClear = false;

  // The space above the label ends somewhere around the middle of the page. Start high, to keep the label whole.
  for (let y = height * 0.45; y <= height * 0.75; y += step) {
    const isClear = findInkBounds(ink, { x: 0, y: y - CLEAR_SPACE, width, height: CLEAR_SPACE }) === null;
    if (isClear && !wasClear) {
      const bounds = findInkBounds(ink, { x: 0, y, width, height: height - y });
      if (bounds && isLabelSized(bounds) && Math.min(bounds.width, bounds.height) >= MIN_LABEL_SIDE) {
        return padWithin(bounds, CROP_PADDING, { x: 0, y: 0, width, height });
      }
    }
    wasClear = isClear;
  }
  return null;
}
