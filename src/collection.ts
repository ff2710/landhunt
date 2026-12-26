// Die Sammlung im Speicher: Angaben zu allen Aufnahmen, ohne die großen Bilder. Alle Ansichten lesen hier.
import { useSyncExternalStore } from "react";
import { makeThumbnail, releaseCanvas, renderCapture } from "./card";
import {
  deleteCaptures,
  getCapture,
  getCard,
  getThumb,
  listCollection,
  saveThumb,
  updatePlace,
  type CaptureInfo,
  type CardInfo,
  type Location,
  type PlaceChange,
} from "./db";

export type Item = CaptureInfo & { card: CardInfo };
export type CollectionState = {
  /** Neueste zuerst, `null` solange geladen wird. Zum Löschen vorgemerkte fehlen hier schon. */
  items: Item[] | null;
  failed: boolean;
  /** Gerade gelöscht, lässt sich noch zurückholen */
  removed: Item[];
};

let state: CollectionState = { items: null, failed: false, removed: [] };
const listeners = new Set<() => void>();

function update(patch: Partial<CollectionState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

const sorted = (items: Item[]) => [...items].sort((a, b) => b.createdAt - a.createdAt);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useCollection = () => useSyncExternalStore(subscribe, () => state);

const goneIds = () => [...deleting, ...state.removed.map(({ id }) => id)];

export async function loadCollection() {
  const before = goneIds();
  try {
    const { captures, cards } = await listCollection();
    const byId = new Map(cards.map((card) => [card.cardId, card]));
    const hidden = new Set([...before, ...goneIds()]);
    const items = captures.flatMap((capture) => {
      const card = byId.get(capture.cardId);
      return card && !hidden.has(capture.id) ? [{ ...capture, card }] : [];
    });
    update({ items, failed: false });
  } catch {
    update({ failed: true });
  }
}

export function addItem(item: Item) {
  if (!state.items) return void loadCollection(); // sonst sähe diese eine Karte wie die ganze Sammlung aus
  update({ items: sorted([item, ...state.items.filter(({ id }) => id !== item.id)]) });
}

/** Trägt einen nachgekommenen Standort auch in der Anzeige nach. */
export function showLocation(id: string, location: Location) {
  update({ items: state.items && state.items.map((item) => (item.id === id ? { ...item, location } : item)) });
}

export async function changePlace(id: string, change: PlaceChange) {
  const saved = await updatePlace(id, change);
  if (!saved) throw new Error("Die Karte ist nicht mehr da.");
  const { place, location } = saved;
  update({ items: state.items && state.items.map((item) => (item.id === id ? { ...item, place, location } : item)) });
}

/** So lange lässt sich Löschen rückgängig machen. */
const UNDO_MS = 6000;
/** Werden gerade vom Gerät gelöscht */
const deleting = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Nimmt Aufnahmen aus der Sammlung. Vom Gerät verschwinden sie erst, wenn die Zeit für „Rückgängig“ um ist. */
export function removeItems(ids: string[]) {
  clearTimeout(timer);
  const gone = new Set(ids);
  const items = state.items ?? [];
  update({
    items: items.filter(({ id }) => !gone.has(id)),
    // Kurz nacheinander Gelöschtes kommt gemeinsam zurück
    removed: [...state.removed, ...items.filter(({ id }) => gone.has(id))],
  });
  timer = setTimeout(() => void finishRemoval(), UNDO_MS);
}

export function undoRemoval() {
  clearTimeout(timer);
  update({ items: sorted([...(state.items ?? []), ...state.removed]), removed: [] });
}

/** Löscht Vorgemerktes jetzt endgültig. */
export async function finishRemoval() {
  clearTimeout(timer);
  const { removed } = state;
  if (removed.length === 0) return;
  update({ removed: [] });
  const ids = removed.map(({ id }) => id);
  ids.forEach((id) => deleting.add(id));
  try {
    await deleteCaptures(ids);
    ids.forEach(forgetThumb);
  } catch {
    update({ items: sorted([...(state.items ?? []), ...removed]) }); // nicht gelöscht, also wieder zeigen
  } finally {
    ids.forEach((id) => deleting.delete(id));
  }
}

// Wer die App verlässt, meint es ernst. Sonst wären die Karten beim nächsten Start wieder da.
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void finishRemoval());

// --- Bilder rechnen: immer nur eines gleichzeitig, sonst geht iOS der Speicher aus ---

type Job = { urgent: boolean; run: () => Promise<void> };
const jobs: Job[] = [];
let working = false;

async function work() {
  if (working) return;
  working = true;
  // Was gerade jemand sehen oder teilen will, kommt vor den Vorschaubildern.
  for (let job; (job = jobs.find(({ urgent }) => urgent) ?? jobs[0]); ) {
    jobs.splice(jobs.indexOf(job), 1);
    await job.run();
  }
  working = false;
}

type RenderOptions = { urgent?: boolean; /** bricht ab, bevor die Arbeit beginnt */ skip?: () => boolean };

/** Rechnet die fertige Karte in voller Größe. */
export function renderItem(id: string, { urgent = true, skip }: RenderOptions = {}): Promise<HTMLCanvasElement | null> {
  return new Promise((resolve, reject) => {
    const run = async () => {
      try {
        if (skip?.()) return resolve(null);
        const capture = await getCapture(id);
        const card = capture && (await getCard(capture.cardId));
        if (!capture || !card) throw new Error("Die Karte ist nicht mehr da.");
        resolve(await renderCapture(capture, card));
      } catch (error) {
        reject(error);
      }
    };
    jobs.push({ urgent, run });
    void work();
  });
}

const thumbs = new Map<string, Promise<string>>();

/** Adresse des Vorschaubilds. Fehlt es noch, wird es einmal gerechnet und gespeichert. */
export function thumbUrl(id: string): Promise<string> {
  let url = thumbs.get(id);
  if (!url) {
    url = (async () => {
      let image = await getThumb(id);
      if (!image) {
        const canvas = await renderItem(id, { urgent: false });
        if (!canvas) throw new Error("abgebrochen");
        image = await makeThumbnail(canvas).finally(() => releaseCanvas(canvas));
        await saveThumb({ id, image }).catch(() => {}); // dann eben beim nächsten Mal wieder rechnen
      }
      return URL.createObjectURL(image);
    })();
    thumbs.set(id, url);
    url.catch(() => thumbs.delete(id));
  }
  return url;
}

/** Legt ein schon fertiges Vorschaubild ab. */
export function putThumb(id: string, image: Blob) {
  thumbs.set(id, Promise.resolve(URL.createObjectURL(image)));
  void saveThumb({ id, image }).catch(() => {});
}

function forgetThumb(id: string) {
  thumbs.get(id)?.then(URL.revokeObjectURL, () => {});
  thumbs.delete(id);
}
