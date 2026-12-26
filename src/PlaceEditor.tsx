import { useEffect, useRef, useState } from "react";
import { Header, TextButton } from "./SheetHeader";
import { changePlace, type Item } from "./collection";
import type { Location } from "./db";
import { ConfirmDiscard } from "./ConfirmDiscard";
import { Hint } from "./Hint";
import { Sheet } from "./Sheet";
import { useWorldMap } from "./useWorldMap";

/** Mitte von Deutschland, wenn noch keine Karte einen Standort hat */
const HOME: [number, number] = [10.4, 51.2];

/** Ortsname und Standort einer Karte. Die Weltkarte wandert unter einer festen Nadel. */
export function PlaceEditor({ item, near, onClosed }: { item: Item; near: Item[]; onClosed: () => void }) {
  const [place, setPlace] = useState(item.place ?? "");
  /** Nur was du hier änderst: neuer Standort oder `null` für entfernt */
  const [change, setChange] = useState<Location | null>();
  const location = change === undefined ? item.location : change;
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  /** Gesichert oder verworfen: Dann geht das Fenster ohne Nachfrage zu */
  const settledRef = useRef(false);
  const dirty = change !== undefined || place.trim() !== (item.place ?? "");
  const container = useRef<HTMLDivElement>(null);
  const [start] = useState(() => {
    const known = item.location ?? near.find((other) => other.location)?.location;
    return { center: known ? ([known.lng, known.lat] as [number, number]) : HOME, zoom: item.location ? 14 : known ? 9 : 4.5 };
  });
  const world = useWorldMap(container, start);

  // Nur echtes Verschieben setzt einen Standort, nicht schon das Öffnen
  const { loaded } = world;
  useEffect(() => {
    if (!loaded) return;
    const { map } = loaded;
    // Zoomen soll die Nadel nicht verschieben
    map.touchZoomRotate.enable({ around: "center" });
    map.scrollZoom.enable({ around: "center" });
    map.doubleClickZoom.disable();
    const update = (event: { originalEvent?: unknown }) => {
      if (!event.originalEvent) return;
      const { lat, lng } = map.getCenter().wrap();
      setChange({ lat, lng, source: "manual" });
    };
    map.on("drag", update);
    return () => void map.off("drag", update);
  }, [loaded]);

  async function save(close: () => void) {
    setFailed(false);
    setSaving(true);
    try {
      await changePlace(item.id, { place: place.trim(), location: change });
      settledRef.current = true;
      close();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <Sheet label="Ort" resting="full" stacked dim adaptive onClosed={onClosed} mayClose={() => {
      if (settledRef.current) return true;
      if (saving) return false;
      if (!dirty) return true;
      setAsking(true);
      return false;
    }}>
      {({ close }) => (
        <>
          <Header
            left={<TextButton onClick={close}>Abbrechen</TextButton>}
            title="Ort"
            right={
              <TextButton strong disabled={saving} onClick={() => void save(close)}>
                Sichern
              </TextButton>
            }
          />
          <form
            className="shrink-0 px-4 pb-3"
            onSubmit={(event) => {
              event.preventDefault();
              (document.activeElement as HTMLElement | null)?.blur();
            }}
          >
            <input
              value={place}
              onChange={(event) => setPlace(event.target.value)}
              onBlur={() => setTimeout(() => window.scrollTo(0, 0), 0)}
              // Ohne das Wort „Ort“: Sonst bietet iOS die eigene Adresse an.
              aria-label="Wo war das?"
              placeholder="Wo war das?"
              name="landhunt-notiz"
              enterKeyHint="done"
              autoComplete="off"
              maxLength={80}
              className="h-11 w-full rounded-[12px] bg-raised px-4 text-[17px] outline-none placeholder:text-secondary"
            />
            {failed && (
              <p role="alert" className="pt-2 text-center text-[15px]">
                Speichern hat nicht geklappt. Versuch es noch einmal.
              </p>
            )}
          </form>
          <div className="relative min-h-0 flex-1 overflow-hidden bg-raised">
            <div ref={container} data-own-touch className="size-full" />
            {world.failed ? (
              <div className="absolute inset-0 flex items-center justify-center bg-raised px-8">
                <Hint text="Die Weltkarte braucht Internet. Den Namen kannst du trotzdem sichern." action="Noch einmal laden" onAction={world.retry} />
              </div>
            ) : (
              <>
                <Pin set={Boolean(location)} />
                <div className="pointer-events-none absolute inset-x-4 bottom-[calc(var(--safe-bottom)+44px)] flex flex-col items-center gap-2">
                  {location ? (
                    <button
                      type="button"
                      onClick={() => setChange(null)}
                      className="pressable pointer-events-auto h-11 rounded-full bg-page px-5 text-[15px] font-semibold text-danger shadow-lg ring-1 ring-line"
                    >
                      Standort entfernen
                    </button>
                  ) : (
                    <p className="rounded-full bg-page px-5 py-3 text-[15px] shadow-lg ring-1 ring-line">Verschieb die Weltkarte unter die Nadel</p>
                  )}
                </div>
              </>
            )}
          </div>
          {asking && (
            <ConfirmDiscard
              onKeep={() => setAsking(false)}
              onDiscard={() => {
                settledRef.current = true;
                close();
              }}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

/** Die Spitze der Nadel zeigt genau auf die Mitte. */
function Pin({ set }: { set: boolean }) {
  return (
    <svg
      viewBox="0 0 32 44"
      aria-hidden
      className={`pointer-events-none absolute bottom-1/2 left-1/2 h-11 -translate-x-1/2 drop-shadow-md transition-opacity ${set ? "" : "opacity-50"}`}
    >
      <path d="M16 43C16 43 30 26 30 15.5A14 14 0 0 0 2 15.5C2 26 16 43 16 43Z" fill="var(--label)" stroke="var(--page)" strokeWidth="2" />
      <circle cx="16" cy="15.5" r="5" fill="var(--page)" />
    </svg>
  );
}
