import { LabelLayoutStrategy } from "./base.js";
import { composeLabelsToGrid, createLabelRecord } from "./helpers.js";

const { PDFDocument } = window.PDFLib;
const SCALE_FACTOR = 0.5;

/**
 * Treat each complete source page as one label scaled to a grid quadrant.
 */
export class RescaledWholePageLayout extends LabelLayoutStrategy {
  constructor() {
    super({ id: "whole-page-rescaled", name: "1x1 (rescale)" });
  }

  /**
   * Extract each source page as one half-scale label.
   *
   * @param {object} fileRecord
   * @returns {Promise<Array<object>>}
   */
  async extractLabels(fileRecord) {
    const sourcePdf = await PDFDocument.load(fileRecord.arrayBuffer.slice(0));
    const labels = [];

    for (let pageIndex = 0; pageIndex < sourcePdf.getPageCount(); pageIndex += 1) {
      const page = sourcePdf.getPage(pageIndex);
      const { width, height } = page.getSize();
      const labelWidth = width * SCALE_FACTOR;
      const labelHeight = height * SCALE_FACTOR;
      const labelPdf = await PDFDocument.create();
      const labelPage = labelPdf.addPage([labelWidth, labelHeight]);
      const embeddedPage = await labelPdf.embedPage(page);

      labelPage.drawPage(embeddedPage, {
        x: 0,
        y: 0,
        width: labelWidth,
        height: labelHeight,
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
