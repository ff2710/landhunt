import type { CardInfo } from "./db";
import { FRAMES } from "./frames";

const KEY = "landhunt-auswahl";

/** Karte für den allerersten Start. */
const FIRST_CARD: CardInfo = {
  cardId: "b1cbccfc-3585-4895-94d1-c3a67205e5fe",
  name: "Swamp",
  set: "mkm",
  setName: "Murders at Karlov Manor",
  collectorNumber: "282",
  artist: "Carlos Palma Cruchaga",
  frame: "2015",
};

/** Die zuletzt gewählte Karte. */
export function readSelection(): CardInfo {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as CardInfo | null;
    if (stored?.cardId && stored.frame in FRAMES) return stored;
  } catch {
    // unlesbar oder gesperrt: dann die erste Karte
  }
  return FIRST_CARD;
}

export function writeSelection({ cardId, name, set, setName, collectorNumber, artist, frame }: CardInfo) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ cardId, name, set, setName, collectorNumber, artist, frame }),
    );
  } catch {
    // Nicht gemerkt ist kein Grund, die Auswahl scheitern zu lassen.
  }
}
