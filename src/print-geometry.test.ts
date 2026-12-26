import { describe, expect, it } from "vitest";
import { A4_MM, clusterPoints, cropMarks, sheetSlot } from "./geometry";

describe("Druckbogen", () => {
  it("legt neun Karten zu 63 × 88 mm mittig auf A4, die zehnte wieder oben links", () => {
    expect(sheetSlot(0)).toEqual({ x: 10.5, y: 16.5, w: 63, h: 88 });
    const last = sheetSlot(8);
    expect(A4_MM.w - (last.x + last.w)).toBeCloseTo(10.5);
    expect(A4_MM.h - (last.y + last.h)).toBeCloseTo(16.5);
    expect(sheetSlot(9)).toEqual(sheetSlot(0));
  });

  it("setzt alle Schnittmarken auf das Blatt, aber keine auf eine Karte", () => {
    const marks = cropMarks();
    expect(marks).toHaveLength(16);
    for (const [x1, y1, x2, y2] of marks) {
      for (const x of [x1, x2]) expect(x > 4 && x < A4_MM.w - 4).toBe(true);
      for (const y of [y1, y2]) expect(y > 4 && y < A4_MM.h - 4).toBe(true);
      const outside = Math.max(x1, x2) < 10.5 || Math.min(x1, x2) > 199.5 || Math.max(y1, y2) < 16.5 || Math.min(y1, y2) > 280.5;
      expect(outside).toBe(true);
    }
  });
});

describe("clusterPoints", () => {
  const points = [
    { id: "a", lat: 51.52, lng: 9.92 },
    { id: "b", lat: 51.53, lng: 9.93 },
    { id: "c", lat: 38.72, lng: -9.14 },
  ];

  it("stapelt nahe Karten und löst sie beim Hineinzoomen auf", () => {
    expect(clusterPoints(points, 4, 50).map(({ ids }) => ids)).toEqual([["a", "b"], ["c"]]);
    expect(clusterPoints(points, 14, 50)).toHaveLength(3);
    expect(clusterPoints(points, 0, 50)).toHaveLength(1);
  });

  it("legt den Stapel in die Mitte seiner Karten", () => {
    const [stack] = clusterPoints(points.slice(0, 2), 4, 50);
    expect(stack.lat).toBeCloseTo(51.525);
    expect(stack.lng).toBeCloseTo(9.925);
  });
});
