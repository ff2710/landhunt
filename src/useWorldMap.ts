import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

type Lib = typeof import("./maplibre");
export type Loaded = { map: import("./maplibre").WorldMap; lib: Lib };

const light = matchMedia("(prefers-color-scheme: light)");
function subscribe(listener: () => void) {
  light.addEventListener("change", listener);
  return () => light.removeEventListener("change", listener);
}

/** Baut eine Weltkarte in `container`. Wechselt das iPhone Hell und Dunkel, entsteht sie an derselben Stelle neu. */
export function useWorldMap(container: RefObject<HTMLElement | null>, start: { center: [number, number]; zoom: number }) {
  const isLight = useSyncExternalStore(subscribe, () => light.matches);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const place = useRef(start);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let cancelled = false;
    let map: Loaded["map"] | undefined;
    setFailed(false);
    (async () => {
      const lib = await import("./maplibre");
      if (cancelled) return;
      const created = await lib.createMap(element, { dark: !isLight, ...place.current });
      if (cancelled) return created.remove();
      map = created;
      created.on("moveend", () => {
        const { lng, lat } = created.getCenter();
        place.current = { center: [lng, lat], zoom: created.getZoom() };
      });
      setLoaded({ map: created, lib });
    })().catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      setLoaded(null);
      map?.remove();
    };
  }, [container, isLight, attempt]);

  return { loaded, failed, retry: () => setAttempt((n) => n + 1) };
}
