import { describe, expect, it } from "vitest";
import { parseContents } from "./backup";

const card = { cardId: "karte-0001", name: "Swamp", set: "mkm", setName: "Murders", collectorNumber: "1", artist: "A", frame: "2015" };
const capture = {
  id: "aufnahme-1",
  createdAt: 1,
  photoSize: { w: 3, h: 4 },
  cardRect: { x: 0, y: 0, w: 1, h: 1 },
  cardId: "karte-0001",
};
const file = (patch: object) =>
  JSON.stringify({ format: "landhunt-sicherung", version: 1, createdAt: 1, captures: [capture], cards: [card], ...patch });

describe("parseContents", () => {
  it("nimmt eine gültige Sicherung samt Ort an", () => {
    const location = { lat: 51, lng: 9, source: "gps" };
    const contents = parseContents(file({ captures: [{ ...capture, place: "Moor", location }] }));
    expect(contents.captures).toEqual([{ ...capture, place: "Moor", location }]);
    expect(contents.cards).toEqual([card]);
  });

  it("lehnt fremde Dateien und neuere Formate mit einem klaren Satz ab", () => {
    expect(() => parseContents("kein json")).toThrow("keine Sicherung von Landhunt");
    expect(() => parseContents("null")).toThrow("keine Sicherung von Landhunt");
    expect(() => parseContents(file({ format: "anderes" }))).toThrow("keine Sicherung von Landhunt");
    expect(() => parseContents(file({ version: 2 }))).toThrow("neueren Version");
  });

  it("lässt kaputte Einträge weg und behält den Rest", () => {
    const captures = [capture, null, { ...capture, id: "../böse" }, { ...capture, id: "aufnahme-2", cardRect: {} }, { ...capture, id: "aufnahme-3", cardId: "fehlt-0001" }];
    expect(parseContents(file({ captures })).captures.map(({ id }) => id)).toEqual(["aufnahme-1"]);
    for (const frame of ["1850", "toString"]) expect(parseContents(file({ cards: [{ ...card, frame }] })).captures).toEqual([]);
  });

  it("weist unmögliche Werte ab, die später die Anzeige stören würden", () => {
    expect(parseContents(file({ captures: [{ ...capture, createdAt: 1e20 }] })).captures).toEqual([]);
    expect(parseContents(file({ captures: [{ ...capture, photoSize: { w: 0, h: 4 } }] })).captures).toEqual([]);
    const [kept] = parseContents(file({ captures: [{ ...capture, location: { lat: 200, lng: 9, source: "gps" } }] })).captures;
    expect(kept).toEqual(capture);
  });
});
