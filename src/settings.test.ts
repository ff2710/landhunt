import { expect, it } from "vitest";
import { parseSettings } from "./settings";

it("ersetzt fehlende und unbrauchbare Werte durch die Vorgabe", () => {
  const defaults = { rememberLocation: true, bleedMm: 3 };
  expect(parseSettings(null)).toEqual(defaults);
  expect(parseSettings("{kaputt")).toEqual(defaults);
  expect(parseSettings("null")).toEqual(defaults);
  expect(parseSettings('{"rememberLocation":"nein","bleedMm":99}')).toEqual(defaults);
  expect(parseSettings('{"rememberLocation":false,"bleedMm":2.5,"lastBackup":7}')).toEqual({ rememberLocation: false, bleedMm: 2.5, lastBackup: 7 });
});
