import { SCAN, type Frame } from "./frames";
import { cardRectInPhoto, photoAreaRect, windowRect, type Rect, type Size } from "./geometry";

/** Phase 0: eine feste Karte. Swamp, Murders at Karlov Manor 282, Carlos Palma Cruchaga. */
export const CARD_URL =
  "https://cards.scryfall.io/png/front/b/1/b1cbccfc-3585-4895-94d1-c3a67205e5fe.png";

/** Fertige Karte in doppelter Scan-Größe, das sind rund 600 dpi im Druck. */
const EXPORT_SCALE = 2;
const EXPORT_CARD: Rect = { x: 0, y: 0, w: SCAN.w * EXPORT_SCALE, h: SCAN.h * EXPORT_SCALE };

function createCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Zu wenig Speicher für das Bild.");
  return { canvas, ctx };
}

/** Lädt den Scan und schneidet das Artwork heraus. */
export async function loadCardWithHole(url: string, frame: Frame): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.crossOrigin = "anonymous"; // sonst lässt sich die Leinwand nicht exportieren
  image.src = url;
  await image.decode();

  const { canvas, ctx } = createCanvas(SCAN.w, SCAN.h);
  const full = { x: 0, y: 0, ...SCAN };
  ctx.drawImage(image, 0, 0, full.w, full.h);
  const hole = windowRect(full, frame);
  ctx.clearRect(Math.round(hole.x), Math.round(hole.y), Math.round(hole.w), Math.round(hole.h));
  return canvas;
}

/** Zeichnet den passenden Ausschnitt des Kamerabilds in das Fenster der Karte `card`. */
function drawPhoto(
  ctx: CanvasRenderingContext2D,
  photo: CanvasImageSource,
  cardInPhoto: Rect,
  card: Rect,
  frame: Frame,
) {
  const from = photoAreaRect(cardInPhoto, frame);
  const to = photoAreaRect(card, frame);
  ctx.drawImage(photo, from.x, from.y, from.w, from.h, to.x, to.y, to.w, to.h);
}

/**
 * Zeichnet das laufende Kamerabild als Vorschau. Die Leinwand liegt genau auf der Fotofläche der Karte.
 *
 * Das <video> direkt zu zeigen geht nicht: iOS passt das Hochkantbild falsch ein und lässt links und
 * rechts Streifen. Beim Zeichnen stimmt es, und Vorschau und Export benutzen so denselben Weg.
 */
export function drawPreview(canvas: HTMLCanvasElement, video: HTMLVideoElement, frame: Frame) {
  const size: Size = { w: video.videoWidth, h: video.videoHeight };
  const ctx = canvas.getContext("2d");
  if (!size.w || !size.h || !ctx) return;
  const card = EXPORT_CARD;
  const area = photoAreaRect(card, frame);
  const w = Math.round(area.w);
  const h = Math.round(area.h);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.setTransform(1, 0, 0, 1, -area.x, -area.y);
  drawPhoto(ctx, video, cardRectInPhoto(card, frame, size), card, frame);
}

/** Kopiert das aktuelle, volle Kamerabild. */
export function grabFrame(video: HTMLVideoElement): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(video.videoWidth, video.videoHeight);
  ctx.drawImage(video, 0, 0);
  return canvas;
}

/** Setzt Foto und Karte zusammen. `cardRect` ist die Lage der Karte im Kamerabild. */
export function composeCard(
  photo: HTMLCanvasElement,
  card: HTMLCanvasElement,
  cardRect: Rect,
  frame: Frame,
): HTMLCanvasElement {
  const out = EXPORT_CARD;
  const { canvas, ctx } = createCanvas(out.w, out.h);
  ctx.imageSmoothingQuality = "high";
  drawPhoto(ctx, photo, cardRect, out, frame);
  ctx.drawImage(card, 0, 0, out.w, out.h);
  return canvas;
}

export function toBlob(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg"): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Das Bild konnte nicht erzeugt werden."))),
      type,
      0.95,
    ),
  );
}

/** Gibt den Speicher einer Leinwand sofort frei. iOS räumt sonst zu spät auf. */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}
