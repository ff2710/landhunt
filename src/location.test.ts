import { afterEach, describe, expect, it, vi } from "vitest";
import { belongsToCapture, locate } from "./location";

describe("belongsToCapture", () => {
  const capturedAt = Date.UTC(2026, 11, 24, 17, 0);

  it("nimmt einen Standort kurz nach der Aufnahme", () => {
    expect(belongsToCapture(capturedAt, capturedAt + 20_000)).toBe(true);
  });

  it("verwirft einen Standort, der erst viel später kommt", () => {
    expect(belongsToCapture(capturedAt, capturedAt + 60 * 60_000)).toBe(false);
  });
});

describe("locate", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("liefert den Standort und fragt nach einer Ablehnung nicht noch einmal", async () => {
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });

    getCurrentPosition.mockImplementationOnce((ok) =>
      ok({ coords: { latitude: 51.5, longitude: 9.9, accuracy: 12 } }),
    );
    expect(await locate(Date.now())).toEqual({ lat: 51.5, lng: 9.9, accuracy: 12, source: "gps" });

    getCurrentPosition.mockImplementationOnce((_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1 }));
    expect(await locate(Date.now())).toBeNull();
    expect(await locate(Date.now())).toBeNull();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });
});
