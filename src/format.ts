import type { Item } from "./collection";

const long = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeStyle: "short" });
const month = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" });
const day = new Intl.DateTimeFormat("de-DE", { dateStyle: "long" });

export const formatMoment = (time: number) => long.format(time);
export const formatMonth = (time: number) => month.format(time);
export const formatDay = (time: number) => day.format(time);

export const countCards = (count: number) => (count === 1 ? "1 Karte" : `${count} Karten`);

/** Überschrift einer Karte: der Ortsname, sonst das Land. */
export const titleOf = (item: Item) => item.place ?? item.card.name;

/** Vorlesetext für eine Miniatur. */
export const describe = (item: Item) =>
  `${item.card.name}${item.place ? `, ${item.place}` : ""}, ${formatDay(item.createdAt)}`;

/** Dateiname ohne Leer- und Sonderzeichen, etwa „landhunt-swamp-2026-12-24“. */
export function fileName(item: Item, suffix = ""): string {
  const date = new Date(item.createdAt);
  const pad = (n: number) => String(n).padStart(2, "0");
  const parts = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())];
  return `landhunt-${item.card.name.toLowerCase()}-${parts.join("-")}${suffix}`;
}
