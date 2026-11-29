"use client";

/*
 * Gets the text out of a PDF or photo, in the browser, for free:
 *  - normal PDFs: their text layer (pdf.js)
 *  - scanned PDFs and photos: OCR (tesseract.js) on the first pages
 * Nothing is sent to any outside service except the free OCR language file, downloaded once.
 */

export interface ReadResult { text: string; pages: number; ocr: boolean }

const OCR_PAGES = 3;

async function ocr(images: (HTMLCanvasElement | File)[], onStep?: (msg: string) => void): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  onStep?.("Reading the scan (first time takes a little longer)…");
  const worker = await createWorker("eng");
  try {
    let text = "";
    for (let i = 0; i < images.length; i++) {
      onStep?.(`Reading page ${i + 1} of ${images.length}…`);
      const { data } = await worker.recognize(images[i]);
      text += data.text + "\n";
    }
    return text;
  } finally {
    await worker.terminate();
  }
}

export async function readDocument(file: File, onStep?: (msg: string) => void): Promise<ReadResult> {
  if (file.type.startsWith("image/")) return { text: await ocr([file], onStep), pages: 1, ocr: true };

  onStep?.("Opening the PDF…");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let text = "";
  for (let p = 1; p <= Math.min(doc.numPages, 25); p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    text += tc.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join("") + "\n";
  }
  // Has a real text layer? Done.
  if (text.replace(/\s/g, "").length > 80 * Math.min(doc.numPages, 3)) return { text, pages: doc.numPages, ocr: false };

  // A scan: draw the first pages and read them
  onStep?.("This looks like a scan, reading it…");
  const canvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, OCR_PAGES); p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
    canvases.push(canvas);
  }
  return { text: text + "\n" + (await ocr(canvases, onStep)), pages: doc.numPages, ocr: true };
}
