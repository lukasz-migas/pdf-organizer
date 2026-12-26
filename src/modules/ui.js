import { renderPdfPreviewPages } from "./pdf/preview.js";

/**
 * Collect the DOM nodes used by the app.
 *
 * @returns {object}
 */
export function getDom() {
  return {
    browseButton: document.querySelector("#browse-button"),
    fileInput: document.querySelector("#file-input"),
    dropZone: document.querySelector("#drop-zone"),
    extractButton: document.querySelector("#extract-button"),
    mergeButton: document.querySelector("#merge-button"),
    outputFormat: document.querySelector("#output-format"),
    outputPlanPanel: document.querySelector("#output-plan-panel"),
    outputPlanner: document.querySelector("#output-planner"),
    outputPlanSummary: document.querySelector("#output-plan-summary"),
    resetOutputPlanButton: document.querySelector("#reset-output-plan-button"),
    dividerField: document.querySelector("#divider-field"),
    dividerToggle: document.querySelector("#divider-toggle"),
    clearButton: document.querySelector("#clear-button"),
    downloadButton: document.querySelector("#download-button"),
    printButton: document.querySelector("#print-button"),
    progressStack: document.querySelector("#progress-stack"),
    progressBar: document.querySelector("#progress-bar"),
    progressPhase: document.querySelector("#progress-phase"),
    progressText: document.querySelector("#progress-text"),
    status: document.querySelector("#status"),
    sourcePanel: document.querySelector("#source-panel"),
    sourceList: document.querySelector("#source-list"),
    labelsPanel: document.querySelector("#labels-panel"),
    exportPanel: document.querySelector("#export-panel"),
    result: document.querySelector("#result"),
    checkAllLabelsButton: document.querySelector("#check-all-labels-button"),
    uncheckAllLabelsButton: document.querySelector("#uncheck-all-labels-button"),
    labelGrid: document.querySelector("#label-grid"),
    mergedPreview: document.querySelector("#merged-preview"),
    previewModal: document.querySelector("#preview-modal"),
    modalBackdrop: document.querySelector("#modal-backdrop"),
    closeModalButton: document.querySelector("#close-modal-button"),
    modalTitle: document.querySelector("#modal-title"),
    modalCaption: document.querySelector("#modal-caption"),
    modalPosition: document.querySelector("#modal-position"),
    modalImage: document.querySelector("#modal-image"),
    previousModalButton: document.querySelector("#modal-previous-button"),
    nextModalButton: document.querySelector("#modal-next-button"),
    sourceSummary: document.querySelector("#source-summary"),
    extractSummary: document.querySelector("#extract-summary"),
    mergedSummary: document.querySelector("#merged-summary"),
  };
}

export function wireDropZone(dom, onFiles) {
  const activate = () => dom.dropZone.classList.add("is-active");
  const deactivate = () => dom.dropZone.classList.remove("is-active");

  const preventWindowDrop = (event) => {
    if (event.dataTransfer?.types?.includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  };

  ["dragenter", "dragover", "drop"].forEach((eventName) => {
    window.addEventListener(eventName, preventWindowDrop);
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    window.addEventListener(eventName, (event) => {
      if (event.dataTransfer?.types?.includes("Files")) {
        activate();
      }
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    window.addEventListener(eventName, (event) => {
      if (eventName === "drop" || event.relatedTarget === null) {
        deactivate();
      }
    });
  });

  window.addEventListener("drop", (event) => {
    if (event.dataTransfer?.files?.length) {
      onFiles(event.dataTransfer.files);
    }
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    dom.dropZone.addEventListener(eventName, (event) => {
      preventWindowDrop(event);
      activate();
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    dom.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      deactivate();
    });
  });
  dom.dropZone.addEventListener("click", (event) => {
    if (event.target !== dom.fileInput) {
      dom.fileInput.click();
    }
  });
  dom.dropZone.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      dom.fileInput.click();
    }
  });
}

/**
 * Render uploaded source PDFs and page thumbnails.
 *
 * @param {object} dom
 * @param {Array<object>} files
 * @param {Array<object>} layouts
 * @returns {void}
 */
export function renderSourceFiles(dom, files, layouts) {
  stepFlags.files = files.length > 0;
  dom.sourcePanel.classList.toggle("has-files", files.length > 0);
  dom.sourceSummary.textContent = files.length
    ? `${files.length} PDF${files.length === 1 ? "" : "s"} added`
    : "";
  dom.sourceList.hidden = !files.length;
  refreshSteps(dom);

  if (!files.length) {
    dom.sourceList.innerHTML = "";
    return;
  }

  dom.sourceList.innerHTML = files
    .map((file) => {
      const pageDocumentTypes = getPageDocumentTypes(file, layouts);
      const uniformDocumentType = getUniformDocumentType(pageDocumentTypes);
      const pageCount = file.thumbnails.length;

      return `
        <article class="file-card">
          <div class="file-card-header">
            <div class="file-card-name">
              <strong>${escapeHtml(file.file.name)}</strong>
              <span>${pageCount} page${pageCount === 1 ? "" : "s"} - ${(file.file.size / 1024).toFixed(1)} KB</span>
            </div>
            <div class="file-card-actions">
              <label class="field">
                <span>Layout for all pages</span>
                <select data-file-type-select data-file-id="${escapeHtml(file.id)}">
                  ${uniformDocumentType ? "" : '<option value="" selected disabled>Mixed</option>'}
                  ${layouts
                    .map(
                      (layout) => `
                        <option value="${layout.id}" ${layout.id === uniformDocumentType ? "selected" : ""}>
                          ${escapeHtml(layout.name)}
                        </option>
                      `,
                    )
                    .join("")}
                </select>
              </label>
              <button
                class="button button-quiet"
                type="button"
                data-remove-file-id="${escapeHtml(file.id)}"
                aria-label="Remove ${escapeHtml(file.file.name)}"
              >
                Remove
              </button>
            </div>
          </div>
          <div class="thumb-strip">
            ${file.thumbnails
              .map(
                (page) => `
                  <div class="source-page-card">
                    <button
                      class="page-thumb-button"
                      type="button"
                      data-preview-type="source"
                      data-preview-file-id="${escapeHtml(file.id)}"
                      data-preview-index="${page.pageNumber - 1}"
                    >
                      <img class="thumb" src="${page.dataUrl}" alt="Preview of ${escapeHtml(file.file.name)} page ${page.pageNumber}" />
                    </button>
                    <label class="page-type-field">
                      <span>Page ${page.pageNumber}</span>
                      <select
                        data-page-type-select
                        data-file-id="${escapeHtml(file.id)}"
                        data-page-index="${page.pageNumber - 1}"
                        aria-label="Layout for ${escapeHtml(file.file.name)} page ${page.pageNumber}"
                      >
                        ${layouts
                          .map(
                            (layout) => `
                              <option value="${layout.id}" ${layout.id === pageDocumentTypes[page.pageNumber - 1] ? "selected" : ""}>
                                ${escapeHtml(layout.name)}
                              </option>
                            `,
                          )
                          .join("")}
                      </select>
                    </label>
                  </div>
                `,
              )
              .join("")}
          </div>
        </article>
      `;
    })
    .join("");
}

export function renderOutputPlanner(dom, patterns) {
  dom.outputPlanner.innerHTML = patterns
    .map(
      (pattern) => `
        <article class="pattern-card" data-pattern-card="${escapeHtml(pattern.id)}">
          <div class="pattern-card-top">
            <span class="pattern-name">${escapeHtml(pattern.name)}</span>
            <span class="pattern-grid" aria-hidden="true">
              ${[0, 1, 2, 3]
                .map(
                  (slot) => `
                    <span class="pattern-cell ${pattern.slots.includes(slot) ? "is-filled" : ""}"></span>
                  `,
                )
                .join("")}
            </span>
          </div>
          <div class="pattern-card-footer">
            <span class="pattern-count-pill">
              Count
              <strong data-pattern-count="${escapeHtml(pattern.id)}">0</strong>
            </span>
            <div class="pattern-stepper" role="group" aria-label="${escapeHtml(pattern.name)} count controls">
              <button
                class="pattern-adjust"
                type="button"
                data-pattern-decrement="${escapeHtml(pattern.id)}"
                aria-label="Remove one ${escapeHtml(pattern.name)} output sheet"
                title="Remove one"
              >
                -
              </button>
              <button
                class="pattern-adjust pattern-adjust-primary"
                type="button"
                data-pattern-increment="${escapeHtml(pattern.id)}"
                aria-label="Add one ${escapeHtml(pattern.name)} output sheet"
                title="Add one"
              >
                +
              </button>
            </div>
          </div>
        </article>
      `,
    )
    .join("");
}

/**
 * Render extracted label thumbnails in their current order.
 *
 * @param {object} dom
 * @param {Array<object>} labels
 * @returns {void}
 */
export function renderLabels(dom, labels) {
  const selectedCount = getSelectedLabelCount(labels);
  stepFlags.labels = labels.length > 0;
  dom.extractSummary.textContent = getLabelSelectionSummary(labels, selectedCount);
  setLabelSelectionControls(dom, labels, selectedCount);
  refreshSteps(dom);

  dom.labelGrid.innerHTML = labels
    .map(
      (label, index) => `
        <article class="preview-card is-draggable ${label.selected === false ? "is-excluded" : ""}" draggable="true" data-label-id="${escapeHtml(label.id)}">
          <button
            class="thumb-button"
            type="button"
            data-preview-type="labels"
            data-preview-index="${index}"
          >
            <img class="thumb" src="${label.previewDataUrl}" alt="Label ${index + 1}" />
          </button>
          <div class="label-card-foot">
            <label class="label-select-control">
              <input
                type="checkbox"
                data-label-selected-id="${escapeHtml(label.id)}"
                ${label.selected === false ? "" : "checked"}
              />
              <span>Label ${index + 1}</span>
            </label>
            <span class="label-source">${escapeHtml(label.sourceFileName)} - page ${label.sourcePage}</span>
          </div>
        </article>
      `,
    )
    .join("");
}

/**
 * Render merged output thumbnails and return modal-quality preview data.
 *
 * @param {object} dom
 * @param {Uint8Array | null} mergedBuffer
 * @returns {Promise<Array<object>>}
 */
export async function renderMergedPreview(dom, mergedBuffer) {
  if (!mergedBuffer) {
    stepFlags.output = false;
    dom.result.hidden = true;
    dom.mergedSummary.textContent = "";
    dom.mergedPreview.innerHTML = "";
    refreshSteps(dom);
    return [];
  }

  const pages = await renderPdfPreviewPages(mergedBuffer, {
    thumbnailScale: 0.22,
    previewScale: 1.2,
  });
  stepFlags.output = true;
  dom.result.hidden = false;
  dom.mergedSummary.textContent = `${pages.length} output page${pages.length === 1 ? "" : "s"}`;
  dom.mergedPreview.innerHTML = pages
    .map(
      (page) => `
        <article class="preview-card">
          <button
            class="page-thumb-button"
            type="button"
            data-preview-type="merged"
            data-preview-index="${page.pageNumber - 1}"
          >
            <img class="merged-page" src="${page.dataUrl}" alt="Merged PDF page ${page.pageNumber}" />
          </button>
          <span class="label-source">Output page ${page.pageNumber}</span>
        </article>
      `,
    )
    .join("");

  refreshSteps(dom);
  return pages;
}

export function setStatus(dom, message) {
  dom.status.textContent = message;
}

export function setProgress(dom, { phase, value, total, label }) {
  const safeTotal = Math.max(total, 0);
  const safeValue = Math.min(Math.max(value, 0), safeTotal || 0);
  const percent = safeTotal > 0 ? (safeValue / safeTotal) * 100 : 0;

  dom.progressBar.style.width = `${percent}%`;
  dom.progressPhase.textContent = phase ?? "Idle";
  dom.progressText.textContent = label ?? (safeTotal > 0 ? `${safeValue}/${safeTotal}` : "Idle");
}

export function setActionState(dom, { canExtract, canMerge, canExport }) {
  dom.extractButton.disabled = !canExtract;
  dom.mergeButton.disabled = !canMerge;
  dom.clearButton.disabled = !(canExtract || canMerge || canExport);
  dom.downloadButton.disabled = !canExport;
  dom.printButton.disabled = !canExport;
}

/**
 * Update all/none controls for extracted label selection.
 *
 * @param {object} dom
 * @param {Array<object>} labels
 * @param {number} [selectedCount]
 * @returns {void}
 */
export function setLabelSelectionControls(dom, labels, selectedCount = getSelectedLabelCount(labels)) {
  const hasLabels = labels.length > 0;

  dom.checkAllLabelsButton.disabled = !hasLabels || selectedCount === labels.length;
  dom.uncheckAllLabelsButton.disabled = !hasLabels || selectedCount === 0;
}

export function getOutputPlanCount(dom, patternId) {
  const node = dom.outputPlanner.querySelector(`[data-pattern-count="${patternId}"]`);
  return Number.parseInt(node?.textContent ?? "0", 10) || 0;
}

export function setOutputPlanCount(dom, patternId, count) {
  const node = dom.outputPlanner.querySelector(`[data-pattern-count="${patternId}"]`);
  if (!node) {
    return;
  }

  node.textContent = String(Math.max(0, count));
}

export function resetOutputPlanCounts(dom) {
  dom.outputPlanner.querySelectorAll("[data-pattern-count]").forEach((node) => {
    node.textContent = "0";
  });
}

export function setOutputPlanSummary(dom, slotCount) {
  if (!dom.outputPlanSummary) {
    return;
  }

  dom.outputPlanSummary.innerHTML = `Planned capacity: <strong class="planner-summary-value">${slotCount}</strong> label slot${slotCount === 1 ? "" : "s"}`;
}

/**
 * Open or update the preview modal.
 *
 * @param {object} dom
 * @param {object} preview
 * @param {string} preview.src
 * @param {string} preview.title
 * @param {string} [preview.caption]
 * @param {number} [preview.index]
 * @param {number} [preview.total]
 * @returns {void}
 */
export function openPreviewModal(dom, { src, title, caption, index = 0, total = 1 }) {
  const safeTotal = Math.max(total, 1);
  const safeIndex = Math.min(Math.max(index, 0), safeTotal - 1);

  dom.modalImage.src = src;
  dom.modalImage.alt = title;
  dom.modalTitle.textContent = title;
  dom.modalCaption.textContent = caption ?? "";
  dom.modalPosition.textContent = `${safeIndex + 1} / ${safeTotal}`;
  setModalNavigationState(dom, {
    canMovePrevious: safeIndex > 0,
    canMoveNext: safeIndex < safeTotal - 1,
  });
  dom.previewModal.hidden = false;
  document.body.style.overflow = "hidden";
}

/**
 * Close the preview modal and reset modal controls.
 *
 * @param {object} dom
 * @returns {void}
 */
export function closePreviewModal(dom) {
  dom.previewModal.hidden = true;
  dom.modalImage.src = "";
  dom.modalPosition.textContent = "";
  setModalNavigationState(dom, {
    canMovePrevious: false,
    canMoveNext: false,
  });
  document.body.style.overflow = "";
}

export function clearDragState(dom) {
  dom.labelGrid.querySelectorAll(".preview-card").forEach((card) => {
    card.classList.remove("is-dragging", "is-drop-target");
  });
}

export function setProgressVisibility(dom, visible) {
  dom.progressStack.classList.toggle("is-hidden", !visible);
}

/** Workflow progress used to decide which step is open, done or locked. */
const stepFlags = { files: false, labels: false, output: false };

/**
 * Update step cards so the user can see where they are in the workflow.
 *
 * @param {object} dom
 * @returns {void}
 */
function refreshSteps(dom) {
  const { labels, output } = stepFlags;
  const steps = [
    { node: dom.sourcePanel, state: labels ? "done" : "ready", current: !labels },
    { node: dom.labelsPanel, state: !labels ? "locked" : output ? "done" : "ready", current: false },
    { node: dom.exportPanel, state: !labels ? "locked" : output ? "done" : "ready", current: labels && !output },
  ];

  steps.forEach(({ node, state, current }) => {
    node.dataset.state = state;
    node.classList.toggle("is-current", current);
  });
}

/**
 * Return the page-level assignments used by the source controls.
 *
 * @param {object} file
 * @param {Array<object>} layouts
 * @returns {string[]}
 */
function getPageDocumentTypes(file, layouts) {
  if (file.pageDocumentTypes?.length === file.thumbnails.length) {
    return file.pageDocumentTypes;
  }

  const fallbackType = file.documentType ?? layouts[0].id;
  return file.thumbnails.map(() => fallbackType);
}

/**
 * Return the shared document type, or null for mixed page assignments.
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

function getLabelSelectionSummary(labels, selectedCount) {
  if (!labels.length) {
    return "";
  }

  if (selectedCount === labels.length) {
    return `${labels.length} label${labels.length === 1 ? "" : "s"} selected`;
  }

  return `${selectedCount}/${labels.length} labels selected`;
}

function getSelectedLabelCount(labels) {
  return labels.filter((label) => label.selected !== false).length;
}

function setModalNavigationState(dom, { canMovePrevious, canMoveNext }) {
  dom.previousModalButton.disabled = !canMovePrevious;
  dom.previousModalButton.setAttribute("aria-disabled", String(!canMovePrevious));
  dom.nextModalButton.disabled = !canMoveNext;
  dom.nextModalButton.setAttribute("aria-disabled", String(!canMoveNext));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
