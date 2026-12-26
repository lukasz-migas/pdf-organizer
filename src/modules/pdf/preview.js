import { createInkMap } from "../../../vendor/label-engine.js";

let workerConfigured = false;

/**
 * @typedef {object} PdfPreviewPage
 * @property {number} pageNumber
 * @property {string} dataUrl
 * @property {number} width
 * @property {number} height
 * @property {string} fullDataUrl
 * @property {number} fullWidth
 * @property {number} fullHeight
 * @property {object} [ink] Where the page is printed on, for finding labels.
 */

/**
 * @typedef {object} PdfPreviewRenderOptions
 * @property {number} [thumbnailScale]
 * @property {number} [previewScale]
 * @property {boolean} [withInk]
 */

function getPdfJs() {
  const pdfjsLib = globalThis.pdfjsLib;

  if (!pdfjsLib) {
    throw new Error("pdf.js failed to load.");
  }

  if (!workerConfigured) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.js";
    workerConfigured = true;
  }

  return pdfjsLib;
}

/**
 * Render every PDF page as a thumbnail and a higher-resolution modal preview.
 *
 * @param {Uint8Array} bytes
 * @param {PdfPreviewRenderOptions} [options]
 * @returns {Promise<PdfPreviewPage[]>}
 */
export async function renderPdfPreviewPages(
  bytes,
  { thumbnailScale = 0.25, previewScale = 1.2, withInk = false } = {},
) {
  const pdfjsLib = getPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const thumbnailCanvas = await renderPageToCanvas(page, thumbnailScale);
    const previewCanvas = await renderPageToCanvas(page, previewScale);

    pages.push({
      pageNumber,
      dataUrl: thumbnailCanvas.toDataURL("image/png"),
      width: thumbnailCanvas.width,
      height: thumbnailCanvas.height,
      fullDataUrl: previewCanvas.toDataURL("image/png"),
      fullWidth: previewCanvas.width,
      fullHeight: previewCanvas.height,
      ink: withInk ? readInk(page, previewCanvas) : undefined,
    });
  }

  return pages;
}

/**
 * Render previews of labels that are cropped from one source page.
 *
 * @param {Uint8Array} bytes
 * @param {number} pageIndex
 * @param {Array<object>} labels
 * @returns {Promise<Array<{ previewDataUrl: string, fullPreviewDataUrl: string }>>}
 */
export async function renderLabelPreviews(bytes, pageIndex, labels) {
  const scale = 2;
  const pdf = await getPdfJs().getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const pageCanvas = await renderPageToCanvas(await pdf.getPage(pageIndex + 1), scale);

  return labels.map((label) => ({
    previewDataUrl: cropToDataUrl(pageCanvas, label, scale, 0.35),
    fullPreviewDataUrl: cropToDataUrl(pageCanvas, label, scale, 1),
  }));
}

function cropToDataUrl(pageCanvas, { crop, turn }, sourceScale, outputScale) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const width = crop.width * sourceScale * outputScale;
  const height = crop.height * sourceScale * outputScale;
  canvas.width = turn ? height : width;
  canvas.height = turn ? width : height;

  if (turn) {
    context.translate(0, canvas.height);
    context.rotate((-turn * Math.PI) / 180);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(
    pageCanvas,
    crop.x * sourceScale,
    crop.y * sourceScale,
    crop.width * sourceScale,
    crop.height * sourceScale,
    0,
    0,
    width,
    height,
  );
  return canvas.toDataURL("image/png");
}

function readInk(page, canvas) {
  const { width, height } = page.getViewport({ scale: 1 });
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  return createInkMap(data, canvas.width, canvas.height, { width, height });
}

/**
 * Render an already loaded PDF.js page to a canvas.
 *
 * @param {object} page
 * @param {number} scale
 * @returns {Promise<HTMLCanvasElement>}
 */
async function renderPageToCanvas(page, scale) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas rendering is not supported in this browser.");
  }

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}
