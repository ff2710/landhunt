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

/** `inner` in Prozent von `outer`, passend für CSS left/top/width/height. */
export function percentOf(inner: Rect, outer: Rect) {
  return {
    left: `${((inner.x - outer.x) / outer.w) * 100}%`,
    top: `${((inner.y - outer.y) / outer.h) * 100}%`,
    width: `${(inner.w / outer.w) * 100}%`,
    height: `${(inner.h / outer.h) * 100}%`,
  };
}
