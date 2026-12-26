import { getCapture, getCard, listCollection, saveCapture, type CaptureInfo, type CardInfo, type SavedCard } from "./db";
import { FRAMES } from "./frames";
import { finishRemoval } from "./collection";
import { readZip, writeZip, type ZipEntry } from "./zip";

const CONTENTS = "landhunt.json";
const FORMAT = "landhunt-sicherung";
const VERSION = 1;

type Contents = { format: string; version: number; createdAt: number; captures: CaptureInfo[]; cards: CardInfo[] };

const photoName = (id: string) => `fotos/${id}.jpg`;
const cardName = (cardId: string) => `karten/${cardId}.png`;

/** Die ganze Sammlung als eine ZIP-Datei: Kamerabilder, Kartenbilder und alle Angaben. */
export async function createBackup(onProgress: (share: number) => void): Promise<Blob> {
  await finishRemoval(); // was gerade gelöscht wurde, gehört nicht mehr hinein
  const { captures } = await listCollection(); // vom Gerät, nicht aus der Anzeige: Die Sicherung muss vollständig sein
  const contents: Contents = { format: FORMAT, version: VERSION, createdAt: Date.now(), captures: [], cards: [] };
  const files: ZipEntry[] = [];
  const cards = new Map<string, SavedCard>();
  for (const { id } of captures) {
    const capture = await getCapture(id);
    const card = capture && (cards.get(capture.cardId) ?? (await getCard(capture.cardId)));
    if (!capture || !card) throw new Error("Eine Karte lässt sich nicht lesen.");
    cards.set(card.cardId, card);
    const { photo, ...info } = capture;
    contents.captures.push(info);
    files.push({ name: photoName(id), data: photo });
  }
  for (const { image, ...info } of cards.values()) {
    contents.cards.push(info);
    files.push({ name: cardName(info.cardId), data: image });
  }
  const json = new Blob([JSON.stringify(contents, null, 1)], { type: "application/json" });
  const all = [{ name: CONTENTS, data: json }, ...files];
  return writeZip(all, (done) => onProgress(done / all.length));
}

const within = (value: unknown, min: number, max: number) => typeof value === "number" && value >= min && value <= max;
const isText = (value: unknown): value is string => typeof value === "string";
const isId = (value: unknown): value is string => isText(value) && /^[\w-]{8,64}$/.test(value);

/** Prüft den Inhalt, bevor irgendetwas gespeichert wird. */
export function parseContents(text: string): Contents {
  const unreadable = () => new Error("Das ist keine Sicherung von Landhunt.");
  let data: Contents;
  try {
    data = JSON.parse(text) as Contents;
  } catch {
    throw unreadable();
  }
  if (data?.format !== FORMAT || !Array.isArray(data.captures) || !Array.isArray(data.cards)) throw unreadable();
  if (!(data.version <= VERSION))
    throw new Error("Die Sicherung stammt aus einer neueren Version. Schließ Landhunt und öffne es neu.");
  const cards = data.cards
    .filter(
      (card) =>
        isId(card?.cardId) && Object.hasOwn(FRAMES, card.frame) &&
        [card.name, card.set, card.setName, card.collectorNumber, card.artist].every(isText),
    )
    .map(({ cardId, name, set, setName, collectorNumber, artist, frame }) => ({
      cardId, name, set, setName, collectorNumber, artist, frame,
    }));
  const known = new Set(cards.map((card) => card.cardId));
  const captures = data.captures
    .filter((capture) => {
      const { id, createdAt, photoSize: size, cardRect: rect, cardId } = capture ?? {};
      return (
        isId(id) && within(createdAt, 0, 4e12) && known.has(cardId) &&
        [size?.w, size?.h, rect?.w, rect?.h].every((side) => within(side, 1, 1e5)) &&
        [rect?.x, rect?.y].every((edge) => within(edge, -1e5, 1e5))
      );
    })
    .map(({ id, createdAt, photoSize, cardRect, cardId, place, location, locationRemoved }) => ({
      id, createdAt, photoSize, cardRect, cardId,
      ...(isText(place) && place && { place }),
      ...(location && within(location.lat, -90, 90) && within(location.lng, -180, 180) && { location }),
      ...(locationRemoved === true && { locationRemoved }),
    }));
  return { ...data, cards, captures };
}

export type RestoreResult = { added: number; known: number; broken: number };

/** Liest eine Sicherung ein. Was schon da ist, bleibt unverändert, gelöscht wird nie etwas. */
export async function restoreBackup(file: Blob, onProgress: (share: number) => void): Promise<RestoreResult> {
  await finishRemoval(); // sonst gälten gerade gelöschte Karten als „schon da“ und verschwänden danach
  const files = await readZip(file);
  const contentsFile = await files.get(CONTENTS)?.();
  if (!contentsFile) throw new Error("Das ist keine Sicherung von Landhunt.");
  const text = await contentsFile.text();
  const { captures, cards } = parseContents(text);
  const total = (JSON.parse(text) as Contents).captures.length;
  const result: RestoreResult = { added: 0, known: 0, broken: total - captures.length };
  const byId = new Map(cards.map((card) => [card.cardId, card]));
  for (const [index, info] of captures.entries()) {
    try {
      const photo = await files.get(photoName(info.id))?.("image/jpeg");
      const image = await files.get(cardName(info.cardId))?.("image/png");
      if (!photo || !image) throw new Error("fehlt");
      const added = await saveCapture({ ...info, photo }, { ...byId.get(info.cardId)!, image });
      result[added ? "added" : "known"]++;
    } catch (error) {
      if (error instanceof DOMException && error.name === "QuotaExceededError") throw error;
      result.broken++;
    }
    onProgress((index + 1) / captures.length);
  }
  return result;
}
