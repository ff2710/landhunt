import { getList, saveList } from "./db";
import type { FrameId } from "./frames";
import { fetchPrints, type Land, type Print } from "./scryfall";

const MAX_AGE_MS = 24 * 60 * 60 * 1000;

async function refresh(key: string, land: Land, frame: FrameId): Promise<Print[]> {
  const prints = await fetchPrints(land, frame);
  void saveList({ key, fetchedAt: Date.now(), prints }).catch(() => {});
  return prints;
}

/**
 * Alle Drucke eines Lands in einem Rahmen. Eine gespeicherte Liste kommt sofort. Ist sie älter als ein
 * Tag, wird sie nebenher für das nächste Mal erneuert.
 */
export async function getPrints(land: Land, frame: FrameId): Promise<Print[]> {
  const key = `${land} ${frame}`;
  const stored = await getList(key).catch(() => undefined);
  if (!stored) return refresh(key, land, frame);
  if (Date.now() - stored.fetchedAt > MAX_AGE_MS) void refresh(key, land, frame).catch(() => {});
  return stored.prints;
}
