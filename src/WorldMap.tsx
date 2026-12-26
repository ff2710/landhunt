import { useEffect, useMemo, useRef } from "react";
import { thumbUrl, type Item } from "./collection";
import { countCards, describe } from "./format";
import { clusterPoints, type GeoPoint } from "./geometry";
import { Hint } from "./Hint";
import { Icon } from "./Icon";
import { useWorldMap } from "./useWorldMap";

/** Näher als so viele Pixel: ein Stapel */
const STACK_RADIUS = 52;
/** Ab hier löst Hineinzoomen einen Stapel nicht mehr auf */
const MAX_ZOOM = 16;

type Props = {
  items: Item[];
  liftedId?: string;
  onOpen: (item: Item) => void;
  onOpenStack: (title: string, ids: string[]) => void;
};

/** Wo welche Karte gesammelt wurde. Nahe Karten liegen als Stapel übereinander. */
export function WorldMap({ items, liftedId, onOpen, onOpenStack }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const { loaded, failed, retry } = useWorldMap(container, { center: [10, 30], zoom: 0.6 });

  const points = useMemo(
    () => items.flatMap((item): GeoPoint[] => (item.location ? [{ id: item.id, lat: item.location.lat, lng: item.location.lng }] : [])),
    [items],
  );
  const without = useMemo(() => items.filter((item) => !item.location), [items]);

  const latest = useRef({ items, onOpen, onOpenStack });
  useEffect(() => {
    latest.current = { items, onOpen, onOpenStack };
  });

  // Beim ersten Mal alle Karten ins Bild holen, danach bleibt der Ausschnitt in deiner Hand
  const fitted = useRef(false);
  useEffect(() => {
    if (!loaded || fitted.current || points.length === 0) return;
    fitted.current = true;
    loaded.map.fitBounds(boundsOf(points), { padding: 70, maxZoom: 13, animate: false });
  }, [loaded, points]);

  useEffect(() => {
    if (!loaded) return;
    const { map, lib } = loaded;
    const markers = new Map<string, InstanceType<typeof lib.Marker>>();
    let step: number | null = null;

    const open = (ids: string[]) => {
      const { items, onOpen, onOpenStack } = latest.current;
      const members = points.filter((point) => ids.includes(point.id));
      const first = items.find((item) => item.id === ids[0]);
      if (ids.length === 1) return first && onOpen(first);
      if (map.getZoom() < MAX_ZOOM - 0.5 && clusterPoints(members, MAX_ZOOM, STACK_RADIUS).length > 1) {
        const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
        return map.fitBounds(boundsOf(members), { padding: 80, maxZoom: MAX_ZOOM, animate: !calm });
      }
      const place = items.find((item) => ids.includes(item.id) && item.place)?.place;
      onOpenStack(place ?? "An diesem Ort", ids);
    };

    // Stapel neu bilden, aber nur wenn sich die Zoomstufe spürbar ändert. Das Verschieben macht die Karte selbst.
    const arrange = (force: boolean) => {
      const next = Math.round(map.getZoom() * 2) / 2;
      if (!force && next === step) return;
      step = next;
      const keep = new Set<string>();
      for (const { ids, lat, lng } of clusterPoints(points, next, STACK_RADIUS)) {
        const key = ids.join(" ");
        keep.add(key);
        if (markers.has(key)) continue;
        const item = latest.current.items.find((each) => each.id === ids[0]);
        if (!item) continue;
        const element = createMarker(item, ids.length, () => open(ids));
        markers.set(key, new lib.Marker({ element }).setLngLat([lng, lat]).addTo(map));
      }
      for (const [key, marker] of markers) {
        if (keep.has(key)) continue;
        marker.remove();
        markers.delete(key);
      }
    };
    const onZoom = () => arrange(false);
    arrange(true);
    map.on("zoom", onZoom);
    return () => {
      map.off("zoom", onZoom);
      markers.forEach((marker) => marker.remove());
    };
  }, [loaded, points]);

  useEffect(() => {
    for (const card of container.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])
      card.style.visibility = card.dataset.card === liftedId ? "hidden" : "";
  }, [liftedId]);

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-raised">
      <div ref={container} data-own-touch className="size-full" />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-raised px-8">
          <Hint text="Die Weltkarte braucht Internet. Deine Karten findest du weiter unter „Karten“." action="Noch einmal laden" onAction={retry} />
        </div>
      )}
      {!failed && points.length === 0 && (
        <div className="pointer-events-none absolute inset-x-6 top-6 rounded-[14px] bg-page p-4 text-center text-[15px] leading-snug shadow-lg ring-1 ring-line">
          Noch keine Karte hat einen Standort. Öffne eine Karte und tippe auf „Ort hinzufügen“.
        </div>
      )}
      {without.length > 0 && (
        <button
          type="button"
          onClick={() => onOpenStack("Ohne Ort", without.map((item) => item.id))}
          className="pressable absolute bottom-[calc(var(--safe-bottom)+16px)] left-4 flex h-11 items-center gap-1 rounded-full bg-page pr-3 pl-4 text-[15px] font-semibold shadow-lg ring-1 ring-line"
        >
          {countCards(without.length)} ohne Ort
          <Icon name="chevron" className="size-4" />
        </button>
      )}
    </div>
  );
}

function boundsOf(points: GeoPoint[]): [[number, number], [number, number]] {
  const lng = points.map((point) => point.lng);
  const lat = points.map((point) => point.lat);
  return [
    [Math.min(...lng), Math.min(...lat)],
    [Math.max(...lng), Math.max(...lat)],
  ];
}

/** Die Miniatur auf der Weltkarte. MapLibre verwaltet sie selbst, deshalb ohne React. */
function createMarker(item: Item, count: number, onClick: () => void): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "map-card";
  button.dataset.card = item.id;
  button.setAttribute("aria-label", count > 1 ? `Stapel mit ${countCards(count)}` : describe(item));
  if (count > 1) button.classList.add("map-stack");
  const image = document.createElement("img");
  image.alt = "";
  image.draggable = false;
  thumbUrl(item.id).then((url) => (image.src = url), () => {});
  button.append(image);
  if (count > 1) {
    const badge = document.createElement("span");
    badge.textContent = String(count);
    button.append(badge);
  }
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}
