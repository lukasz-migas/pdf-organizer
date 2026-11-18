import { getLayoutById } from "../src/modules/layoutRegistry.js";
import { A4QuadrantsLayout } from "../src/modules/layouts/a4Quadrants.js";
import { RescaledWholePageLayout } from "../src/modules/layouts/rescaledWholePage.js";
import { composeLabelsToGrid } from "../src/modules/layouts/helpers.js";
import { normalizeFiles } from "../src/modules/pdf/fileStore.js";

const { PDFDocument, degrees, rgb } = window.PDFLib;
const results = document.getElementById("results");
const colors = [
  [0.2, 0.3, 0.4],
  [0.3, 0.4, 0.2],
  [0.4, 0.2, 0.3],
  [0.2, 0.4, 0.4],
];

/** @param {boolean} condition @param {string} message */
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** @param {Uint8Array} bytes @returns {ArrayBuffer} */
function toBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** @param {object} pdf @param {string} documentType @returns {Promise<object>} */
async function fileRecord(pdf, documentType) {
  return {
    id: documentType,
    documentType,
    file: { name: "fixture.pdf" },
    arrayBuffer: toBuffer(await pdf.save()),
  };
}

/** @param {ArrayBuffer} buffer @returns {Promise<object>} */
async function render(buffer) {
  const pdf = await window.pdfjsLib.getDocument({ data: buffer.slice(0) }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext("2d");
  await page.render({ canvasContext: context, viewport }).promise;
  return { canvas, context, width: viewport.width / 2, height: viewport.height / 2 };
}

/** @param {object} rendered @param {number} x @param {number} y @param {number[]} expected @param {string} message */
function assertColor(rendered, x, y, expected, message) {
  const pixel = rendered.context.getImageData(Math.floor(x * 2), Math.floor((rendered.height - y) * 2), 1, 1).data;
  assert(expected.every((value, index) => Math.abs(pixel[index] - value) <= 3),
    `${message}: expected ${expected}, got ${Array.from(pixel.slice(0, 3))}`);
}

/** @param {object} rendered @param {number} width @param {number} height @param {string} message */
function assertSize(rendered, width, height, message) {
  assert(rendered.width === width && rendered.height === height,
    `${message}: expected ${width}x${height}, got ${rendered.width}x${rendered.height}`);
}

/** @returns {Promise<object[]>} */
async function testQuadrants() {
  const source = await PDFDocument.create();
  const page = source.addPage([400, 600]);
  const positions = [[0, 300], [200, 300], [0, 0], [200, 0]];
  for (const [index, [x, y]] of positions.entries()) {
    page.drawRectangle({ x, y, width: 200, height: 300, color: rgb(...colors[index]) });
    page.drawRectangle({ x, y, width: 6, height: 300, color: rgb(1, 0, 0) });
    page.drawRectangle({ x, y: y + 291, width: 200, height: 9, color: rgb(0, 0, 1) });
    page.drawRectangle({ x: x + 40, y: y + 40, width: 20, height: 20, color: rgb(0, 0, 0) });
  }

  const labels = await new A4QuadrantsLayout().extractLabels(await fileRecord(source, "a4-quadrants"));
  assert(labels.length === 4, `Expected four quadrant labels, got ${labels.length}`);
  for (const [index, label] of labels.entries()) {
    const image = await render(label.pdfBuffer);
    assertSize(image, 200, 300, `Quadrant ${index} page size`);
    const color = colors[index].map((value) => Math.round(value * 255));
    assertColor(image, 1, 150, [255, 255, 255], `Quadrant ${index} left margin`);
    assertColor(image, 199, 150, [255, 255, 255], `Quadrant ${index} right margin`);
    assertColor(image, 100, 2, [255, 255, 255], `Quadrant ${index} bottom margin`);
    assertColor(image, 100, 298, [255, 255, 255], `Quadrant ${index} top margin`);
    assertColor(image, 4, 150, color, `Quadrant ${index} left crop`);
    assertColor(image, 100, 294, color, `Quadrant ${index} top crop`);
    assertColor(image, 40, 50, [0, 0, 0], `Quadrant ${index} marker`);
    assertColor(image, 35, 50, color, `Quadrant ${index} marker placement`);
    assertColor(image, 59, 50, color, `Quadrant ${index} marker width`);
  }
  return labels;
}

/** @returns {Promise<object[]>} */
async function testRescaled() {
  const labels = [];
  for (const rotation of [0, 90, 180, 270]) {
    const source = await PDFDocument.create();
    const page = source.addPage([400, 600]);
    page.setRotation(degrees(rotation));
    page.drawRectangle({ x: 0, y: 0, width: 400, height: 600, color: rgb(0, 0, 0) });
    page.drawRectangle({ x: 30, y: 40, width: 40, height: 40, color: rgb(1, 0, 0) });
    const [label] = await new RescaledWholePageLayout().extractLabels(await fileRecord(source, "whole-page-rescaled"));
    const image = await render(label.pdfBuffer);
    const swapped = rotation === 90 || rotation === 270;
    const width = swapped ? 300 : 200;
    const height = swapped ? 200 : 300;
    assertSize(image, width, height, `Rotation ${rotation} page size`);
    assertColor(image, width * 0.02, height / 2, [255, 255, 255], `Rotation ${rotation} left margin`);
    assertColor(image, width * 0.98, height / 2, [255, 255, 255], `Rotation ${rotation} right margin`);
    assertColor(image, width / 2, height * 0.02, [255, 255, 255], `Rotation ${rotation} bottom margin`);
    assertColor(image, width / 2, height * 0.98, [255, 255, 255], `Rotation ${rotation} top margin`);
    assertColor(image, width * 0.03, height / 2, [0, 0, 0], `Rotation ${rotation} left content boundary`);
    assertColor(image, width * 0.97, height / 2, [0, 0, 0], `Rotation ${rotation} right content boundary`);
    assertColor(image, width / 2, height * 0.03, [0, 0, 0], `Rotation ${rotation} bottom content boundary`);
    assertColor(image, width / 2, height * 0.97, [0, 0, 0], `Rotation ${rotation} top content boundary`);
    const markerX = 50 * 0.475;
    const markerY = 60 * 0.475;
    const positions = {
      0: [markerX, markerY],
      90: [markerY, 190 - markerX],
      180: [190 - markerX, 285 - markerY],
      270: [285 - markerY, markerX],
    };
    const [x, y] = positions[rotation];
    assertColor(image, x + width * 0.025, y + height * 0.025, [255, 0, 0], `Rotation ${rotation} marker`);
    labels.push(label);
  }
  return labels;
}

/** @returns {Promise<void>} */
async function testEbayReturn() {
  const source = await PDFDocument.create();
  source.addPage([600, 840]);
  const page = source.addPage([600, 840]);
  page.drawRectangle({ x: 96, y: 510, width: 408, height: 260, color: rgb(0, 0, 0) });
  page.drawRectangle({ x: 460, y: 720, width: 20, height: 20, color: rgb(1, 0, 0) });
  page.drawRectangle({ x: 100, y: 100, width: 400, height: 300, color: rgb(0, 0, 1) });
  const bytes = await source.save();
  const [returnFile, otherEbayFile] = await normalizeFiles([
    new File([bytes], "ebay.co.uk_rtn_Return_ReturnsDetail_returnId=123.pdf"),
    new File([bytes], "ebay-orders.pdf"),
  ]);
  assert(returnFile.pageDocumentTypes.every((type) => type === "ebay-return"), "Expected eBay return default");
  assert(otherEbayFile.documentType === "a4-quadrants", "Expected other eBay files to default to 2x2");

  const layout = getLayoutById(returnFile.documentType);
  const labels = await layout.extractLabels(returnFile, [1]);
  assert(labels.length === 1 && labels[0].sourcePage === 2, "Expected one label from the selected page");
  const image = await render(labels[0].pdfBuffer);
  assertSize(image, 300, 420, "eBay return label page size");
  assertColor(image, 50, 380, [255, 0, 0], "eBay return upright marker");
  assertColor(image, 11, 7, [0, 0, 0], "eBay return lower-left label edge");
  assertColor(image, 269, 413, [0, 0, 0], "eBay return upper-right label edge");
  assertColor(image, 285, 210, [255, 255, 255], "eBay return crop excludes the lower half");

  const merged = await render(await layout.composeOutput(labels, { slotPattern: [3] }));
  assertSize(merged, 600, 840, "eBay return merged sheet size");
  assertColor(merged, 350, 380, [255, 0, 0], "eBay return label in selected output slot");
}

/** @param {object} quadrant @param {object} rescaled @returns {Promise<void>} */
async function testMixedPartialOutput(quadrant, rescaled) {
  const image = await render(await composeLabelsToGrid([quadrant, rescaled], { slotPattern: [0, 3] }));
  assertSize(image, 400, 600, "Mixed output page size");
  assertColor(image, 100, 450, colors[0].map((value) => Math.round(value * 255)), "Top-left label");
  assertColor(image, 300, 150, [0, 0, 0], "Bottom-right label");
  assertColor(image, 300, 450, [255, 255, 255], "Unused top-right slot");
  assertColor(image, 100, 150, [255, 255, 255], "Unused bottom-left slot");
}

try {
  const quadrantLabels = await testQuadrants();
  const rescaledLabels = await testRescaled();
  await testEbayReturn();
  await testMixedPartialOutput(quadrantLabels[0], rescaledLabels[0]);
  results.textContent = "PASS: quadrant crops, rescaled rotations, eBay returns, and mixed partial-sheet output";
  document.body.dataset.testResult = "passed";
} catch (error) {
  results.textContent = `FAIL: ${error.stack}`;
  document.body.dataset.testResult = "failed";
  throw error;
}
