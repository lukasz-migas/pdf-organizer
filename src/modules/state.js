/**
 * Create the mutable application state.
 *
 * @returns {object}
 */
export function createState() {
  return {
    files: [],
    labels: [],
    merged: null,
    mergedPreviewPages: [],
    previewItems: [],
    previewIndex: 0,
  };
}
