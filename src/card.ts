import { SCAN, type Frame } from "./frames";
import { photoAreaRect, windowRect, type Rect } from "./geometry";

/** Phase 0: eine feste Karte. Swamp, Murders at Karlov Manor 282, Carlos Palma Cruchaga. */
export const CARD_URL =
  "https://cards.scryfall.io/png/front/b/1/b1cbccfc-3585-4895-94d1-c3a67205e5fe.png";

/** Fertige Karte in doppelter Scan-Größe, das sind rund 600 dpi im Druck. */
const EXPORT_SCALE = 2;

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
  const out: Rect = { x: 0, y: 0, w: SCAN.w * EXPORT_SCALE, h: SCAN.h * EXPORT_SCALE };
  const { canvas, ctx } = createCanvas(out.w, out.h);
  ctx.imageSmoothingQuality = "high";
  const from = photoAreaRect(cardRect, frame);
  const to = photoAreaRect(out, frame);
  ctx.drawImage(photo, from.x, from.y, from.w, from.h, to.x, to.y, to.w, to.h);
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
