import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { FrameId } from "./frames";
import type { Rect, Size } from "./geometry";
import type { Print } from "./scryfall";

export type Location = { lat: number; lng: number; accuracy?: number; source: "gps" | "manual" };

/** Eine Aufnahme: immer das volle Kamerabild plus die Lage der Karte, nie nur das Ergebnis. */
export type Capture = {
  id: string;
  createdAt: number;
  /** Freier Ortsname */
  place?: string;
  location?: Location;
  /** Von Hand entfernt: Ein verspäteter Standort vom iPhone wird dann nicht mehr eingetragen. */
  locationRemoved?: boolean;
  photo: Blob;
  photoSize: Size;
  /** Lage der Karte relativ zum Kamerabild, darf darüber hinausragen */
  cardRect: Rect;
  /** Scryfall-ID */
  cardId: string;
};

export type CardInfo = {
  cardId: string;
  name: string;
  set: string;
  setName: string;
  collectorNumber: string;
  artist: string;
  frame: FrameId;
};

/** Kopie der Karte samt Scryfall-PNG, damit die Sammlung offline funktioniert. */
export type SavedCard = CardInfo & { image: Blob };

/** Zuletzt benutzte Karte, damit sie auch im Flugmodus da ist. */
type RecentCard = { cardId: string; usedAt: number; card: SavedCard };

/** Zwischengespeicherte Trefferliste von Scryfall */
export type StoredList = { key: string; fetchedAt: number; prints: Print[] };

/** Aufnahme ohne das große Kamerabild, für Raster und Weltkarte */
export type CaptureInfo = Omit<Capture, "photo">;

/** Kleines Bild der fertigen Karte. Lässt sich jederzeit neu berechnen. */
export type Thumb = { id: string; image: Blob };

interface LandhuntDB extends DBSchema {
  captures: { key: string; value: Capture; indexes: { createdAt: number } };
  /** Karten der Sammlung. Wird nie automatisch aufgeräumt. */
  cards: { key: string; value: SavedCard };
  recent: { key: string; value: RecentCard; indexes: { usedAt: number } };
  lists: { key: string; value: StoredList };
  thumbs: { key: string; value: Thumb };
}

// Datenformat geändert? Version erhöhen und in `upgrade` den Umzug schreiben, nie Stores löschen.
const VERSION = 3;

let connection: Promise<IDBPDatabase<LandhuntDB>> | null = null;

function connect() {
  connection ??= openDB<LandhuntDB>("landhunt", VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore("captures", { keyPath: "id" }).createIndex("createdAt", "createdAt");
        db.createObjectStore("cards", { keyPath: "cardId" });
      }
      if (oldVersion < 2) {
        db.createObjectStore("recent", { keyPath: "cardId" }).createIndex("usedAt", "usedAt");
        db.createObjectStore("lists", { keyPath: "key" });
      }
      if (oldVersion < 3) db.createObjectStore("thumbs", { keyPath: "id" });
    },
    blocking: (_current, _blocked, event) => (event.target as IDBDatabase).close(),
    terminated: () => (connection = null),
  });
  connection.catch(() => (connection = null));
  return connection;
}

/** iOS trennt die Verbindung manchmal im Hintergrund. Dann einmal neu verbinden und wiederholen. */
async function withDb<T>(run: (db: IDBPDatabase<LandhuntDB>) => Promise<T>): Promise<T> {
  try {
    return await run(await connect());
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") throw error;
    connection = null;
    return run(await connect());
  }
}

/**
 * Speichert Aufnahme und Karte zusammen: entweder beides oder nichts. Gibt es die Aufnahme schon,
 * bleibt die vorhandene stehen und die Antwort ist `false`.
 */
export function saveCapture(capture: Capture, card: SavedCard): Promise<boolean> {
  return withDb(async (db) => {
    const tx = db.transaction(["captures", "cards"], "readwrite");
    const cards = tx.objectStore("cards");
    const captures = tx.objectStore("captures");
    const write = async () => {
      if (await captures.getKey(capture.id)) return false;
      if (!(await cards.getKey(card.cardId))) await cards.put(card);
      await captures.put(capture);
      return true;
    };
    try {
      const [added] = await Promise.all([write(), tx.done]);
      return added;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        // schon von selbst abgebrochen
      }
      throw error;
    }
  });
}

/** Trägt den Standort nach. Was von Hand gesetzt oder entfernt wurde, bleibt. Antwort: wurde er eingetragen? */
export function addLocation(id: string, location: Location): Promise<boolean> {
  return withDb(async (db) => {
    const tx = db.transaction("captures", "readwrite");
    const capture = await tx.store.get(id);
    const open = capture && !capture.location && !capture.locationRemoved;
    if (open) await tx.store.put({ ...capture, location });
    await tx.done;
    return Boolean(open);
  });
}

export function getCard(cardId: string): Promise<SavedCard | undefined> {
  return withDb((db) => db.get("cards", cardId));
}

const RECENT_MAX = 30;

export async function getRecentCard(cardId: string): Promise<SavedCard | undefined> {
  return (await withDb((db) => db.get("recent", cardId)))?.card;
}

/** Merkt sich eine benutzte Karte und vergisst die ältesten. */
export function rememberCard(card: SavedCard): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction("recent", "readwrite");
    await tx.store.put({ cardId: card.cardId, usedAt: Date.now(), card });
    const oldestFirst = await tx.store.index("usedAt").getAllKeys();
    for (const key of oldestFirst.slice(0, -RECENT_MAX)) await tx.store.delete(key);
    await tx.done;
  });
}

export function getList(key: string): Promise<StoredList | undefined> {
  return withDb((db) => db.get("lists", key));
}

export function saveList(list: StoredList): Promise<unknown> {
  return withDb((db) => db.put("lists", list));
}

export function getCapture(id: string): Promise<Capture | undefined> {
  return withDb((db) => db.get("captures", id));
}

/** Alle Aufnahmen ohne die großen Bilder, neueste zuerst, dazu die Angaben zu ihren Karten. */
export function listCollection(): Promise<{ captures: CaptureInfo[]; cards: CardInfo[] }> {
  return withDb(async (db) => {
    const tx = db.transaction(["captures", "cards"]);
    const captures: CaptureInfo[] = [];
    let capture = await tx.objectStore("captures").index("createdAt").openCursor(null, "prev");
    while (capture) {
      const { photo: _photo, ...info } = capture.value;
      captures.push(info);
      capture = await capture.continue();
    }
    const cards: CardInfo[] = [];
    let card = await tx.objectStore("cards").openCursor();
    while (card) {
      const { image: _image, ...info } = card.value;
      cards.push(info);
      card = await card.continue();
    }
    return { captures, cards };
  });
}

export type PlaceChange = {
  /** Leer entfernt den Namen */
  place: string;
  /** `null` entfernt den Standort. Fehlt die Angabe, bleibt der gespeicherte, auch wenn er gerade erst eintraf. */
  location?: Location | null;
};

/** Ändert Ortsname und Standort. Antwort ist die gespeicherte Aufnahme. */
export function updatePlace(id: string, change: PlaceChange): Promise<Capture | undefined> {
  return withDb(async (db) => {
    const tx = db.transaction("captures", "readwrite");
    const capture = await tx.store.get(id);
    if (capture) {
      if (change.place) capture.place = change.place;
      else delete capture.place;
      if (change.location) {
        capture.location = change.location;
        delete capture.locationRemoved;
      } else if (change.location === null) {
        delete capture.location;
        capture.locationRemoved = true;
      }
      await tx.store.put(capture);
    }
    await tx.done;
    return capture;
  });
}

/** Löscht Aufnahmen endgültig, samt Karten, die danach keine Aufnahme mehr braucht. */
export function deleteCaptures(ids: string[]): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(["captures", "cards", "thumbs"], "readwrite");
    const captures = tx.objectStore("captures");
    const touched = new Set<string>();
    for (const id of ids) {
      const capture = await captures.get(id);
      if (capture) touched.add(capture.cardId);
      await captures.delete(id);
      await tx.objectStore("thumbs").delete(id);
    }
    let cursor = await captures.openCursor();
    while (cursor) {
      touched.delete(cursor.value.cardId);
      cursor = await cursor.continue();
    }
    for (const cardId of touched) await tx.objectStore("cards").delete(cardId);
    await tx.done;
  });
}

export async function getThumb(id: string): Promise<Blob | undefined> {
  return (await withDb((db) => db.get("thumbs", id)))?.image;
}

export function saveThumb(thumb: Thumb): Promise<unknown> {
  return withDb((db) => db.put("thumbs", thumb));
}
