import { createState } from "./state.js";
import { composeLabels, findLabels, getLayout, LAYOUTS, SHEET_PATTERNS } from "../../vendor/label-engine.js";
import { loadPdfFiles } from "./pdf/fileStore.js";
import { renderLabelPreviews } from "./pdf/preview.js";
import {
  clearDragState,
  closePreviewModal,
  getDom,
  openPreviewModal,
  renderLabels,
  renderMergedPreview,
  renderOutputPlanner,
  getOutputPlanCount,
  resetOutputPlanCounts,
  renderSourceFiles,
  setActionState,
  setOutputPlanCount,
  setOutputPlanSummary,
  setProgress,
  setProgressVisibility,
  setStatus,
  wireDropZone,
} from "./ui.js";

/**
 * @typedef {object} PreviewItem
 * @property {string} src
 * @property {string} title
 * @property {string} caption
 */

/**
 * Create and wire the PDF organizer browser app.
 *
 * @returns {void}
 */
export function createApp() {
  const state = createState();
  const dom = getDom();
  const layouts = LAYOUTS;
  const outputPatterns = SHEET_PATTERNS;

  if (window.location.protocol === "file:") {
    setStatus(dom, "Run this app through a local web server, for example: python3 -m http.server 8000");
  }

  renderOutputPlanner(dom, outputPatterns);
  updateOutputPlanSummary();
  wireDropZone(dom, (fileList) => handleIncomingFiles(fileList));

  dom.browseButton.addEventListener("click", () => dom.fileInput.click());
  dom.fileInput.addEventListener("change", async (event) => {
    await handleIncomingFiles(event.target.files);
    dom.fileInput.value = "";
  });
  dom.extractButton.addEventListener("click", () => extractLabels());
  dom.mergeButton.addEventListener("click", () => mergeLabels());
  dom.outputFormat.addEventListener("change", () => handleOutputFormatChange());
  dom.resetOutputPlanButton.addEventListener("click", () => resetOutputPlan());
  dom.outputPlanner.addEventListener("click", (event) => handleOutputPlanClick(event));
  dom.clearButton.addEventListener("click", () => clearAllFiles());
  dom.downloadButton.addEventListener("click", () => downloadMergedPdf());
  dom.printButton.addEventListener("click", () => printMergedPdf());
  dom.sourceList.addEventListener("change", async (event) => handleDocumentTypeChange(event));
  dom.sourceList.addEventListener("click", async (event) => {
    if (await handleRemoveFile(event)) {
      return;
    }
    handlePreviewClick(event);
  });
  dom.labelGrid.addEventListener("click", (event) => handlePreviewClick(event));
  dom.labelGrid.addEventListener("change", async (event) => handleLabelSelectionChange(event));
  dom.mergedPreview.addEventListener("click", (event) => handlePreviewClick(event));
  dom.labelGrid.addEventListener("dragstart", (event) => handleLabelDragStart(event));
  dom.labelGrid.addEventListener("dragover", (event) => handleLabelDragOver(event));
  dom.labelGrid.addEventListener("dragleave", (event) => handleLabelDragLeave(event));
  dom.labelGrid.addEventListener("drop", (event) => handleLabelDrop(event));
  dom.labelGrid.addEventListener("dragend", () => clearDragState(dom));
  dom.checkAllLabelsButton.addEventListener("click", async () => selectAllLabels(true));
  dom.uncheckAllLabelsButton.addEventListener("click", async () => selectAllLabels(false));
  dom.previousModalButton.addEventListener("click", () => movePreview(-1));
  dom.nextModalButton.addEventListener("click", () => movePreview(1));
  dom.closeModalButton.addEventListener("click", () => closeActivePreview());
  dom.modalBackdrop.addEventListener("click", () => closeActivePreview());
  window.addEventListener("keydown", (event) => {
    if (dom.previewModal.hidden) {
      return;
    }

    if (event.key === "Escape") {
      closeActivePreview();
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      movePreview(-1);
      return;
    }

    if (event.key === "ArrowRight") {
      event.preventDefault();
      movePreview(1);
    }
  });

  setActionState(dom, { canExtract: false, canMerge: false, canExport: false });
  setProgressVisibility(dom, false);
  setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });

  let draggedLabelId = null;

  async function handleIncomingFiles(fileList) {
    try {
      const validFiles = Array.from(fileList ?? []).filter(
        (file) => file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"),
      );

      if (!validFiles.length) {
        setStatus(dom, "Only PDF files are supported.");
        return;
      }

      setStatus(dom, "Loading source PDF previews...");
      setProgressVisibility(dom, true);
      setProgress(dom, { phase: "Loading", value: 0, total: validFiles.length, label: "Starting" });
      const { loaded, failed } = await loadPdfFiles(validFiles);
      state.files = [...state.files, ...loaded];
      state.labels = [];
      await resetMergedOutput();

      renderSourceFiles(dom, state.files, layouts);
      renderLabels(dom, state.labels);
      setProgressVisibility(dom, false);
      setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });
      setActionState(dom, { canExtract: state.files.length > 0, canMerge: false, canExport: false });
      setStatus(
        dom,
        [
          `${state.files.length} PDF file${state.files.length === 1 ? "" : "s"} ready.`,
          ...failed.map(({ name, reason }) => `${name} was not added. ${reason}`),
        ].join(" "),
      );
    } catch (error) {
      console.error(error);
      setProgressVisibility(dom, false);
      setStatus(dom, `Could not load PDF files: ${error.message}`);
    }
  }

  async function extractLabels() {
    if (!state.files.length) {
      return;
    }

    try {
      setStatus(dom, "Extracting labels...");
      setActionState(dom, { canExtract: false, canMerge: false, canExport: false });
      setProgressVisibility(dom, true);
      setProgress(dom, { phase: "Extracting", value: 0, total: state.files.length, label: "Starting" });

      const extractedLabels = [];

      for (let index = 0; index < state.files.length; index += 1) {
        const file = state.files[index];
        const pageTypes = getAssignedPageTypes(file);
        const layoutNames = [...new Set(pageTypes)].map((documentType) => getLayout(documentType).name);
        const fileLabels = [];

        for (const [pageIndex, documentType] of pageTypes.entries()) {
          const labels = findLabels(file.bytes, pageIndex, file.thumbnails[pageIndex].ink, documentType);
          const previews = await renderLabelPreviews(file.bytes, pageIndex, labels);
          fileLabels.push(
            ...labels.map((label, labelIndex) => ({
              id: `${file.id}-p${pageIndex + 1}-${labelIndex + 1}`,
              sourceFileName: file.file.name,
              sourcePage: pageIndex + 1,
              label,
              ...previews[labelIndex],
              selected: !label.optional,
            })),
          );
        }

        extractedLabels.push(...fileLabels);
        renderLabels(dom, extractedLabels);
        setProgress(dom, {
          phase: "Extracting",
          value: index + 1,
          total: state.files.length,
          label: `${index + 1}/${state.files.length} files`,
        });
        setStatus(
          dom,
          `Processed ${file.file.name} as ${layoutNames.join(", ")}: ${fileLabels.length} labels detected.`,
        );
      }

      state.labels = extractedLabels;
      if (!state.labels.length) {
        await resetMergedOutput();
        setProgress(dom, { phase: "Extracting", value: state.files.length, total: state.files.length, label: "No labels found" });
        setProgressVisibility(dom, false);
        setActionState(dom, { canExtract: state.files.length > 0, canMerge: false, canExport: false });
        setStatus(dom, "No non-blank labels were detected.");
        return;
      }

      setProgress(dom, {
        phase: "Extracting",
        value: state.files.length,
        total: state.files.length,
        label: `${state.labels.length} labels ready`,
      });
      setActionState(dom, {
        canExtract: state.files.length > 0,
        canMerge: hasSelectedLabels(),
        canExport: false,
      });
      setProgressVisibility(dom, false);
      setStatus(dom, `Done. ${state.labels.length} labels extracted and ready to merge.`);
      scrollToElement(dom.labelsPanel);
    } catch (error) {
      console.error(error);
      setProgress(dom, { phase: "Extracting", value: 0, total: state.files.length, label: "Failed" });
      setProgressVisibility(dom, false);
      setActionState(dom, {
        canExtract: state.files.length > 0,
        canMerge: hasSelectedLabels(),
        canExport: Boolean(state.merged),
      });
      setStatus(dom, `Extraction failed: ${error.message}`);
    }
  }

  async function mergeLabels() {
    const selectedLabels = getSelectedLabels();

    if (!selectedLabels.length) {
      return;
    }

    try {
      setStatus(dom, "Building merged PDF...");
      setActionState(dom, { canExtract: false, canMerge: false, canExport: false });
      setProgressVisibility(dom, true);
      setProgress(dom, { phase: "Merging", value: 0, total: 1, label: "Building" });

      const mergedBuffer = await composeLabels(
        selectedLabels.map(({ label }) => label),
        {
          format: dom.outputFormat.value,
          dividers: dom.dividerToggle.checked,
          plannedSheets: getRequestedSlotPlans(),
        },
      );
      setProgress(dom, { phase: "Merging", value: 1, total: 1, label: "Rendering preview" });
      state.merged = createBlobRecord(mergedBuffer, "organized-labels.pdf");

      state.mergedPreviewPages = await renderMergedPreview(dom, mergedBuffer);
      setProgress(dom, { phase: "Merging", value: 1, total: 1, label: "Complete" });
      setActionState(dom, {
        canExtract: state.files.length > 0,
        canMerge: hasSelectedLabels(),
        canExport: true,
      });
      setProgressVisibility(dom, false);
      setStatus(dom, `Done. ${selectedLabels.length} selected labels merged into a new output PDF.`);
      scrollToElement(dom.result);
    } catch (error) {
      console.error(error);
      setProgress(dom, { phase: "Merging", value: 0, total: 1, label: "Failed" });
      setProgressVisibility(dom, false);
      setActionState(dom, {
        canExtract: state.files.length > 0,
        canMerge: hasSelectedLabels(),
        canExport: Boolean(state.merged),
      });
      setStatus(dom, `Merge failed: ${error.message}`);
    }
  }

  function downloadMergedPdf() {
    if (!state.merged) {
      return;
    }

    const link = document.createElement("a");
    link.href = state.merged.url;
    link.download = state.merged.filename;
    link.click();
  }

  /**
   * Open the browser print dialog for the merged PDF without leaving the page.
   *
   * The PDF is loaded in a hidden same-page iframe so print() can be called on it.
   * If the browser refuses, the PDF opens in a new tab as a fallback.
   *
   * @returns {void}
   */
  function printMergedPdf() {
    if (!state.merged) {
      return;
    }

    removePrintFrame();
    setStatus(dom, "Preparing print dialog...");

    const frame = document.createElement("iframe");
    frame.className = "print-frame";
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.addEventListener(
      "load",
      () => {
        // Give the built-in PDF viewer a moment to finish rendering before printing.
        setTimeout(() => {
          try {
            frame.contentWindow.focus();
            frame.contentWindow.print();
            setStatus(dom, "Print dialog opened.");
          } catch (error) {
            console.error(error);
            openMergedPdfInNewTab();
          }
        }, 500);
      },
      { once: true },
    );
    frame.src = state.merged.url;
    document.body.append(frame);
  }

  function openMergedPdfInNewTab() {
    const opened = window.open(state.merged.url, "_blank");
    setStatus(
      dom,
      opened
        ? "Could not open the print dialog directly. The PDF opened in a new tab, print it from there."
        : "Could not open the print dialog. Download the PDF and print it manually.",
    );
  }

  function removePrintFrame() {
    document.querySelector(".print-frame")?.remove();
  }

  async function resetMergedOutput() {
    removePrintFrame();
    if (state.merged?.url) {
      URL.revokeObjectURL(state.merged.url);
    }
    state.merged = null;
    state.mergedPreviewPages = [];
    await renderMergedPreview(dom, null);
  }

  /**
   * Apply a document-type change from the source PDF controls.
   *
   * @param {Event} event
   * @returns {Promise<void>}
   */
  async function handleDocumentTypeChange(event) {
    const pageSelect = event.target.closest("[data-page-type-select]");
    if (pageSelect) {
      await handlePageTypeChange(pageSelect);
      return;
    }

    const fileSelect = event.target.closest("[data-file-type-select]");
    if (fileSelect) {
      await handleFileTypeChange(fileSelect);
    }
  }

  /**
   * Apply one document type to every page in a source PDF.
   *
   * @param {HTMLSelectElement} select
   * @returns {Promise<void>}
   */
  async function handleFileTypeChange(select) {
    const file = state.files.find((entry) => entry.id === select.dataset.fileId);
    if (!file) {
      return;
    }

    file.documentType = select.value;
    file.pageDocumentTypes = file.thumbnails.map(() => select.value);
    await resetAfterDocumentTypeChange(
      `Updated every page in ${file.file.name} to ${getLayout(select.value).name}.`,
    );
  }

  /**
   * Apply one document type to a single source page.
   *
   * @param {HTMLSelectElement} select
   * @returns {Promise<void>}
   */
  async function handlePageTypeChange(select) {
    const file = state.files.find((entry) => entry.id === select.dataset.fileId);
    const pageIndex = Number.parseInt(select.dataset.pageIndex, 10);
    if (!file || !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= file.thumbnails.length) {
      return;
    }

    const pageDocumentTypes = [...getAssignedPageTypes(file)];
    pageDocumentTypes[pageIndex] = select.value;
    file.pageDocumentTypes = pageDocumentTypes;
    file.documentType = getUniformDocumentType(pageDocumentTypes);

    await resetAfterDocumentTypeChange(
      `Updated ${file.file.name} page ${pageIndex + 1} to ${getLayout(select.value).name}.`,
    );
  }

  /**
   * Clear generated output after changing source-page interpretation.
   *
   * @param {string} message
   * @returns {Promise<void>}
   */
  async function resetAfterDocumentTypeChange(message) {
    state.labels = [];
    renderLabels(dom, state.labels);
    await resetMergedOutput();
    setProgressVisibility(dom, false);
    setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });
    renderSourceFiles(dom, state.files, layouts);
    setActionState(dom, { canExtract: state.files.length > 0, canMerge: false, canExport: false });
    setStatus(dom, message);
  }

  async function handleRemoveFile(event) {
    const button = event.target.closest("[data-remove-file-id]");
    if (!button) {
      return false;
    }

    const fileId = button.dataset.removeFileId;
    const removedFile = state.files.find((entry) => entry.id === fileId);
    if (!removedFile) {
      return true;
    }

    state.files = state.files.filter((entry) => entry.id !== fileId);
    state.labels = [];
    renderSourceFiles(dom, state.files, layouts);
    renderLabels(dom, state.labels);
    await resetMergedOutput();
    setProgressVisibility(dom, false);
    setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });
    setActionState(dom, {
      canExtract: state.files.length > 0,
      canMerge: false,
      canExport: false,
    });
    setStatus(
      dom,
      state.files.length
        ? `Removed ${removedFile.file.name}. Extract labels again to rebuild the working set.`
        : "Waiting for PDF files.",
    );
    return true;
  }

  function handlePreviewClick(event) {
    const trigger = event.target.closest("[data-preview-type]");
    if (!trigger) {
      return;
    }

    openPreviewAt(getPreviewItems(trigger), Number.parseInt(trigger.dataset.previewIndex ?? "0", 10) || 0);
  }

  function handleLabelDragStart(event) {
    const card = event.target.closest("[data-label-id]");
    if (!card) {
      return;
    }

    draggedLabelId = card.dataset.labelId;
    card.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedLabelId);
  }

  function handleLabelDragOver(event) {
    if (!draggedLabelId) {
      return;
    }

    const card = event.target.closest("[data-label-id]");
    if (!card || card.dataset.labelId === draggedLabelId) {
      return;
    }

    event.preventDefault();
    clearDragState(dom);
    card.classList.add("is-drop-target");
  }

  function handleLabelDragLeave(event) {
    const card = event.target.closest("[data-label-id]");
    if (!card) {
      return;
    }

    card.classList.remove("is-drop-target");
  }

  async function handleLabelDrop(event) {
    if (!draggedLabelId) {
      return;
    }

    const card = event.target.closest("[data-label-id]");
    clearDragState(dom);

    if (!card || card.dataset.labelId === draggedLabelId) {
      draggedLabelId = null;
      return;
    }

    event.preventDefault();
    const fromIndex = state.labels.findIndex((label) => label.id === draggedLabelId);
    const toIndex = state.labels.findIndex((label) => label.id === card.dataset.labelId);

    if (fromIndex === -1 || toIndex === -1) {
      draggedLabelId = null;
      return;
    }

    const [movedLabel] = state.labels.splice(fromIndex, 1);
    state.labels.splice(toIndex, 0, movedLabel);
    renderLabels(dom, state.labels);
    await resetMergedOutput();
    setProgressVisibility(dom, false);
    setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });
    setActionState(dom, {
      canExtract: state.files.length > 0,
      canMerge: hasSelectedLabels(),
      canExport: false,
    });
    setStatus(dom, "Label order updated. Re-run merge to build a PDF with the new sequence.");
    draggedLabelId = null;
  }

  async function clearAllFiles() {
    closeActivePreview();
    state.files = [];
    state.labels = [];
    state.mergedPreviewPages = [];
    renderSourceFiles(dom, state.files, layouts);
    renderLabels(dom, state.labels);
    await resetMergedOutput();
    resetOutputPlanCounts(dom);
    updateOutputPlanSummary();
    setProgressVisibility(dom, false);
    setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });
    setActionState(dom, { canExtract: false, canMerge: false, canExport: false });
    setStatus(dom, "Waiting for PDF files.");
    dom.fileInput.value = "";
  }

  function getRequestedSlotPlans() {
    const plans = [];

    for (const pattern of outputPatterns) {
      const count = getOutputPlanCount(dom, pattern.id);
      if (!Number.isFinite(count) || count <= 0) {
        continue;
      }

      for (let index = 0; index < count; index += 1) {
        plans.push(pattern.slots);
      }
    }

    return plans;
  }

  /**
   * Show the options for the chosen label format and drop the outdated PDF.
   *
   * @returns {Promise<void>}
   */
  async function handleOutputFormatChange() {
    const isSheet = dom.outputFormat.value === "a4-2x2";
    dom.dividerField.hidden = !isSheet;
    dom.outputPlanPanel.hidden = !isSheet;
    await resetMergedOutput();
    setActionState(dom, {
      canExtract: state.files.length > 0,
      canMerge: hasSelectedLabels(),
      canExport: false,
    });
  }

  function resetOutputPlan() {
    resetOutputPlanCounts(dom);
    updateOutputPlanSummary();
    setStatus(dom, "Output sheet plan reset. Standard 2x2 output will be used unless you set counts again.");
  }

  function handleOutputPlanClick(event) {
    const decrementButton = event.target.closest("[data-pattern-decrement]");
    if (decrementButton) {
      const patternId = decrementButton.dataset.patternDecrement;
      const nextCount = Math.max(0, getOutputPlanCount(dom, patternId) - 1);
      setOutputPlanCount(dom, patternId, nextCount);
      updateOutputPlanSummary();
      setStatus(dom, `${getPatternName(patternId)} set to ${nextCount}.`);
      return;
    }

    const incrementButton = event.target.closest("[data-pattern-increment]");
    if (incrementButton) {
      const patternId = incrementButton.dataset.patternIncrement;
      const nextCount = getOutputPlanCount(dom, patternId) + 1;
      setOutputPlanCount(dom, patternId, nextCount);
      updateOutputPlanSummary();
      setStatus(dom, `${getPatternName(patternId)} set to ${nextCount}.`);
      return;
    }
  }

  function getPatternName(patternId) {
    return outputPatterns.find((pattern) => pattern.id === patternId).name;
  }

  function updateOutputPlanSummary() {
    const slotCount = outputPatterns.reduce((total, pattern) => {
      const count = getOutputPlanCount(dom, pattern.id);
      return total + Math.max(0, count) * pattern.slots.length;
    }, 0);

    setOutputPlanSummary(dom, slotCount);
  }

  /**
   * Return one document-type assignment for every source page.
   *
   * @param {object} file
   * @returns {string[]}
   */
  function getAssignedPageTypes(file) {
    if (file.pageDocumentTypes?.length === file.thumbnails.length) {
      return file.pageDocumentTypes;
    }

    const fallbackType = file.documentType ?? layouts[0].id;
    return file.thumbnails.map(() => fallbackType);
  }

  /**
   * Return the shared document type, or null when page assignments differ.
   *
   * @param {string[]} pageDocumentTypes
   * @returns {string | null}
   */
  function getUniformDocumentType(pageDocumentTypes) {
    const [firstDocumentType] = pageDocumentTypes;
    if (!firstDocumentType) {
      return null;
    }

    return pageDocumentTypes.every((documentType) => documentType === firstDocumentType)
      ? firstDocumentType
      : null;
  }

  /**
   * Build the local preview list for a clicked thumbnail.
   *
   * @param {HTMLElement} trigger
   * @returns {PreviewItem[]}
   */
  function getPreviewItems(trigger) {
    const previewType = trigger.dataset.previewType;

    if (previewType === "source") {
      const file = state.files.find((entry) => entry.id === trigger.dataset.previewFileId);

      if (!file) {
        return [];
      }

      return file.thumbnails.map((page) => ({
        src: page.fullDataUrl ?? page.dataUrl,
        title: file.file.name,
        caption: `Source page ${page.pageNumber}`,
      }));
    }

    if (previewType === "labels") {
      return state.labels.map((label, index) => ({
        src: label.fullPreviewDataUrl ?? label.previewDataUrl,
        title: `Label ${index + 1}`,
        caption: `${label.sourceFileName} - page ${label.sourcePage}`,
      }));
    }

    if (previewType === "merged") {
      return state.mergedPreviewPages.map((page) => ({
        src: page.fullDataUrl ?? page.dataUrl,
        title: "Merged PDF",
        caption: `Output page ${page.pageNumber}`,
      }));
    }

    return [];
  }

  /**
   * Open the modal at a specific preview item.
   *
   * @param {PreviewItem[]} items
   * @param {number} index
   * @returns {void}
   */
  function openPreviewAt(items, index) {
    if (!items.length) {
      return;
    }

    const safeIndex = Math.min(Math.max(index, 0), items.length - 1);
    const item = items[safeIndex];
    state.previewItems = items;
    state.previewIndex = safeIndex;

    openPreviewModal(dom, {
      ...item,
      index: safeIndex,
      total: items.length,
    });
  }

  /**
   * Move within the current modal preview list.
   *
   * @param {number} step
   * @returns {void}
   */
  function movePreview(step) {
    if (dom.previewModal.hidden || !state.previewItems.length) {
      return;
    }

    const nextIndex = Math.min(Math.max(state.previewIndex + step, 0), state.previewItems.length - 1);

    if (nextIndex === state.previewIndex) {
      return;
    }

    openPreviewAt(state.previewItems, nextIndex);
  }

  /**
   * Close the modal and clear active preview state.
   *
   * @returns {void}
   */
  function closeActivePreview() {
    state.previewItems = [];
    state.previewIndex = 0;
    closePreviewModal(dom);
  }

  async function handleLabelSelectionChange(event) {
    const checkbox = event.target.closest("[data-label-selected-id]");
    if (!checkbox) {
      return;
    }

    const label = state.labels.find((entry) => entry.id === checkbox.dataset.labelSelectedId);
    if (!label) {
      return;
    }

    label.selected = checkbox.checked;
    await updateLabelSelection(`Label ${checkbox.checked ? "included" : "excluded"}.`);
  }

  async function selectAllLabels(selected) {
    if (!state.labels.length) {
      return;
    }

    state.labels.forEach((label) => {
      label.selected = selected;
    });
    await updateLabelSelection(selected ? "All labels included." : "All labels excluded.");
  }

  async function updateLabelSelection(message) {
    const selectedCount = getSelectedLabelCount();

    renderLabels(dom, state.labels);
    await resetMergedOutput();
    setProgressVisibility(dom, false);
    setProgress(dom, { phase: "Idle", value: 0, total: 0, label: "Idle" });
    setActionState(dom, {
      canExtract: state.files.length > 0,
      canMerge: selectedCount > 0,
      canExport: false,
    });
    setStatus(dom, `${message} ${selectedCount}/${state.labels.length} labels selected for merge.`);
  }

  function getSelectedLabels() {
    return state.labels.filter((label) => label.selected !== false);
  }

  function getSelectedLabelCount() {
    return getSelectedLabels().length;
  }

  function hasSelectedLabels() {
    return getSelectedLabelCount() > 0;
  }
}

/**
 * Smoothly bring the next workflow section into view.
 *
 * @param {HTMLElement} element
 * @returns {void}
 */
function scrollToElement(element) {
  element.scrollIntoView({ behavior: "smooth", block: "start" });
}

function createBlobRecord(bytes, filename) {
  const blob = new Blob([bytes], { type: "application/pdf" });
  return {
    blob,
    url: URL.createObjectURL(blob),
    filename,
  };
}
