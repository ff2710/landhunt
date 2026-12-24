import type { Rect } from "./geometry";

/** Größe der Scryfall-PNGs in Pixeln (nachgemessen: 744, nicht 745 breit). */
export const SCAN = { w: 744, h: 1040 };

/** Artwork-Fenster als Anteil von Kartenbreite und Kartenhöhe. */
export type Frame = Rect;

/** Rechteck aus Scan-Pixeln: linke, obere, rechte und untere Schnittkante. */
const cut = (left: number, top: number, right: number, bottom: number): Frame => ({
  x: left / SCAN.w,
  y: top / SCAN.h,
  w: (right - left) / SCAN.w,
  h: (bottom - top) / SCAN.h,
});

/**
 * Alle unterstützten Rahmen, benannt wie bei Scryfall. Ausgemessen am 25.12.2026 an 1 bis 4 Scans aus
 * jedem Set (1997: 76, 2003: 55, 2015: 111 Scans). Die Scans sind untereinander meist um 1 bis 2 px
 * verschoben. Geschnitten wird deshalb in der dunklen Linie um das Artwork, im Zweifel etwas weiter
 * außen: Lieber ist die Linie einen Pixel schmaler, als dass ein Rest vom alten Artwork stehen bleibt.
 */
export const FRAMES = {
  "1993": cut(82, 97, 662, 564),
  "1997": cut(83, 100, 661, 564),
  "2003": cut(62, 122, 682, 578),
  "2015": cut(56, 116, 689, 578),
};
export type FrameId = keyof typeof FRAMES;
export const FRAME_IDS = Object.keys(FRAMES) as FrameId[];

/** Die ältesten Sets sind je Set anders gescannt. Ausgemessen an allen 135 Karten mit Rahmen 1993. */
const FRAMES_1993: Record<string, Frame> = {
  lea: cut(84, 108, 656, 564),
  leb: cut(89, 109, 656, 564),
  "2ed": cut(86, 109, 656, 567),
  "3ed": cut(79, 104, 662, 574),
  arn: cut(81, 95, 664, 564),
  ice: cut(80, 97, 664, 567),
  parl: cut(87, 105, 658, 565),
};

/** Das Fenster einer bestimmten Karte. */
export function frameOf(card: { set: string; frame: FrameId }): Frame {
  return (card.frame === "1993" && FRAMES_1993[card.set]) || FRAMES[card.frame];
}
