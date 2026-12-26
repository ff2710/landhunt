import { CARD_MM, A4_MM, CARDS_PER_SHEET, cropMarks, sheetSlot } from "./geometry";
import { releaseCanvas, squareCard, toBlob } from "./card";
import { renderItem, type Item } from "./collection";
import { crc32 } from "./zip";

export const PRINT_DPI = 600;
const MM_PER_INCH = 25.4;
const pt = (mm: number) => (mm / MM_PER_INCH) * 72;

type Progress = (done: number) => void;

async function render(item: Item): Promise<HTMLCanvasElement> {
  const canvas = await renderItem(item.id);
  if (!canvas) throw new Error("abgebrochen");
  return canvas;
}

function squareAndRelease(canvas: HTMLCanvasElement, bleed: number): HTMLCanvasElement {
  try {
    return squareCard(canvas, bleed);
  } finally {
    releaseCanvas(canvas);
  }
}

/** Karten als PNG mit durchsichtigen runden Ecken. */
export async function cardPng(item: Item): Promise<Blob> {
  const canvas = await render(item);
  try {
    return await toBlob(canvas, "image/png");
  } finally {
    releaseCanvas(canvas);
  }
}

/** Eckige Karte mit Beschnitt in Rahmenfarbe, in Originalgröße bei 600 dpi. */
export async function printServicePng(item: Item, bleedMm: number): Promise<Blob> {
  const canvas = await render(item);
  const square = squareAndRelease(canvas, bleedPixels(bleedMm));
  try {
    return await withDpi(await toBlob(square, "image/png"), PRINT_DPI);
  } finally {
    releaseCanvas(square);
  }
}

export const bleedPixels = (mm: number) => Math.round((mm / MM_PER_INCH) * PRINT_DPI);

/** Schreibt die Druckauflösung in ein PNG und ersetzt eine vorhandene. Ohne sie nehmen viele Programme 72 dpi an. */
export async function withDpi(png: Blob, dpi: number): Promise<Blob> {
  const HEADER_END = 33; // Signatur und IHDR sind immer 33 Bytes lang
  const chunk = new DataView(new ArrayBuffer(21));
  const perMeter = Math.round((dpi / MM_PER_INCH) * 1000);
  chunk.setUint32(0, 9);
  chunk.setUint32(4, 0x70485973); // „pHYs“
  chunk.setUint32(8, perMeter);
  chunk.setUint32(12, perMeter);
  chunk.setUint8(16, 1);
  chunk.setUint32(17, crc32(new Uint8Array(chunk.buffer, 4, 13)));
  const parts: BlobPart[] = [png.slice(0, HEADER_END), chunk.buffer as ArrayBuffer];
  // Bis zu den Bilddaten durchgehen und eine Auflösung vom Browser weglassen
  for (let at = HEADER_END; at < png.size; ) {
    const head = new DataView(await png.slice(at, at + 8).arrayBuffer());
    if (head.byteLength < 8 || head.getUint32(4) === 0x49444154) {
      parts.push(png.slice(at)); // ab „IDAT“ alles unverändert
      break;
    }
    const end = at + 12 + head.getUint32(0);
    if (head.getUint32(4) !== 0x70485973) parts.push(png.slice(at, end));
    at = end;
  }
  return new Blob(parts, { type: "image/png" });
}

/** Druckbogen: A4, je Seite 3 × 3 Karten in Originalgröße, dazu Schnittmarken. */
export async function sheetPdf(items: Item[], onProgress: Progress): Promise<Blob> {
  const { PDFDocument, PrintScaling, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle("Landhunt Druckbogen");
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  let page = pdf.addPage([pt(A4_MM.w), pt(A4_MM.h)]);
  const drawMarks = () => {
    for (const [x1, y1, x2, y2] of cropMarks())
      page.drawLine({
        start: { x: pt(x1), y: pt(A4_MM.h - y1) },
        end: { x: pt(x2), y: pt(A4_MM.h - y2) },
        thickness: 0.4,
        color: rgb(0, 0, 0),
      });
  };
  drawMarks();
  for (const [index, item] of items.entries()) {
    if (index > 0 && index % CARDS_PER_SHEET === 0) {
      page = pdf.addPage([pt(A4_MM.w), pt(A4_MM.h)]);
      drawMarks();
    }
    const canvas = await render(item);
    const square = squareAndRelease(canvas, 0);
    const jpeg = await toBlob(square, "image/jpeg", 0.93).finally(() => releaseCanvas(square));
    const image = await pdf.embedJpg(await jpeg.arrayBuffer());
    const { x, y } = sheetSlot(index);
    page.drawImage(image, { x: pt(x), y: pt(A4_MM.h - y - CARD_MM.h), width: pt(CARD_MM.w), height: pt(CARD_MM.h) });
    onProgress(index + 1);
  }
  return new Blob([(await pdf.save()) as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}

