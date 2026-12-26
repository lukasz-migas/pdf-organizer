import { checkSource, detectLayout } from "../../../vendor/label-engine.js";
import { renderPdfPreviewPages } from "./preview.js";

let nextFileId = 1;

/**
 * Load PDFs with page previews and a suggested layout for every page.
 *
 * A file that cannot be used is reported and does not stop the others.
 *
 * @param {File[]} files
 * @returns {Promise<{ loaded: Array<object>, failed: Array<{ name: string, reason: string }> }>}
 */
export async function loadPdfFiles(files) {
  const loaded = [];
  const failed = [];

  for (const file of files) {
    try {
      loaded.push(await loadPdfFile(file));
    } catch (error) {
      console.error(error);
      failed.push({ name: file.name, reason: error.message });
    }
  }

  return { loaded, failed };
}

async function loadPdfFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  await checkSource(bytes);
  const thumbnails = await renderPdfPreviewPages(bytes, {
    thumbnailScale: 0.18,
    previewScale: 1.2,
    withInk: true,
  });

  return {
    id: `file-${nextFileId++}`,
    file,
    bytes,
    thumbnails,
    pageDocumentTypes: thumbnails.map((page) => detectLayout(page.ink, file.name)),
  };
}
