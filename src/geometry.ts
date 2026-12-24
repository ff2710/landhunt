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
 * Der Rahmen, den das Kamerabild mindestens füllt: so breit wie die Karte, so hoch wie das Fenster,
 * Mitte auf Fenstermitte. Die Vorschau legt das Video mit `object-fit: cover` hinein. So muss sie
 * die Bildgröße nicht kennen, denn die meldet iOS beim Start nicht immer richtig.
 */
export function cameraBox(card: Rect, frame: Rect): Rect {
  const area = photoAreaRect(card, frame);
  return { x: area.x + area.w / 2 - card.w / 2, y: area.y, w: card.w, h: area.h };
}

/** Lage des ganzen Kamerabilds hinter der Karte. Rechnet wie `object-fit: cover` in `cameraBox`. */
export function cameraRect(card: Rect, frame: Rect, photo: Size): Rect {
  const box = cameraBox(card, frame);
  const scale = Math.max(box.w / photo.w, box.h / photo.h);
  const w = photo.w * scale;
  const h = photo.h * scale;
  return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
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
