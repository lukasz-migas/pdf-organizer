import { LabelLayoutStrategy } from "./base.js";
import { composeLabelsToGrid, createLabelRecord } from "./helpers.js";

const { PDFDocument, degrees } = window.PDFLib;
const SCALE_FACTOR = 0.5;
const CONTENT_SCALE_FACTOR = 0.95;

/**
 * Treat each complete source page as one label scaled to a grid quadrant.
 */
export class RescaledWholePageLayout extends LabelLayoutStrategy {
  constructor() {
    super({ id: "whole-page-rescaled", name: "1x1 (rescale)" });
  }

  /**
   * Extract each source page as a centered label on a half-size page.
   *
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
      const halfWidth = width * SCALE_FACTOR;
      const halfHeight = height * SCALE_FACTOR;
      const contentWidth = halfWidth * CONTENT_SCALE_FACTOR;
      const contentHeight = halfHeight * CONTENT_SCALE_FACTOR;
      const pageRotation = ((page.getRotation().angle % 360) + 360) % 360;
      const drawRotation = (360 - pageRotation) % 360;
      const swapsDimensions = drawRotation === 90 || drawRotation === 270;
      const labelWidth = swapsDimensions ? halfHeight : halfWidth;
      const labelHeight = swapsDimensions ? halfWidth : halfHeight;
      const labelPdf = await PDFDocument.create();
      const labelPage = labelPdf.addPage([labelWidth, labelHeight]);
      const embeddedPage = await labelPdf.embedPage(page);
      const drawnWidth = swapsDimensions ? contentHeight : contentWidth;
      const drawnHeight = swapsDimensions ? contentWidth : contentHeight;
      let x = (labelWidth - drawnWidth) / 2;
      let y = (labelHeight - drawnHeight) / 2;

      if (drawRotation === 90) {
        x += contentHeight;
      } else if (drawRotation === 180) {
        x += contentWidth;
        y += contentHeight;
      } else if (drawRotation === 270) {
        y += contentWidth;
      }

      labelPage.drawPage(embeddedPage, {
        x,
        y,
        width: contentWidth,
        height: contentHeight,
        rotate: degrees(drawRotation),
      });

      const pdfBytes = await labelPdf.save();
      const pdfBuffer = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength);
      labels.push(
        await createLabelRecord({
          id: `${fileRecord.id}-p${pageIndex + 1}-full-rescaled`,
          fileRecord,
          sourcePage: pageIndex + 1,
          partKey: "full-page-rescaled",
          pdfBuffer,
        }),
      );
    }

    return labels;
  }

  /**
   * Compose the extracted labels into the standard output grid.
   *
   * @param {Array<object>} labels
   * @param {object} options
   * @returns {Promise<ArrayBuffer>}
   */
  async composeOutput(labels, options) {
    return composeLabelsToGrid(labels, options);
  }
}
