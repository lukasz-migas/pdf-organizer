import { LabelLayoutStrategy } from "./base.js";
import { composeLabelsToGrid, createLabelRecord } from "./helpers.js";

const { PDFDocument, degrees } = window.PDFLib;

export class EbayReturnLayout extends LabelLayoutStrategy {
  constructor() {
    super({ id: "ebay-return", name: "eBay return" });
  }

  /**
   * Crop the sideways label centered in the top half and turn it upright.
   * @param {object} fileRecord
   * @param {number[]} [pageIndexes]
   * @returns {Promise<object[]>}
   */
  async extractLabels(fileRecord, pageIndexes) {
    const sourcePdf = await PDFDocument.load(fileRecord.arrayBuffer.slice(0));
    const labels = [];
    const selectedPageIndexes = pageIndexes ?? Array.from({ length: sourcePdf.getPageCount() }, (_, index) => index);

    for (const pageIndex of selectedPageIndexes) {
      const page = sourcePdf.getPage(pageIndex);
      const { x, y, width, height } = page.getCropBox();
      const labelWidth = width / 2;
      const labelHeight = height / 2;
      // Center a landscape crop in the top half, using PDF coordinates from the bottom left.
      const left = x + (width - labelHeight) / 2;
      const bottom = y + height * 0.75 - labelWidth / 2;
      const labelPdf = await PDFDocument.create();
      const labelPage = labelPdf.addPage([labelWidth, labelHeight]);
      const embeddedPage = await labelPdf.embedPage(page, {
        left,
        bottom,
        right: left + labelHeight,
        top: bottom + labelWidth,
      });

      labelPage.drawPage(embeddedPage, { x: labelWidth, y: 0, rotate: degrees(90) });

      const pdfBytes = await labelPdf.save();
      const pdfBuffer = pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength);
      labels.push(
        await createLabelRecord({
          id: `${fileRecord.id}-p${pageIndex + 1}-${this.id}`,
          fileRecord,
          sourcePage: pageIndex + 1,
          partKey: this.id,
          pdfBuffer,
        }),
      );
    }

    return labels;
  }

  /**
   * Compose the upright labels into the standard 2x2 output grid.
   * @param {object[]} labels
   * @param {object} options
   * @returns {Promise<ArrayBuffer>}
   */
  async composeOutput(labels, options) {
    return composeLabelsToGrid(labels, options);
  }
}
