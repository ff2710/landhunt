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

interface LandhuntDB extends DBSchema {
  captures: { key: string; value: Capture; indexes: { createdAt: number } };
  /** Karten der Sammlung. Wird nie automatisch aufgeräumt. */
  cards: { key: string; value: SavedCard };
  recent: { key: string; value: RecentCard; indexes: { usedAt: number } };
  lists: { key: string; value: StoredList };
}

// Datenformat geändert? Version erhöhen und in `upgrade` den Umzug schreiben, nie Stores löschen.
const VERSION = 2;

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

/** Speichert Aufnahme und Karte zusammen: entweder beides oder nichts. */
export function saveCapture(capture: Capture, card: SavedCard): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction(["captures", "cards"], "readwrite");
    const cards = tx.objectStore("cards");
    const write = async () => {
      if (!(await cards.getKey(card.cardId))) await cards.put(card);
      await tx.objectStore("captures").put(capture);
    };
    try {
      await Promise.all([write(), tx.done]);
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

/** Trägt den Standort nach. Ein schon vorhandener Standort bleibt unangetastet. */
export function addLocation(id: string, location: Location): Promise<void> {
  return withDb(async (db) => {
    const tx = db.transaction("captures", "readwrite");
    const capture = await tx.store.get(id);
    if (capture && !capture.location) await tx.store.put({ ...capture, location });
    await tx.done;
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

export function getLatestCapture(): Promise<Capture | undefined> {
  return withDb(async (db) => {
    const cursor = await db.transaction("captures").store.index("createdAt").openCursor(null, "prev");
    return cursor?.value;
  });
}
