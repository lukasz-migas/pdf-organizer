/** Slots on a sheet, row by row. With 2x2: 0 top left, 1 top right, 2 bottom left, 3 bottom right. */
export type Slots = readonly number[];

/** Free slots on a sheet that may already be partly used. */
export interface SheetPattern {
  id: string;
  name: string;
  slots: Slots;
}

export const SHEET_PATTERNS: readonly SheetPattern[] = [
  { id: "full-4", name: "2x2", slots: [0, 1, 2, 3] },
  { id: "gap-bottom-left", name: "3-up BR", slots: [0, 1, 3] },
  { id: "gap-bottom-right", name: "3-up BL", slots: [0, 1, 2] },
  { id: "top-row", name: "2-up Top", slots: [0, 1] },
  { id: "left-column", name: "2-up Left", slots: [0, 2] },
  { id: "diagonal-top-left", name: "2-up TL+BR", slots: [0, 3] },
  { id: "diagonal-top-right", name: "2-up TR+BL", slots: [1, 2] },
  { id: "single-top-left", name: "1-up TL", slots: [0] },
  { id: "single-top-right", name: "1-up TR", slots: [1] },
];

/**
 * Choose the slots to fill on each sheet, in printing order. A new sheet has
 * `perSheet` of them.
 *
 * Planned sheets are used first and new full sheets take the remaining labels.
 * Fuller sheets print first, sheets with the same free slots stay together, and
 * a new sheet that will not be filled comes last.
 */
export function planSheets(labelCount: number, planned: readonly Slots[], perSheet = 4): Slots[] {
  const full: Slots = Array.from({ length: perSheet }, (_, slot) => slot);
  const extra = Math.max(0, labelCount - planned.reduce((total, slots) => total + slots.length, 0));
  const sheets = [...planned, ...Array<Slots>(Math.floor(extra / perSheet)).fill(full)];
  const firstUse = (slots: Slots) => sheets.findIndex((sheet) => sheet.join() === slots.join());
  const ordered = [...sheets].sort((left, right) => right.length - left.length || firstUse(left) - firstUse(right));
  const rest = extra % perSheet;
  return rest ? [...ordered, full.slice(0, rest)] : ordered;
}
