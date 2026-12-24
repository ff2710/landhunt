import type { Rect } from "./geometry";

/** Größe der Scryfall-PNGs in Pixeln (nachgemessen: 744, nicht 745 breit). */
export const SCAN = { w: 744, h: 1040 };

/** Artwork-Fenster als Anteil von Kartenbreite und Kartenhöhe. */
export type Frame = Rect;

/**
 * Rahmen 2015, ausgemessen an acht Swamps (MKM 281/282, LCI 398, WOE 271, BLB 373, DSK 281,
 * OTJ 282, FDN 277). Das Artwork reicht von Pixel 58 bis 685 und 118 bis 576. Darum herum liegt
 * eine 3 px breite schwarze Linie. Geschnitten wird in dieser Linie, denn die Scans sind
 * untereinander um bis zu 1 px verschoben.
 */
export const FRAME_2015: Frame = {
  x: 58 / SCAN.w,
  y: 117 / SCAN.h,
  w: (687 - 58) / SCAN.w,
  h: (578 - 117) / SCAN.h,
};

/** Alle unterstützten Rahmen, benannt wie bei Scryfall. */
export const FRAMES = { "2015": FRAME_2015 };
export type FrameId = keyof typeof FRAMES;
