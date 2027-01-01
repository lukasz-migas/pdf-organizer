import { padWithin, type Rect, type Size } from "./geometry.ts";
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
  regions: (page: Size) => Rect[];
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
export const MIN_LABEL_SIDE = 72;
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
    regions: ({ width, height }) => [{ x: width * 0.15, y: height * 0.6, width: width * 0.73, height: height * 0.4 }],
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

  return regions(ink.page).flatMap((region) => {
    const bounds = findInkBounds(ink, region);
    if (!bounds || bounds.width < MIN_LABEL_SIDE || bounds.height < MIN_LABEL_SIDE) {
      return [];
    }
    const crop = fullPage ? region : padWithin(bounds, CROP_PADDING, region);
    return [{ source, pageIndex, crop, turn, fullPage }];
  });
}
