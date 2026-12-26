// Die ganze Rechnerei zwischen Bildschirm, Kamerabild und Karte. Nur reine Funktionen.
// Vorschau und Export benutzen dieselben, damit das Ergebnis dem Bildschirm entspricht.

export type Size = { w: number; h: number };
export type Rect = Size & { x: number; y: number };

/** Das Artwork-Fenster einer Karte, in derselben Einheit wie `card`. */
export function windowRect(card: Rect, frame: Rect): Rect {
  return {
    x: card.x + frame.x * card.w,
    y: card.y + frame.y * card.h,
    w: frame.w * card.w,
    h: frame.h * card.h,
  };
}

/**
 * Die Fläche, die das Foto füllt: das Fenster plus ein schmaler Rand, der unter der Karte liegt.
 * Ohne ihn könnte an der Schnittkante eine feine Lücke entstehen.
 */
export function photoAreaRect(card: Rect, frame: Rect): Rect {
  const win = windowRect(card, frame);
  const margin = card.w / 744;
  return { x: win.x - margin, y: win.y - margin, w: win.w + 2 * margin, h: win.h + 2 * margin };
}

/**
 * Lage des ganzen Kamerabilds hinter der Karte: so breit wie die Karte, Bildmitte auf Fenstermitte.
 * Vergrößert wird nur, wenn das Bild sonst das Fenster nicht füllen würde (sehr breites Querformat).
 */
export function cameraRect(card: Rect, frame: Rect, photo: Size): Rect {
  const area = photoAreaRect(card, frame);
  const scale = Math.max(card.w / photo.w, area.h / photo.h);
  const w = photo.w * scale;
  const h = photo.h * scale;
  return { x: area.x + area.w / 2 - w / 2, y: area.y + area.h / 2 - h / 2, w, h };
}

/** Lage der Karte in Pixeln des Kamerabilds. Darf über das Bild hinausragen. */
export function cardRectInPhoto(card: Rect, frame: Rect, photo: Size): Rect {
  const camera = cameraRect(card, frame, photo);
  const scale = photo.w / camera.w;
  return {
    x: (card.x - camera.x) * scale,
    y: (card.y - camera.y) * scale,
    w: card.w * scale,
    h: card.h * scale,
  };
}

/** Karte und Druckbogen in Millimetern */
export const CARD_MM: Size = { w: 63, h: 88 };
export const A4_MM: Size = { w: 210, h: 297 };
export const CARDS_PER_SHEET = 9;

const SHEET_BLOCK: Rect = {
  x: (A4_MM.w - 3 * CARD_MM.w) / 2,
  y: (A4_MM.h - 3 * CARD_MM.h) / 2,
  w: 3 * CARD_MM.w,
  h: 3 * CARD_MM.h,
};

/** Platz der Karte `index` auf dem Bogen, zeilenweise von oben links, in Millimetern. */
export function sheetSlot(index: number): Rect {
  const place = index % CARDS_PER_SHEET;
  return {
    x: SHEET_BLOCK.x + (place % 3) * CARD_MM.w,
    y: SHEET_BLOCK.y + Math.floor(place / 3) * CARD_MM.h,
    ...CARD_MM,
  };
}

/** Schnittmarken rund um den Kartenblock als Linien [x1, y1, x2, y2] in Millimetern. */
export function cropMarks(): [number, number, number, number][] {
  const gap = 1.5;
  const length = 4;
  const { x, y, w, h } = SHEET_BLOCK;
  const marks: [number, number, number, number][] = [];
  for (let i = 0; i <= 3; i++) {
    const cx = x + i * CARD_MM.w;
    const cy = y + i * CARD_MM.h;
    marks.push([cx, y - gap - length, cx, y - gap], [cx, y + h + gap, cx, y + h + gap + length]);
    marks.push([x - gap - length, cy, x - gap, cy], [x + w + gap, cy, x + w + gap + length, cy]);
  }
  return marks;
}

export type GeoPoint = { id: string; lat: number; lng: number };
export type Cluster = { ids: string[]; lat: number; lng: number };

/** Lage auf der Weltkarte in Pixeln bei Zoomstufe `zoom` (Mercator, Kacheln zu 512 px). */
function project({ lat, lng }: GeoPoint, zoom: number) {
  const size = 512 * 2 ** zoom;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: (lng / 360 + 0.5) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
}

/**
 * Fasst Punkte zusammen, die bei `zoom` näher als `radius` Pixel beieinander liegen. Der Stapel liegt
 * auf dem Mittelwert seiner Punkte. Die Reihenfolge bleibt, der erste Punkt gibt dem Stapel das Bild.
 */
export function clusterPoints(points: GeoPoint[], zoom: number, radius: number): Cluster[] {
  const clusters: (Cluster & { x: number; y: number })[] = [];
  for (const point of points) {
    const { x, y } = project(point, zoom);
    const near = clusters.find((cluster) => Math.hypot(cluster.x - x, cluster.y - y) < radius);
    if (!near) {
      clusters.push({ ids: [point.id], lat: point.lat, lng: point.lng, x, y });
      continue;
    }
    const n = near.ids.push(point.id);
    near.lat += (point.lat - near.lat) / n;
    near.lng += (point.lng - near.lng) / n;
  }
  return clusters.map(({ ids, lat, lng }) => ({ ids, lat, lng }));
}

/** `inner` in Prozent von `outer`, passend für CSS left/top/width/height. */
export function percentOf(inner: Rect, outer: Rect) {
  return {
    left: `${((inner.x - outer.x) / outer.w) * 100}%`,
    top: `${((inner.y - outer.y) / outer.h) * 100}%`,
    width: `${(inner.w / outer.w) * 100}%`,
    height: `${(inner.h / outer.h) * 100}%`,
  };
}
