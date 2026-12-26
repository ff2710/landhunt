import { getCard, getRecentCard, rememberCard, type Capture, type CardInfo, type SavedCard } from "./db";
import { frameOf, SCAN, type Frame } from "./frames";
import { cardRectInPhoto, photoAreaRect, windowRect, type Rect, type Size } from "./geometry";
import { imageUrl } from "./scryfall";

/** Die Karte vom Gerät, sonst von Scryfall. */
export async function loadCard(info: CardInfo): Promise<SavedCard> {
  const { cardId, name, set, setName, collectorNumber, artist, frame } = info;
  const known =
    (await getCard(cardId).catch(() => undefined)) ?? (await getRecentCard(cardId).catch(() => undefined));
  let card = known;
  if (!card) {
    // Selten abgerufene Scans brauchen bei Scryfall beim ersten Mal über 10 Sekunden. Ein Zeitlimit
    // muss trotzdem sein, sonst lädt die App bei schlechtem Empfang endlos ohne Erklärung.
    const response = await fetch(imageUrl(cardId, "png"), { signal: AbortSignal.timeout(45_000) });
    if (!response.ok) throw new Error(`Scryfall antwortet mit ${response.status}.`);
    const image = await response.blob();
    card = { cardId, name, set, setName, collectorNumber, artist, frame, image };
  }
  void rememberCard(card).catch(() => {});
  return card;
}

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

async function decodeImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Schneidet das Artwork aus dem Scan heraus. */
export async function cutHole(card: SavedCard): Promise<HTMLCanvasElement> {
  const image = await decodeImage(card.image);
  const frame = frameOf(card);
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
  photo: CanvasImageSource,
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

/** Rechnet eine gespeicherte Aufnahme wieder zur fertigen Karte. */
export async function renderCapture(capture: Capture, card: SavedCard): Promise<HTMLCanvasElement> {
  const photo = await decodeImage(capture.photo);
  const holed = await cutHole(card);
  try {
    return composeCard(photo, holed, capture.cardRect, frameOf(card));
  } finally {
    releaseCanvas(holed);
  }
}

const THUMB_WIDTH = 360;

/** Kleines Vorschaubild der fertigen Karte. Eckig, weil JPEG keine Durchsicht kennt; CSS rundet die Ecken. */
export async function makeThumbnail(card: HTMLCanvasElement): Promise<Blob> {
  const { canvas, ctx } = createCanvas(THUMB_WIDTH, Math.round((THUMB_WIDTH * card.height) / card.width));
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = edgeColor(card);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(card, 0, 0, canvas.width, canvas.height);
  try {
    return await toBlob(canvas, "image/jpeg", 0.85);
  } finally {
    releaseCanvas(canvas);
  }
}

/** Farbe des Kartenrands, gemittelt aus schmalen Streifen an allen vier Seiten. */
export function edgeColor(card: HTMLCanvasElement): string {
  const { width: w, height: h } = card;
  const { canvas, ctx } = createCanvas(4, 1);
  const inset = w * 0.012;
  const thin = w * 0.008;
  const strips = [
    [w * 0.2, inset, w * 0.6, thin],
    [w * 0.2, h - inset - thin, w * 0.6, thin],
    [inset, h * 0.2, thin, h * 0.6],
    [w - inset - thin, h * 0.2, thin, h * 0.6],
  ] as const;
  ctx.imageSmoothingQuality = "high";
  strips.forEach(([x, y, sw, sh], index) => ctx.drawImage(card, x, y, sw, sh, index, 0, 1, 1));
  const { data } = ctx.getImageData(0, 0, 4, 1);
  releaseCanvas(canvas);
  const mean = (channel: number) => Math.round((data[channel] + data[4 + channel] + data[8 + channel] + data[12 + channel]) / 4);
  return `rgb(${mean(0)} ${mean(1)} ${mean(2)})`;
}

/** Eckige Karte für den Druck: `bleed` Pixel Rand in Rahmenfarbe ringsum, auch hinter den runden Ecken. */
export function squareCard(card: HTMLCanvasElement, bleed: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(card.width + 2 * bleed, card.height + 2 * bleed);
  ctx.fillStyle = edgeColor(card);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(card, bleed, bleed);
  // Die runden Ecken des Scans haben einen feinen hellen Saum. Er verschwindet unter der Rahmenfarbe.
  const inset = card.width * 0.004;
  const [w, h] = [card.width - 2 * inset, card.height - 2 * inset];
  ctx.beginPath();
  ctx.rect(0, 0, canvas.width, canvas.height);
  ctx.roundRect(bleed + inset, bleed + inset, w, h, card.width * 0.052);
  ctx.fill("evenodd");
  return canvas;
}

export function toBlob(
  canvas: HTMLCanvasElement,
  type: "image/png" | "image/jpeg",
  quality = 0.95,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Das Bild konnte nicht erzeugt werden."))),
      type,
      quality,
    ),
  );
}

/** Gibt den Speicher einer Leinwand sofort frei. iOS räumt sonst zu spät auf. */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}
