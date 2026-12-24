import type { CardInfo } from "./db";
import { FRAMES, type FrameId } from "./frames";

export const LANDS = ["Plains", "Island", "Swamp", "Mountain", "Forest"] as const;
export type Land = (typeof LANDS)[number];

/** Ein Druck in der Auswahl. */
export type Print = CardInfo & { released: string; whiteBorder: boolean };
export type SetGroup = { set: string; setName: string; year: string; whiteBorder: boolean; prints: Print[] };

/** Was wir aus der Antwort von Scryfall brauchen. */
type ApiCard = {
  id: string;
  name: string;
  set: string;
  set_name: string;
  collector_number: string;
  artist?: string;
  frame: string;
  border_color: string;
  released_at: string;
  image_status: string;
};
type ApiPage = { data: ApiCard[]; next_page?: string };

export const imageUrl = (cardId: string, format: "png" | "small") =>
  `https://cards.scryfall.io/${format}/front/${cardId[0]}/${cardId[1]}/${cardId}.${format === "png" ? "png" : "jpg"}`;

export function searchUrl(land: Land, frame: FrameId): string {
  // Full-Art, randlose, breite und Showcase-Karten haben ein anders geformtes Fenster.
  const query =
    `!"${land}" t:basic game:paper lang:en frame:${frame} ` +
    "-is:full -is:extendedart -is:showcase -border:borderless";
  const params = new URLSearchParams({ q: query, unique: "prints", order: "released", dir: "desc" });
  return `https://api.scryfall.com/cards/search?${params}`;
}

/** Nur Karten, deren Rahmen wir kennen und deren Scan scharf ist. */
export function toPrints(cards: ApiCard[]): Print[] {
  return cards
    .filter((card) => card.frame in FRAMES && card.image_status === "highres_scan")
    .map((card) => ({
      cardId: card.id,
      name: card.name,
      set: card.set,
      setName: card.set_name,
      collectorNumber: card.collector_number,
      artist: card.artist ?? "unbekannt",
      frame: card.frame as FrameId,
      released: card.released_at,
      whiteBorder: card.border_color === "white",
    }));
}

/** Fasst Drucke nach Set zusammen, Reihenfolge der Sets bleibt (neueste zuerst). */
export function groupBySet(prints: Print[]): SetGroup[] {
  const groups = new Map<string, SetGroup>();
  for (const print of prints) {
    const { set, setName, released, whiteBorder } = print;
    const key = `${set} ${whiteBorder}`; // 8. und 9. Edition gibt es mit weißem und schwarzem Rand
    const group = groups.get(key);
    if (group) group.prints.push(print);
    else groups.set(key, { set, setName, year: released.slice(0, 4), whiteBorder, prints: [print] });
  }
  for (const { prints: list } of groups.values()) {
    list.sort((a, b) => a.collectorNumber.localeCompare(b.collectorNumber, "en", { numeric: true }));
  }
  return [...groups.values()];
}

const simplify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’:,.-]/g, "")
    .toLowerCase();

/** Sucht in Setname, Kürzel und Jahr. Alle Wörter müssen vorkommen. */
export function searchSets(groups: SetGroup[], text: string): SetGroup[] {
  const words = simplify(text).split(/\s+/).filter(Boolean);
  return groups.filter((group) => {
    const haystack = simplify(`${group.setName} ${group.set} ${group.year}`);
    return words.every((word) => haystack.includes(word));
  });
}

const PAUSE_MS = 100;
let queue: Promise<unknown> = Promise.resolve();

/** Eine Anfrage nach der anderen, dazwischen 100 ms Pause. So verlangt es Scryfall. */
function askApi(url: string): Promise<ApiPage> {
  const answer = queue.then(async () => {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Scryfall antwortet mit ${response.status}.`);
    return (await response.json()) as ApiPage;
  });
  queue = answer.catch(() => {}).then(() => new Promise((resolve) => setTimeout(resolve, PAUSE_MS)));
  return answer;
}

export async function fetchPrints(land: Land, frame: FrameId): Promise<Print[]> {
  const cards: ApiCard[] = [];
  let url: string | undefined = searchUrl(land, frame);
  while (url) {
    const page: ApiPage = await askApi(url);
    cards.push(...page.data);
    url = page.next_page;
  }
  return toPrints(cards);
}

/** Sets, deren Symbol bei Scryfall unter einem anderen Namen liegt. */
const SYMBOL_NAMES: Record<string, string> = {
  cst: "csp", dvd: "ddc", evg: "dd1", g17: "star", gk1: "grn", gk2: "rna", gvl: "ddd", itp: "x2ps",
  jvc: "dd2", pal00: "parl2", pal01: "parl2", pal02: "parl", pal03: "parl", pal04: "parl", pal05: "parl",
  pal06: "parl", pal99: "usg", palp: "papac", pdgm: "dgm", pelp: "peuro", pf19: "star", pf20: "star",
  pgpx: "star", plst: "planeswalker", ppp1: "star", prw2: "rna", prwk: "grn", pss2: "star", pss3: "star",
  rqs: "default", sld: "star", sum: "psum",
};
export const symbolUrl = (set: string) => `https://svgs.scryfall.io/sets/${SYMBOL_NAMES[set] ?? set}.svg`;
