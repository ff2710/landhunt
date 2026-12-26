import { useSyncExternalStore } from "react";

const KEY = "landhunt-einstellungen";

export type Settings = {
  /** Beim Behalten den Standort speichern */
  rememberLocation: boolean;
  /** Rand für den Druckdienst */
  bleedMm: number;
  lastBackup?: number;
};

const DEFAULTS: Settings = { rememberLocation: true, bleedMm: 3 };

/** Liest gespeicherte Einstellungen. Unbrauchbare Werte werden durch die Vorgabe ersetzt. */
export function parseSettings(text: string | null): Settings {
  try {
    const stored = JSON.parse(text ?? "{}") as Partial<Settings> | null;
    const { rememberLocation, bleedMm, lastBackup } = stored ?? {};
    return {
      rememberLocation: typeof rememberLocation === "boolean" ? rememberLocation : DEFAULTS.rememberLocation,
      bleedMm: typeof bleedMm === "number" && bleedMm >= 0 && bleedMm <= 5 ? bleedMm : DEFAULTS.bleedMm,
      ...(typeof lastBackup === "number" && { lastBackup }),
    };
  } catch {
    return DEFAULTS;
  }
}

function load(): Settings {
  try {
    return parseSettings(localStorage.getItem(KEY));
  } catch {
    return DEFAULTS; // Speicher gesperrt oder nicht vorhanden
  }
}

let settings = load();
const listeners = new Set<() => void>();

export const readSettings = () => settings;

export function changeSettings(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // gilt dann nur bis zum Schließen der App
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useSettings = () => useSyncExternalStore(subscribe, readSettings);
