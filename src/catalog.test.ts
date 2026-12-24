import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPrints } from "./catalog";
import { getList, saveList } from "./db";
import { fetchPrints, type Print } from "./scryfall";

vi.mock("./db", () => ({ getList: vi.fn(), saveList: vi.fn(async () => {}) }));
vi.mock("./scryfall", () => ({ fetchPrints: vi.fn() }));

const old = [{ cardId: "alt" }] as Print[];
const fresh = [{ cardId: "neu" }] as Print[];
const hours = (n: number) => Date.now() - n * 60 * 60 * 1000;

describe("getPrints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchPrints).mockResolvedValue(fresh);
  });

  it("lädt und speichert, wenn nichts da ist", async () => {
    vi.mocked(getList).mockResolvedValue(undefined);
    expect(await getPrints("Swamp", "2015")).toBe(fresh);
    expect(saveList).toHaveBeenCalledWith(expect.objectContaining({ key: "Swamp 2015", prints: fresh }));
  });

  it("fragt innerhalb von 24 Stunden nicht noch einmal", async () => {
    vi.mocked(getList).mockResolvedValue({ key: "Swamp 2015", fetchedAt: hours(23), prints: old });
    expect(await getPrints("Swamp", "2015")).toBe(old);
    expect(fetchPrints).not.toHaveBeenCalled();
  });

  it("zeigt eine alte Liste sofort, auch wenn das Erneuern scheitert", async () => {
    vi.mocked(getList).mockResolvedValue({ key: "Swamp 2015", fetchedAt: hours(25), prints: old });
    vi.mocked(fetchPrints).mockRejectedValue(new Error("kein Netz"));
    expect(await getPrints("Swamp", "2015")).toBe(old);
    expect(fetchPrints).toHaveBeenCalledOnce();
  });
});
