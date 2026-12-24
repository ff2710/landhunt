import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPrints, groupBySet, searchSets, searchUrl, toPrints } from "./scryfall";

const card = (over: Record<string, unknown> = {}) => ({
  id: "abc",
  name: "Swamp",
  set: "tst",
  set_name: "Test Set",
  collector_number: "1",
  artist: "Jemand",
  frame: "2015",
  border_color: "black",
  released_at: "2020-05-01",
  image_status: "highres_scan",
  ...over,
});

describe("searchUrl", () => {
  it("fragt nach dem genauen Namen und Rahmen, ohne Karten mit anderem Fenster", () => {
    const query = new URL(searchUrl("Swamp", "1997")).searchParams.get("q");
    expect(query).toContain('!"Swamp"');
    expect(query).toContain("frame:1997");
    for (const part of ["-is:full", "-is:extendedart", "-is:showcase", "-border:borderless"]) {
      expect(query).toContain(part);
    }
  });
});

describe("toPrints", () => {
  it("lässt unbekannte Rahmen und unscharfe Scans weg", () => {
    const prints = toPrints([card(), card({ frame: "future" }), card({ image_status: "lowres" })]);
    expect(prints).toHaveLength(1);
    expect(prints[0]).toMatchObject({ cardId: "abc", setName: "Test Set", whiteBorder: false });
  });
});

describe("groupBySet", () => {
  it("behält die Reihenfolge der Sets, sortiert Nummern und trennt nach Rand", () => {
    const groups = groupBySet(
      toPrints([
        card({ id: "a", set: "neu", collector_number: "10" }),
        card({ id: "b", set: "neu", collector_number: "9" }),
        card({ id: "c", set: "alt", border_color: "white" }),
        card({ id: "d", set: "alt" }),
      ]),
    );
    expect(groups.map((g) => [g.set, g.whiteBorder])).toEqual([["neu", false], ["alt", true], ["alt", false]]);
    expect(groups[0].prints.map((p) => p.collectorNumber)).toEqual(["9", "10"]);
  });
});

describe("searchSets", () => {
  const groups = groupBySet(
    toPrints([
      card({ set: "ltr", set_name: "The Lord of the Rings: Tales of Middle-earth", released_at: "2023-06-23" }),
      card({ set: "usg", set_name: "Urza's Saga", released_at: "1998-10-12" }),
    ]),
  );
  it.each([
    ["urzas", ["usg"]],
    ["RINGS lord", ["ltr"]],
    ["1998", ["usg"]],
    ["ltr", ["ltr"]],
    ["", ["ltr", "usg"]],
    ["xyz", []],
  ])("findet mit „%s“ %j", (text, sets) => {
    expect(searchSets(groups, text).map((g) => g.set)).toEqual(sets);
  });
});

describe("fetchPrints", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lädt alle Seiten nacheinander mit mindestens 100 ms Pause", async () => {
    const times: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      times.push(performance.now());
      const second = url === "https://api.scryfall.com/seite2";
      const page = second
        ? { data: [card({ id: "b" })] }
        : { data: [card({ id: "a" })], next_page: "https://api.scryfall.com/seite2" };
      return new Response(JSON.stringify(page));
    });
    expect((await fetchPrints("Swamp", "2015")).map((p) => p.cardId)).toEqual(["a", "b"]);
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(98);
  });
});
