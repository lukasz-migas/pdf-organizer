export class LabelLayoutStrategy {
  /**
   * @param {{ id: string, name: string }} options
   */
  constructor({ id, name }) {
    this.id = id;
    this.name = name;
  }

  /**
   * Extract labels from all pages or a selected subset.
   *
   * @param {object} fileRecord
   * @param {number[]} [pageIndexes]
   * @returns {Promise<Array<object>>}
   */
  async extractLabels(fileRecord, pageIndexes) {
    void fileRecord;
    void pageIndexes;
    throw new Error("extractLabels must be implemented by concrete layout strategies.");
  }

  /**
   * Compose extracted labels into an output PDF.
   *
   * @param {Array<object>} labels
   * @param {object} options
   * @returns {Promise<ArrayBuffer>}
   */
  async composeOutput(labels, options) {
    void labels;
    void options;
    throw new Error("composeOutput must be implemented by concrete layout strategies.");
  }
}
