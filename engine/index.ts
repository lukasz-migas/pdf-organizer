export { checkSource, composeLabels, type ComposeOptions, type Offset, type OutputFormat, type Paper, SourcePdfError } from "./compose.ts";
export { detectLayout, type PageText } from "./detect.ts";
export type { Rect, Size } from "./geometry.ts";
export { imageToPdf } from "./image.ts";
export { createInkMap, type InkMap } from "./ink.ts";
export { findLabels, getLayout, type Label, type Layout, type LayoutId, LAYOUTS } from "./layouts.ts";
export { planSheets, SHEET_PATTERNS, type SheetPattern, type Slots } from "./sheets.ts";
export { composeTestPage, type TestPageOptions } from "./testpage.ts";
