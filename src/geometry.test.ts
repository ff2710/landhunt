import { describe, expect, it } from "vitest";
import { FRAME_IDS, frameOf, FRAMES, SCAN } from "./frames";
import { cameraRect, cardRectInPhoto, percentOf, photoAreaRect, windowRect, type Rect } from "./geometry";

const FRAME_2015 = FRAMES["2015"];
const screenCard: Rect = { x: 0, y: 60, w: 390, h: (390 * SCAN.h) / SCAN.w };
const portrait = { w: 1440, h: 1920 };
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

describe("windowRect", () => {
  it("trifft die ausgemessenen Pixel des Scans", () => {
    const win = windowRect({ x: 0, y: 0, ...SCAN }, FRAME_2015);
    expect(win.x).toBeCloseTo(56);
    expect(win.y).toBeCloseTo(116);
    expect(win.x + win.w).toBeCloseTo(689);
    expect(win.y + win.h).toBeCloseTo(578);
  });
});

describe("cameraRect", () => {
  it("legt ein 3:4-Bild unskaliert in voller Kartenbreite hinter die Karte", () => {
    const camera = cameraRect(screenCard, FRAME_2015, portrait);
    expect(camera.w).toBeCloseTo(390);
    expect(camera.h).toBeCloseTo(520);
  });

  it("setzt die Bildmitte auf die Fenstermitte", () => {
    const camera = center(cameraRect(screenCard, FRAME_2015, portrait));
    const win = center(windowRect(screenCard, FRAME_2015));
    expect(camera.x).toBeCloseTo(win.x);
    expect(camera.y).toBeCloseTo(win.y);
  });

  it.each([portrait, { w: 1080, h: 1920 }, { w: 1920, h: 1440 }, { w: 1920, h: 1080 }])(
    "füllt das Fenster und verzerrt nicht bei $w × $h",
    (photo) => {
      const camera = cameraRect(screenCard, FRAME_2015, photo);
      const area = photoAreaRect(screenCard, FRAME_2015);
      expect(camera.w / camera.h).toBeCloseTo(photo.w / photo.h);
      expect(camera.x).toBeLessThanOrEqual(area.x + 1e-6);
      expect(camera.y).toBeLessThanOrEqual(area.y + 1e-6);
      expect(camera.x + camera.w).toBeGreaterThanOrEqual(area.x + area.w - 1e-6);
      expect(camera.y + camera.h).toBeGreaterThanOrEqual(area.y + area.h - 1e-6);
    },
  );
});

describe("cardRectInPhoto", () => {
  it("hängt nicht davon ab, wie groß und wo die Karte auf dem Bildschirm liegt", () => {
    const a = cardRectInPhoto(screenCard, FRAME_2015, portrait);
    const b = cardRectInPhoto({ x: 33, y: 7, w: 744, h: 1040 }, FRAME_2015, portrait);
    for (const key of ["x", "y", "w", "h"] as const) expect(a[key]).toBeCloseTo(b[key]);
  });

  it("zeigt im Export dieselbe Stelle des Kamerabilds wie auf dem Bildschirm", () => {
    const camera = cameraRect(screenCard, FRAME_2015, portrait);
    const onScreen = windowRect(screenCard, FRAME_2015);
    const inPhoto = windowRect(cardRectInPhoto(screenCard, FRAME_2015, portrait), FRAME_2015);
    // Linke obere Fensterecke: vom Bildschirm ins Kamerabild umgerechnet
    expect(inPhoto.x).toBeCloseTo(((onScreen.x - camera.x) / camera.w) * portrait.w);
    expect(inPhoto.y).toBeCloseTo(((onScreen.y - camera.y) / camera.h) * portrait.h);
    expect(inPhoto.w).toBeCloseTo((onScreen.w / camera.w) * portrait.w);
  });
});

describe("percentOf", () => {
  it("rechnet relativ zum äußeren Rechteck", () => {
    expect(percentOf({ x: 15, y: 20, w: 5, h: 10 }, { x: 10, y: 10, w: 10, h: 40 })).toEqual({
      left: "50%",
      top: "25%",
      width: "50%",
      height: "25%",
    });
  });
});

describe("alle Rahmen", () => {
  it.each(FRAME_IDS)("%s: Das Kamerabild füllt das Fenster, unvergrößert und mittig", (id) => {
    const camera = cameraRect(screenCard, FRAMES[id], portrait);
    const area = photoAreaRect(screenCard, FRAMES[id]);
    expect(camera.w).toBeCloseTo(screenCard.w);
    expect(center(camera).y).toBeCloseTo(center(area).y);
    expect(camera.y).toBeLessThanOrEqual(area.y);
    expect(camera.y + camera.h).toBeGreaterThanOrEqual(area.y + area.h);
  });
});

describe("frameOf", () => {
  it("kennt die abweichenden Scans der ältesten Sets, aber nur beim Rahmen 1993", () => {
    expect(frameOf({ set: "lea", frame: "1993" })).not.toEqual(FRAMES["1993"]);
    expect(frameOf({ set: "4ed", frame: "1993" })).toEqual(FRAMES["1993"]);
    expect(frameOf({ set: "lea", frame: "2015" })).toEqual(FRAMES["2015"]);
  });
});
