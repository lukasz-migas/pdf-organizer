import { PDFDocument } from "@cantoo/pdf-lib";

/** Put a JPEG or PNG on a PDF page of its own, one point for each pixel. Set `image` on its labels. */
export async function imageToPdf(image: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const content = image[0] === 0xff ? await pdf.embedJpg(image) : await pdf.embedPng(image);
  pdf.addPage([content.width, content.height]).drawImage(content);
  return pdf.save();
}
