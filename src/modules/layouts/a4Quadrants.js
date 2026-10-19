import { LabelLayoutStrategy } from "./base.js";
import { renderPdfPageToCanvas } from "../pdf/preview.js";
import { composeLabelsToGrid, createLabelRecord } from "./helpers.js";

const { PDFDocument } = window.PDFLib;
const TRIM_FACTOR = 0.03;

const QUADRANTS = [
  { key: "top-left", xFactor: 0, yFactor: 1 },
  { key: "top-right", xFactor: 1, yFactor: 1 },
  { key: "bottom-left", xFactor: 0, yFactor: 0 },
  { key: "bottom-right", xFactor: 1, yFactor: 0 },
];

export class A4QuadrantsLayout extends LabelLayoutStrategy {
  constructor() {
    super({ id: "a4-quadrants", name: "2x2" });
  }

  /**
   * @param {object} fileRecord
   * @param {number[]} [pageIndexes]
   * @returns {Promise<Array<object>>}
   */
  async extractLabels(fileRecord, pageIndexes) {
    const sourcePdf = await PDFDocument.load(fileRecord.arrayBuffer.slice(0));
    const labels = [];
    const selectedPageIndexes = pageIndexes ?? Array.from({ length: sourcePdf.getPageCount() }, (_, index) => index);

    for (const pageIndex of selectedPageIndexes) {
      const page = sourcePdf.getPage(pageIndex);
      const { width, height } = page.getSize();
      const quadrantWidth = width / 2;
      const quadrantHeight = height / 2;
      const trimWidth = quadrantWidth * TRIM_FACTOR;
      const trimHeight = quadrantHeight * TRIM_FACTOR;
      const pagePreview = await renderPdfPageToCanvas(fileRecord.arrayBuffer, pageIndex, 0.55);

      for (const quadrant of QUADRANTS) {
        const x = quadrant.xFactor * quadrantWidth;
        const y = quadrant.yFactor * quadrantHeight;
        const isBlank = detectBlankQuadrant(pagePreview, quadrant);

        if (isBlank) {
          continue;
        }

        const labelPdf = await PDFDocument.create();
        const labelPage = labelPdf.addPage([quadrantWidth, quadrantHeight]);
        const embeddedPage = await labelPdf.embedPage(page, {
          left: x + trimWidth,
          right: x + quadrantWidth,
          bottom: y,
          top: y + quadrantHeight - trimHeight,
        });

        labelPage.drawPage(embeddedPage, {
          x: trimWidth / 2,
          y: trimHeight / 2,
          width: quadrantWidth - trimWidth,
          height: quadrantHeight - trimHeight,
        });

        const pdfBytes = await labelPdf.save();
        const pdfBuffer = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength);
        labels.push(
          await createLabelRecord({
            id: `${fileRecord.id}-p${pageIndex + 1}-${quadrant.key}`,
            fileRecord,
            sourcePage: pageIndex + 1,
            partKey: quadrant.key,
            pdfBuffer,
          }),
        );
      }
    }

    return labels;
  }

  async composeOutput(labels, options) {
    return composeLabelsToGrid(labels, options);
  }
}

function detectBlankQuadrant(pageCanvas, quadrant) {
  const width = Math.floor(pageCanvas.width / 2);
  const height = Math.floor(pageCanvas.height / 2);
  const startX = quadrant.xFactor * width;
  const startY = quadrant.yFactor === 1 ? 0 : height;
  const context = pageCanvas.getContext("2d", { willReadFrequently: true });
  const { data } = context.getImageData(startX, startY, width, height);

  let nonWhiteSamples = 0;
  const sampleStep = 16;

  for (let index = 0; index < data.length; index += 4 * sampleStep) {
    const red = data[index];
    const green = data[index + 1];
    const blue = data[index + 2];
    const alpha = data[index + 3];

    if (alpha < 10) {
      continue;
    }

    const luminance = (red + green + blue) / 3;
    if (luminance < 245) {
      nonWhiteSamples += 1;
    }
  }

  return nonWhiteSamples < 120;
}
