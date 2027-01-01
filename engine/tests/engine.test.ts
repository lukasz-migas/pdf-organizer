import { describe, expect, test } from "bun:test";
import { createCanvas } from "@napi-rs/canvas";
import { degrees, PDFDocument, type PDFPage } from "@cantoo/pdf-lib";
import { checkSource, composeLabels, composeTestPage, detectLayout, findLabels, imageToPdf, type Label, type LayoutId, type PageText } from "../index.ts";
import { findInkBounds } from "../ink.ts";
import { planSheets } from "../sheets.ts";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { A4, barcode, BLACK, makePdf, RED, renderPdf, type RenderedPage } from "./support.ts";

const MM = 72 / 25.4;

/** Draw a framed label with a red mark in its top left corner. */
function label(x: number, y: number, width = 243, height = 346) {
  return (page: PDFPage) => {
    page.drawRectangle({ x: x + 1, y: y + 1, width: width - 2, height: height - 2, borderColor: BLACK, borderWidth: 2 });
    page.drawRectangle({ x: x + 10, y: y + height - 40, width: 30, height: 30, color: RED });
  };
}

const quadrantOrigins: Array<[number, number]> = [[38, 451], [335, 451], [38, 30], [335, 30]];
const fourLabels = (page: PDFPage) => quadrantOrigins.forEach(([x, y]) => label(x, y)(page));

const instructions = label(50, 500, 495, 300);

/** Lines of text over the whole width, from the top to the bottom of the page. */
function invoice(page: PDFPage) {
  for (let y = 60; y < 800; y += 20) {
    page.drawText("Item 12345 in blue, size M, one piece, sent by post to the buyer of this order", { x: 50, y, size: 13 });
  }
}

const twoLabels = (page: PDFPage) => [20, 441].forEach((y) => {
  label(20, y, 555, 380)(page);
  barcode(page, 200, y + 60, "vertical");
});

/** A dispatch note with the label at the bottom, on the paper that Royal Mail's integrated pages are for. */
function integratedPage(page: PDFPage) {
  for (let y = 400; y < 800; y += 20) {
    page.drawText("1 x Blue jumper, size M, for the buyer of this order. Thank you for shopping with us", { x: 40, y, size: 13 });
  }
  label(28, 28, 538, 283)(page);
  barcode(page, 200, 60, "vertical");
}

async function labelsFrom(bytes: Uint8Array, layout: LayoutId, pageIndex = 0) {
  const pages = await renderPdf(bytes);
  return findLabels(bytes, pageIndex, pages[pageIndex]!.ink, layout);
}

function inkOn(page: RenderedPage, x = 0, y = 0, width = page.width, height = page.height) {
  return findInkBounds(page.ink, { x, y, width, height });
}

describe("detectLayout", () => {
  const cases: Array<[string, string, [number, number], (page: PDFPage) => void, LayoutId]> = [
    ["four labels", "x.pdf", A4, fourLabels, "a4-quadrants"],
    ["two labels", "x.pdf", A4, (page) => quadrantOrigins.slice(0, 2).forEach(([x, y]) => label(x, y)(page)), "a4-quadrants"],
    ["10x15 cm page", "08a63b3e-3364-4a2c.pdf", [283, 425], label(0, 0, 283, 425), "whole-page"],
    ["label across the A4 centre lines", "08a63b3e-3364-4a2c.pdf", A4, label(20, 396, 284, 426), "whole-page"],
    ["A4 form", "orders-2026-08-16-06-58-24-label.pdf", A4, label(14, 14, 568, 814), "full-page"],
    ["sideways label with instructions", "08a63b3e-3364-4a2c.pdf", A4, (page) => {
      label(100, 20, 400, 280)(page);
      label(50, 500, 495, 300)(page);
    }, "bottom-40-rotated"],
    ["sideways label in a renamed PDF", "my label.pdf", A4, (page) => {
      label(100, 20, 400, 280)(page);
      barcode(page, 300, 60, "horizontal");
      instructions(page);
    }, "bottom-40-rotated"],
    ["sideways label at the left edge, high above the bottom", "my label.pdf", A4, (page) => {
      label(5, 60, 420, 298)(page);
      barcode(page, 200, 80, "horizontal");
      instructions(page);
    }, "bottom-40-rotated"],
    ["sideways label of Vinted with a line beside it", "vinted-label.pdf", A4, (page) => {
      label(100, 20, 400, 280)(page);
      barcode(page, 300, 60, "horizontal");
      page.drawLine({ start: { x: 0, y: 310 }, end: { x: 595, y: 310 }, thickness: 1, color: BLACK });
      instructions(page);
    }, "bottom-40-rotated"],
    ["two labels, one above the other", "x.pdf", A4, twoLabels, "a4-halves"],
    ["label under a dispatch note", "08a63b3e-3364-4a2c.pdf", A4, integratedPage, "integrated"],
    ["4x8 inch label with its barcode below the address", "x.pdf", [288, 576], (page) => {
      label(14, 220, 260, 340)(page);
      barcode(page, 60, 40, "vertical");
    }, "full-page"],
    ["4x8 inch label with two barcodes", "x.pdf", [288, 576], (page) => [14, 300].forEach((y) => {
      label(14, y, 260, 262)(page);
      barcode(page, 60, y + 40, "vertical");
    }), "full-page"],
    ["landscape form with a barcode at the bottom", "x.pdf", [842, 595], (page) => {
      label(30, 320, 782, 250)(page);
      barcode(page, 300, 60, "vertical");
    }, "full-page"],
    ["invoice with a payment barcode", "x.pdf", A4, (page) => {
      label(40, 330, 515, 480)(page);
      barcode(page, 200, 60, "vertical");
    }, "full-page"],
    ["sideways label under instructions with a barcode", "x.pdf", A4, (page) => {
      label(100, 20, 400, 280)(page);
      barcode(page, 300, 60, "horizontal");
      instructions(page);
      barcode(page, 200, 600, "vertical");
    }, "bottom-40-rotated"],
    ["label under a short dispatch note with a barcode", "x.pdf", A4, (page) => {
      label(40, 600, 515, 200)(page);
      barcode(page, 200, 650, "vertical");
      label(28, 28, 538, 283)(page);
      barcode(page, 200, 60, "vertical");
    }, "integrated"],
    ["sideways label with barcodes in both directions", "x.pdf", A4, (page) => {
      label(100, 20, 400, 280)(page);
      barcode(page, 400, 60, "horizontal");
      barcode(page, 130, 60, "vertical");
      instructions(page);
    }, "bottom-40-rotated"],
    ["one large label with a small gap in the middle", "x.pdf", A4, (page) => [30, 426].forEach((y) => {
      label(30, y, 535, 386)(page);
      barcode(page, 200, y + 40, "vertical");
    }), "full-page"],
    ["two documents without barcodes", "x.pdf", A4, (page) => [30, 440].forEach((y) => label(30, y, 535, 370)(page)), "full-page"],
    ["invoice with a random name", "08a63b3e-3364-4a2c.pdf", A4, invoice, "full-page"],
    ["invoice with an upright barcode", "x.pdf", A4, (page) => {
      invoice(page);
      barcode(page, 200, 60, "vertical");
    }, "full-page"],
    ["sideways form over the whole page", "x.pdf", A4, (page) => {
      label(14, 14, 568, 814)(page);
      barcode(page, 300, 60, "horizontal");
    }, "full-page"],
    ...[8, 10, 12].map((pitch): [string, string, [number, number], (page: PDFPage) => void, LayoutId] => [
      `small table with lines every ${pitch} points`, "x.pdf", A4, (page) => {
        instructions(page);
        for (let y = 30; y < 300; y += pitch) {
          page.drawLine({ start: { x: 100, y }, end: { x: 500, y }, thickness: 1, color: BLACK });
        }
      }, "full-page",
    ]),
    ["eBay return", "ebay.co.uk_rtn_Return_ReturnsDetail_returnId=1.pdf", A4, fourLabels, "ebay-return"],
  ];
  test.each(cases)("%s", async (_name, fileName, size, draw, expected) => {
    const [page] = await renderPdf(await makePdf(size, draw));
    expect(detectLayout(page!.ink, fileName)).toBe(expected);
  });
});

test("detectLayout reads the direction of the text", async () => {
  const [page] = await renderPdf(await makePdf(A4, (page) => {
    label(100, 20, 400, 280)(page);
    instructions(page);
  }));
  const line = { text: "Parcel shop, 1 Example Street", x: 300, y: 700 };
  const detect = (name: string, ...lines: PageText[]) => detectLayout(page!.ink, name, lines);
  expect(detect("x.pdf")).toBe("full-page");
  expect(detect("x.pdf", { ...line, sideways: true })).toBe("bottom-40-rotated");
  expect(detect("x.pdf", { ...line, sideways: true }, { ...line, text: line.text.repeat(2), sideways: false })).toBe("full-page");
  // Sideways text above the label says nothing about it.
  expect(detect("x.pdf", { ...line, y: 200, sideways: true })).toBe("full-page");
  // The name is a hint for a label without text, but not for upright text such as the totals of an invoice.
  expect(detect("vinted.pdf")).toBe("bottom-40-rotated");
  expect(detect("vinted.pdf", { ...line, sideways: false })).toBe("full-page");
});

describe("findLabels", () => {
  test("skips blank quadrants and stray marks", async () => {
    const bytes = await makePdf(A4, (page) => {
      label(335, 451)(page);
      page.drawRectangle({ x: 40, y: 20, width: 200, height: 4, color: BLACK });
    });
    const labels = await labelsFrom(bytes, "a4-quadrants");
    expect(labels).toHaveLength(1);
    expect(labels[0]!.crop.x).toBeCloseTo(333, 0);
  });

  test("keeps a label whole when it crosses the A4 centre lines", async () => {
    const [found] = await labelsFrom(await makePdf(A4, label(20, 396, 284, 426)), "whole-page");
    expect(found!.crop.width).toBeGreaterThanOrEqual(284);
    expect(found!.crop.height).toBeGreaterThanOrEqual(426);
  });
});

test("findLabels keeps a sideways label whole wherever it sits at the bottom", async () => {
  for (const [x, y, width, height] of [[5, 20, 420, 298], [150, 60, 440, 298], [170, 10, 420, 240]] as const) {
    const bytes = await makePdf(A4, (page) => {
      label(x, y, width, height)(page);
      instructions(page);
    });
    const [found] = await labelsFrom(bytes, "bottom-40-rotated");
    // With a little space, so a thin border is not cut in half.
    expect(found!.crop.width).toBeGreaterThanOrEqual(width + 2);
    expect(found!.crop.height).toBeGreaterThanOrEqual(height + 2);
  }
});

test("findLabels gives two labels of a 1x2 page", async () => {
  const labels = await labelsFrom(await makePdf(A4, twoLabels), "a4-halves");
  expect(labels.map(({ crop }) => [Math.round(crop.width / 5), Math.round(crop.height / 5)])).toEqual([[112, 77], [112, 77]]);
});

test("findLabels separates a label from its dispatch note", async () => {
  const bytes = await makePdf(A4, integratedPage);
  const [found, note, ...rest] = await labelsFrom(bytes, "integrated");
  expect(rest).toHaveLength(0);
  expect(found).toMatchObject({ fullPage: false, optional: false });
  expect(found!.crop.height).toBeLessThan(290);
  expect(note).toMatchObject({ fullPage: true, optional: true });
  const [sheet, page] = await renderPdf(await composeLabels([note!, found!]));
  // The note is not turned or shrunk, and nothing of the label is on it.
  expect([sheet, page].every((it) => it!.height > it!.width)).toBe(true);
  const original = inkOn((await renderPdf(bytes))[0]!, 0, 0, 595, 450)!;
  expect(Math.abs(inkOn(page!)!.height - original.height)).toBeLessThan(2);
  expect(Math.abs(inkOn(page!)!.width - original.width)).toBeLessThan(2);
});

describe("composeLabels", () => {
  test("prints labels at their original size, centred on true A4", async () => {
    const output = await composeLabels(await labelsFrom(await makePdf(A4, fourLabels), "a4-quadrants"));
    const [page, ...rest] = await renderPdf(output);
    expect(rest).toHaveLength(0);
    expect(page!.width).toBeCloseTo(210 * MM, 1);
    expect(page!.height).toBeCloseTo(297 * MM, 1);
    for (const column of [0, 1]) {
      for (const row of [0, 1]) {
        const cell = { width: page!.width / 2, height: page!.height / 2 };
        const ink = inkOn(page!, column * cell.width, row * cell.height, cell.width, cell.height)!;
        expect(Math.abs(ink.width - 243)).toBeLessThan(1.5);
        expect(Math.abs(ink.height - 346)).toBeLessThan(1.5);
        expect(Math.abs(ink.x + ink.width / 2 - (column + 0.5) * cell.width)).toBeLessThan(1);
        expect(Math.abs(ink.y + ink.height / 2 - (row + 0.5) * cell.height)).toBeLessThan(1);
      }
    }
  });

  test("shrinks large labels to keep a printable margin", async () => {
    const labels = await labelsFrom(await makePdf([283, 425], label(0, 0, 283, 425)), "whole-page");
    const [sheet] = await renderPdf(await composeLabels(labels));
    const ink = inkOn(sheet!)!;
    expect(ink.y).toBeGreaterThan(5 * MM - 1);
    expect(ink.height).toBeLessThan(138.5 * MM + 1);
  });

  test("keeps the chosen margin free", async () => {
    const labels = await labelsFrom(await makePdf([283, 425], label(0, 0, 283, 425)), "whole-page");
    for (const [format, cell] of [["a4-2x2", 105], ["4x6", 101.6]] as const) {
      const [sheet] = await renderPdf(await composeLabels(labels, { format, marginMm: 12 }));
      const ink = inkOn(sheet!)!;
      expect(Math.abs(ink.width - (cell - 24) * MM)).toBeLessThan(2);
    }
    for (const marginMm of [-1, 21, Number.NaN]) {
      await expect(composeLabels(labels, { marginMm })).rejects.toThrow("margin");
    }
  });

  test("makes one 4x6 inch page per label", async () => {
    const labels = await labelsFrom(await makePdf(A4, fourLabels), "a4-quadrants");
    const pages = await renderPdf(await composeLabels(labels, { format: "4x6" }));
    expect(pages.map(({ width, height }) => [Math.round(width), Math.round(height)])).toEqual(Array(4).fill([288, 432]));
  });

  test("ignores planned sheets when a page has one label", async () => {
    // The website still sends the plan for A4 after a change to 4x6.
    const [found] = await labelsFrom(await makePdf([200, 300], label(0, 0, 200, 300)), "whole-page");
    for (const plannedSheets of [[[0, 1, 2, 3]], [[0, 1], [1]], [[3]]]) {
      const pages = await renderPdf(await composeLabels(Array(5).fill(found!), { format: "4x6", plannedSheets }));
      expect(pages.map((page) => Math.round(inkOn(page)!.width / 50))).toEqual([4, 4, 4, 4, 4]);
    }
  });

  test("prints on any paper, and on the free spots of any sheet", async () => {
    const [found] = await labelsFrom(await makePdf([200, 300], label(0, 0, 200, 300)), "whole-page");
    const labels = [found!, found!, found!];
    const two = { widthMm: 210, heightMm: 297, columns: 1, rows: 2 };
    const half = 148.5 * MM;
    const sheets = await renderPdf(await composeLabels(labels, { format: two, plannedSheets: [[1]], dividers: true }));
    // The top and the bottom half, without the cutting line between them.
    const halves = sheets.map((page) => [inkOn(page, 10, 0, 575, half - 3), inkOn(page, 10, half + 3, 575, half - 3)]);
    expect(halves.map((it) => it.map((ink) => ink !== null))).toEqual([[true, true], [false, true]]);
    expect(inkOn(sheets[1]!, 0, half - 3, 10, 6)).not.toBeNull();
    // No line from top to bottom, because there is only one column.
    expect(inkOn(sheets[1]!, 0, 0, 596, half - 3)).toBeNull();

    const started = await renderPdf(await composeLabels([found!], { format: two, plannedSheets: [[1]] }));
    expect(inkOn(started[0]!)!.y).toBeGreaterThan(half);

    for (const [widthMm, heightMm] of [[105, 148], [62, 100], [100, 50]] as const) {
      const pages = await renderPdf(await composeLabels(labels, { format: { widthMm, heightMm, columns: 1, rows: 1 } }));
      expect(pages).toHaveLength(3);
      const ink = inkOn(pages[0]!)!;
      const { width, height } = pages[0]!;
      expect(Math.abs(width - widthMm * MM) + Math.abs(height - heightMm * MM)).toBeLessThan(2);
      expect(Math.min(ink.x, ink.y, width - ink.x - ink.width, height - ink.y - ink.height)).toBeGreaterThan(2 * MM - 1);
      expect(Math.abs(ink.x + ink.width / 2 - width / 2)).toBeLessThan(1.5);
    }
    const tiny = { widthMm: 30, heightMm: 30, columns: 1, rows: 1 };
    await expect(composeLabels(labels, { format: tiny, marginMm: 15 })).rejects.toThrow("no space");
    await expect(composeLabels(labels, { format: { ...tiny, columns: 0 } })).rejects.toThrow("at least one label");
  });

  test("fills the space with a picture, large or small", async () => {
    for (const [type, width, height] of [["image/png", 100, 150], ["image/jpeg", 1500, 1000]] as const) {
      const canvas = createCanvas(width, height);
      const context = canvas.getContext("2d");
      context.fillRect(0, 0, width, height);
      const image = canvas.toBuffer(type as "image/png");
      const labels = await labelsFrom(await imageToPdf(image), "whole-page");
      const pictures = labels.map((it) => ({ ...it, image: true }));
      const [page] = await renderPdf(await composeLabels(pictures, { format: "4x6", marginMm: 0 }));
      const ink = inkOn(page!)!;
      expect(Math.abs(ink.width - 288)).toBeLessThan(2);
      expect(Math.abs(ink.height - 432)).toBeLessThan(2);
      // On a page of its own it stays clear of the edge, where printers cannot print.
      const [form] = await renderPdf(await composeLabels(pictures.map((it) => ({ ...it, fullPage: true }))));
      const whole = inkOn(form!)!;
      expect(Math.abs(Math.max(whole.width, whole.height) - 287 * MM)).toBeLessThan(2);
    }
  });

  test("prints a note below the label and never on it", async () => {
    const canvas = createCanvas(600, 60);
    canvas.getContext("2d").fillRect(0, 0, 600, 60);
    const note = canvas.toBuffer("image/png");
    for (const [width, height] of [[288, 432], [432, 288], [200, 150]] as const) {
      const [found] = await labelsFrom(await makePdf([width, height], label(0, 0, width, height)), "whole-page");
      for (const [format, marginMm] of [["a4-2x2", 5], ["4x6", 2], ["4x6", 0]] as const) {
        const print = async (it: Label) => (await renderPdf(await composeLabels([it], { format, marginMm })))[0]!;
        const plain = await print(found!);
        const noted = await print({ ...found!, note });
        const margin = marginMm * MM;
        const ink = inkOn(noted)!;
        const cell = format === "4x6" ? { width: 288, height: 432 } : { width: 105 * MM, height: 148.5 * MM };
        // The label ends above an empty line, and the note is 12 points high below it.
        const line = Array.from({ length: Math.floor(ink.height) }, (_, y) => ink.y + y).find((y) => !inkOn(noted, 0, y, cell.width, .5))!;
        const shown = inkOn(noted, 0, 0, cell.width, line)!;
        const below = inkOn(noted, 0, line, cell.width, cell.height - line)!;
        expect(Math.abs(below.height - 12)).toBeLessThan(1);
        expect(below.y + below.height).toBeLessThanOrEqual(cell.height - margin + 1);
        expect(shown.y).toBeGreaterThanOrEqual(margin - 1);
        const original = inkOn(plain)!;
        expect(shown.width / shown.height).toBeCloseTo(original.width / original.height, 1);
        if (width === 200) {
          expect(Math.abs(shown.width - original.width)).toBeLessThan(1);
        }
      }
    }
  });

  test("keeps every label upright on rotated and cropped pages", async () => {
    for (const rotation of [0, 90, 180, 270]) {
      const pdf = await PDFDocument.create();
      const page = pdf.addPage([700, 900]);
      page.setCropBox(50, 25, 595, 842);
      page.setRotation(degrees(rotation));
      label(88, 476)(page);
      const bytes = await pdf.save();
      const [source] = await renderPdf(bytes);
      const [output] = await renderPdf(await composeLabels(await labelsFrom(bytes, "whole-page"), { format: "4x6" }));
      // The mark must be in the same corner as on the displayed source page,
      // or a quarter turn further when a sideways label was turned to fit.
      const corner = (rendered: RenderedPage) => {
        const ink = inkOn(rendered)!;
        const inset = 25;
        const corners = [
          [ink.x + inset, ink.y + inset],
          [ink.x + ink.width - inset, ink.y + inset],
          [ink.x + ink.width - inset, ink.y + ink.height - inset],
          [ink.x + inset, ink.y + ink.height - inset],
        ] as const;
        return corners.findIndex(([x, y]) => rendered.colorAt(x, y)[0]! > 200 && rendered.colorAt(x, y)[1]! < 60);
      };
      const turned = rotation % 180 === 0 ? 0 : 3;
      expect(corner(source!)).toBeGreaterThanOrEqual(0);
      expect(corner(output!)).toBe((corner(source!) + turned) % 4);
      expect(inkOn(output!)!.height).toBeGreaterThan(340);
    }
  });

  test.each([
    ["bottom-40-rotated", 100, 30],
    ["ebay-return", 98, 510],
  ] as const)("turns a sideways %s label upright", async (layout, x, y) => {
    const bytes = await makePdf(A4, (page) => {
      page.drawRectangle({ x: x + 1, y: y + 1, width: 398, height: 278, borderColor: BLACK, borderWidth: 2 });
      page.drawRectangle({ x: x + 360, y: y + 240, width: 30, height: 30, color: RED });
    });
    const [output] = await renderPdf(await composeLabels(await labelsFrom(bytes, layout), { format: "4x6" }));
    const ink = inkOn(output!)!;
    expect(ink.height).toBeGreaterThan(ink.width);
    expect(output!.colorAt(ink.x + 25, ink.y + 25)).toEqual([255, 0, 0]);
  });

  test("never turns vector content into images", async () => {
    const bytes = await makePdf(A4, label(100, 30, 400, 280));
    const output = await PDFDocument.load(await composeLabels(await labelsFrom(bytes, "bottom-40-rotated")));
    const images = output.context
      .enumerateIndirectObjects()
      .filter(([, object]) => object.toString().includes("/Subtype /Image"));
    expect(images).toHaveLength(0);
  });

  test("fills partly used sheets and prints full pages last", async () => {
    const bytes = await makePdf(A4, label(14, 14, 568, 814), fourLabels);
    const labels = [
      ...(await labelsFrom(bytes, "full-page", 0)),
      ...(await labelsFrom(bytes, "a4-quadrants", 1)).slice(0, 1),
    ];
    const [sheet, form, ...rest] = await renderPdf(await composeLabels(labels, { plannedSheets: [[3]] }));
    expect(rest).toHaveLength(0);
    expect(inkOn(sheet!)!.x).toBeGreaterThan(297);
    expect(inkOn(sheet!)!.y).toBeGreaterThan(421);
    expect(inkOn(form!)!.width).toBeGreaterThan(560);
  });

  test("moves labels for a printer that prints a little off, but not full pages", async () => {
    const bytes = await makePdf(A4, label(100, 100, 300, 500), fourLabels);
    const labels = [...(await labelsFrom(bytes, "full-page", 0)), ...(await labelsFrom(bytes, "a4-quadrants", 1)).slice(0, 1)];
    for (const format of ["a4-2x2", "4x6"] as const) {
      const print = async (offsetMm?: { right: number; down: number }) =>
        (await renderPdf(await composeLabels(labels, { format, offsetMm }))).map((page) => inkOn(page)!);
      const [before, form] = await print();
      const [after, sameForm] = await print({ right: 2, down: -1.5 });
      expect(Math.abs(after!.x - before!.x - 2 * MM)).toBeLessThan(0.6);
      expect(Math.abs(after!.y - before!.y + 1.5 * MM)).toBeLessThan(0.6);
      expect(Math.abs(after!.width - before!.width)).toBeLessThan(0.6);
      expect(sameForm).toEqual(form!);
    }
    const lines = async (offsetMm?: { right: number; down: number }) => {
      const [page] = await renderPdf(await composeLabels(labels.slice(1), { dividers: true, offsetMm }));
      return [inkOn(page!, 250, 0, 100, 10)!.x, inkOn(page!, 585, 370, 10, 100)!.y];
    };
    const [x, y] = await lines();
    const [movedX, movedY] = await lines({ right: 2, down: -1.5 });
    expect(Math.abs(movedX! - x! - 2 * MM)).toBeLessThan(0.6);
    expect(Math.abs(movedY! - y! + 1.5 * MM)).toBeLessThan(0.6);
    for (const right of [-10.5, 11, Number.NaN]) {
      await expect(composeLabels(labels, { offsetMm: { right, down: 0 } })).rejects.toThrow("offset");
    }
  });

  test("keeps the order of labels from different files", async () => {
    const [first, second] = await Promise.all([makePdf([200, 300], label(0, 0, 200, 300)), makePdf([150, 250], label(0, 0, 150, 250))]);
    const [a] = await labelsFrom(first!, "whole-page");
    const [b] = await labelsFrom(second!, "whole-page");
    const pages = await renderPdf(await composeLabels([a!, b!, a!], { format: "4x6" }));
    expect(pages.map((page) => Math.round(inkOn(page)!.width / 50))).toEqual([4, 3, 4]);
  });
});

describe("composeTestPage", () => {
  test("moves the edges of the labels but not the scales", async () => {
    for (const [format, width, height] of [["a4-2x2", 210 * MM, 297 * MM], ["4x6", 288, 432]] as const) {
      const [page, ...rest] = await renderPdf(await composeTestPage({ format, marginMm: 6, offsetMm: { right: 4, down: 3 } }));
      expect(rest).toHaveLength(0);
      expect(Math.abs(page!.width - width)).toBeLessThan(1);
      const middle = ({ x, width }: { x: number; width: number }) => x + width / 2;
      // The dashed lines, where they meet the top and the left side of the page.
      const down = inkOn(page!, 20, 0, width - 40, 2)!;
      expect(Math.abs(middle(down) - width / 2 - 4 * MM)).toBeLessThan(0.6);
      const across = inkOn(page!, 0, 20, 5, height - 40)!;
      expect(Math.abs(across.y + across.height / 2 - height / 2 - 3 * MM)).toBeLessThan(0.6);
      // The left side of the frame, and its top.
      expect(Math.abs(inkOn(page!, 5 * MM, 15 * MM, 10 * MM, 3)!.x - 10 * MM)).toBeLessThan(1);
      expect(Math.abs(inkOn(page!, 15 * MM, 1 * MM, 3, 12 * MM)!.y - 9 * MM)).toBeLessThan(1);
      // The long marks of the scale below the middle, from 10 left to 10 right. Their edges blur into the next pixels.
      const scale = inkOn(page!, width / 2 - 12 * MM, height / 2 + 25.5 * MM, 24 * MM, 0.5 * MM)!;
      expect(Math.abs(middle(scale) - width / 2)).toBeLessThan(0.6);
      expect(Math.abs(scale.width - 20 * MM)).toBeLessThan(1.6);
    }
  });

  test("keeps the frame complete behind the text", async () => {
    for (const marginMm of [2, 5, 12]) {
      const [page] = await renderPdf(await composeTestPage({ format: "4x6", marginMm, offsetMm: { right: -2, down: 0 } }));
      const right = 288 - (marginMm + 2) * MM;
      for (let y = marginMm * MM + 2; y < 432 - marginMm * MM - 2; y += 1) {
        expect(inkOn(page!, right - 1.5, y, 3, 1)).not.toBeNull();
      }
    }
  });

  test("fits on small labels", async () => {
    for (const [widthMm, heightMm] of [[50, 50], [62, 100], [150, 60]] as const) {
      const format = { widthMm, heightMm, columns: 1, rows: 1 };
      const pdf = await getDocument({ data: await composeTestPage({ format, marginMm: 2 }), verbosity: 0 }).promise;
      const page = await pdf.getPage(1);
      const { items } = await page.getTextContent();
      const words = items.flatMap((it) => ("str" in it && it.str.trim() ? [it] : []));
      expect(words.map((it) => it.str).filter((it) => !/^\d+$/.test(it)).sort()).toEqual(["down", "left", "right", "up"]);
      const boxes = words.map((it) => ({ x: it.transform[4], y: it.transform[5], width: it.width, height: 6 }));
      for (const [index, box] of boxes.entries()) {
        expect(Math.min(box.x, box.y, widthMm * MM - box.x - box.width, heightMm * MM - box.y - box.height)).toBeGreaterThan(2 * MM);
        for (const other of boxes.slice(index + 1)) {
          const apart = box.x + box.width < other.x || other.x + other.width < box.x || box.y + box.height < other.y || other.y + other.height < box.y;
          expect(apart).toBe(true);
        }
      }
    }
  });

  test("says which way to move", async () => {
    const pdf = await getDocument({ data: await composeTestPage(), verbosity: 0 }).promise;
    const { items } = await (await pdf.getPage(1)).getTextContent();
    const at = (word: string) => items.flatMap((it) => ("str" in it && it.str === word ? [it.transform] : []))[0]!;
    expect(at("left")[4]).toBeLessThan(at("right")[4]);
    expect(at("up")[5]).toBeGreaterThan(at("down")[5]);
  });
});

test("planSheets prints fuller planned sheets first and a part-filled new sheet last", () => {
  expect(planSheets(8, [[0], [0, 1]])).toEqual([[0, 1, 2, 3], [0, 1], [0], [0]]);
  expect(planSheets(2, [[1], [0, 2], [1]])).toEqual([[0, 2], [1], [1]]);
  expect(planSheets(0, [])).toEqual([]);
  expect(planSheets(4, [[1]], 2)).toEqual([[0, 1], [1], [0]]);
});

describe("checkSource", () => {
  test("explains damaged files", async () => {
    await expect(checkSource(new TextEncoder().encode("not a pdf"))).rejects.toThrow("damaged");
  });

  const protectedPdf = async (passwords: { ownerPassword: string; userPassword?: string }) => {
    const pdf = await PDFDocument.create();
    label(0, 0, 283, 425)(pdf.addPage([283, 425]));
    pdf.encrypt(passwords);
    return pdf.save();
  };

  test("explains files that need a password", async () => {
    await expect(checkSource(await protectedPdf({ ownerPassword: "a", userPassword: "b" }))).rejects.toThrow("password");
  });

  test("prints files that are only protected against changes", async () => {
    const bytes = await protectedPdf({ ownerPassword: "a" });
    await checkSource(bytes);
    const [output] = await renderPdf(await composeLabels(await labelsFrom(bytes, "whole-page"), { format: "4x6" }));
    const ink = inkOn(output!)!;
    expect(ink.height).toBeGreaterThan(400);
    expect(output!.colorAt(ink.x + 25, ink.y + 25)).toEqual([255, 0, 0]);
  });
});
