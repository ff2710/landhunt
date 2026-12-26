import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { releaseCanvas, toBlob } from "./card";
import { findSmallCard, focusSmallCard, useThumb } from "./CardGrid";
import { renderItem, type Item } from "./collection";
import { describe, fileName, formatMoment, titleOf } from "./format";
import { Icon, type IconName } from "./Icon";
import { CanvasSlot } from "./LiveCard";
import { shareFiles } from "./share";

const FLY_MS = 420;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const EDGE = 24;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = {
  items: Item[];
  id: string;
  onChange: (id: string) => void;
  /** Ein anderes Fenster liegt darüber */
  covered: boolean;
  onClosed: () => void;
  onEditPlace: (item: Item) => void;
  onExport: (item: Item) => void;
  onDelete: (item: Item) => void;
};

/** Eine Karte groß. Wischen blättert, Ziehen nach unten oder vom linken Rand legt sie zurück. */
export function CardViewer({ items, id, covered, onChange, onClosed, onEditPlace, onExport, onDelete }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const chromeRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const index = Math.max(0, items.findIndex((item) => item.id === id));
  const item = items[index];
  const [file, setFile] = useState<{ id: string; blob: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const closing = useRef(false);
  const lastId = useRef(id);

  useLayoutEffect(() => {
    lastId.current = id;
  });

  const activeCard = () => pagerRef.current?.querySelector<HTMLElement>('[data-active="true"]') ?? null;

  // Gelöscht oder neu geöffnet: ohne Bewegung an die richtige Stelle blättern
  useLayoutEffect(() => {
    const pager = pagerRef.current;
    if (pager && Math.round(pager.scrollLeft / pager.clientWidth) !== index) pager.scrollLeft = index * pager.clientWidth;
  }, [index, items.length]);

  // Die Karte wächst aus ihrem Platz im Raster heraus
  useLayoutEffect(() => {
    const card = activeCard();
    const from = findSmallCard(id);
    rootRef.current?.focus({ preventScroll: true });
    if (card && from && !calm()) card.animate([{ transform: toRect(card, from) }, { transform: "none" }], { duration: FLY_MS, easing: EASE });
    // Der Fokus geht an die zuletzt gezeigte Karte, sobald die Seite darunter wieder bedienbar ist
    return () => void requestAnimationFrame(() => focusSmallCard(lastId.current));
    // eslint-disable-next-line -- nur beim Öffnen
  }, []);

  // Bleibt über alle Renderings gleich, sonst risse eine laufende Geste ab
  const onClosedRef = useRef(onClosed);
  useLayoutEffect(() => {
    onClosedRef.current = onClosed;
  });
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const card = activeCard();
    const target = card?.dataset.cardId ? findSmallCard(card.dataset.cardId) : null;
    const options = { duration: calm() ? 200 : FLY_MS, easing: EASE, fill: "forwards" } as const;
    chromeRef.current?.setAttribute("inert", ""); // ein schneller zweiter Tipp soll nichts mehr löschen
    chromeRef.current?.animate({ opacity: 0 }, { ...options, duration: 150 });
    backdropRef.current?.animate({ opacity: 0 }, options);
    if (card) {
      if (target && !calm()) card.animate({ transform: toRect(card, target) }, options);
      else card.animate({ opacity: 0 }, { ...options, duration: 200 });
    }
    setTimeout(() => onClosedRef.current(), options.duration);
  }, []);

  // Karte mit dem Finger zurücklegen
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let from: { x: number; y: number; edge: boolean } | null = null;
    let dragging = false;
    let last = { time: 0, distance: 0, speed: 0 };

    const start = (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0];
      from = event.touches.length === 1 && !closing.current ? { x, y, edge: x < EDGE } : null;
    };
    const move = (event: TouchEvent) => {
      const card = activeCard();
      if (!from || !card) return;
      const dx = event.touches[0].clientX - from.x;
      const dy = event.touches[0].clientY - from.y;
      if (!dragging) {
        const back = from.edge ? dx > 0 : dy > Math.abs(dx);
        if (!back || !event.cancelable) {
          if (dx || dy) from = null;
          return;
        }
        dragging = true;
        last = { time: event.timeStamp, distance: 0, speed: 0 };
      }
      event.preventDefault();
      const distance = from.edge ? Math.max(0, dx) : Math.max(0, dy);
      const elapsed = event.timeStamp - last.time;
      if (elapsed > 0) last = { time: event.timeStamp, distance, speed: 0.6 * ((distance - last.distance) / elapsed) + 0.4 * last.speed };
      const share = Math.min(1, distance / 400);
      card.style.transform = `translate(${dx}px, ${dy}px) scale(${1 - share * 0.35})`;
      backdropRef.current!.style.opacity = String(1 - share * 0.8);
      chromeRef.current!.style.opacity = String(Math.max(0, 1 - share * 4));
    };
    const end = (event: TouchEvent) => {
      from = null;
      if (!dragging) return;
      dragging = false;
      const speed = event.timeStamp - last.time > 80 ? 0 : last.speed;
      if (event.type === "touchend" && last.distance + speed * 180 > 110) return close();
      const card = activeCard();
      for (const element of [card, backdropRef.current, chromeRef.current]) {
        if (!element) continue;
        const { transform, opacity } = getComputedStyle(element);
        element.style.transform = "";
        element.style.opacity = "";
        element.animate([{ transform, opacity }, { transform: "none", opacity: 1 }], { duration: 300, easing: EASE });
      }
    };
    root.addEventListener("touchstart", start, { passive: true });
    root.addEventListener("touchmove", move, { passive: false });
    root.addEventListener("touchend", end);
    root.addEventListener("touchcancel", end);
    return () => {
      root.removeEventListener("touchstart", start);
      root.removeEventListener("touchmove", move);
      root.removeEventListener("touchend", end);
      root.removeEventListener("touchcancel", end);
    };
  }, [close]);

  // Bild fürs Teilen vorab erzeugen: iOS öffnet das Menü nur direkt beim Antippen.
  const onRendered = useCallback((renderedId: string, canvas: HTMLCanvasElement) => {
    toBlob(canvas, "image/png").then(
      (blob) => setFile({ id: renderedId, blob }),
      () => {},
    );
  }, []);

  // Nach dem Löschen liegt schon die nächste Karte da. Ein Doppeltipp soll sie nicht mitnehmen.
  // Es zählt der Moment des Tipps, nicht der seiner Verarbeitung: Die kann sich verspäten.
  const removedAt = useRef(-Infinity);
  function remove(event: MouseEvent) {
    if (event.timeStamp - removedAt.current < 500) return;
    removedAt.current = event.timeStamp;
    onDelete(item);
  }

  function turn(step: number) {
    const next = items[index + step];
    if (next) onChange(next.id);
  }

  if (!item) return null;
  const ready = file?.id === item.id ? file.blob : null;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={describe(item)}
      tabIndex={-1}
      inert={covered}
      data-theme="dark"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
        if (event.key === "ArrowRight") turn(1);
        if (event.key === "ArrowLeft") turn(-1);
      }}
      className="fixed inset-0 z-20 isolate overflow-hidden text-label outline-none"
    >
      <div ref={backdropRef} className="fade-in absolute inset-0 bg-black" />
      <div ref={chromeRef} className="fade-in pointer-events-none absolute inset-0 z-10 flex flex-col justify-between *:pointer-events-auto">
        <div className="flex h-[calc(var(--safe-top)+52px)] items-end justify-between px-2 pb-1">
          <button type="button" aria-label="Zurück" onClick={close} className="pressable flex size-11 items-center justify-center">
            <Icon name="back" />
          </button>
          {items.length > 1 && (
            <p className="flex h-11 items-center px-3 text-[15px] text-secondary tabular-nums">
              {index + 1} von {items.length}
            </p>
          )}
        </div>
        <div className="mx-auto w-full max-w-md pb-[calc(var(--safe-bottom)+4px)]">
          <div className="px-6 pb-2 text-center">
            <p className="line-clamp-2 text-[17px] leading-snug font-semibold text-balance">{titleOf(item)}</p>
            <p className="text-[13px] text-secondary">{formatMoment(item.createdAt)}</p>
            <p className="mt-1.5 truncate text-[13px] text-secondary">
              {item.place && `${item.card.name} · `}
              {item.card.setName} {item.card.collectorNumber}
            </p>
            <p role={failed ? "alert" : undefined} className="text-[13px] leading-snug text-balance text-secondary">
              {failed
                ? "Teilen hat nicht geklappt. Versuch es noch einmal."
                : `Foto: eigene Aufnahme, Originalkarte illustriert von ${item.card.artist}`}
            </p>
          </div>
          <div className="flex justify-around px-2">
            <Tool
              icon="share"
              label="Teilen"
              disabled={!ready}
              onClick={() => {
                setFailed(false);
                if (ready) shareFiles([{ blob: ready, name: `${fileName(item)}.png` }]).catch(() => setFailed(true));
              }}
            />
            <Tool icon="pin" label={item.place || item.location ? "Ort ändern" : "Ort hinzufügen"} onClick={() => onEditPlace(item)} />
            <Tool icon="export" label="Exportieren" onClick={() => onExport(item)} />
            <Tool icon="trash" label="Löschen" onClick={remove} />
          </div>
        </div>
      </div>

      <div
        ref={pagerRef}
        onScroll={(event) => {
          if (closing.current) return;
          const { scrollLeft, clientWidth } = event.currentTarget;
          const now = items[Math.round(scrollLeft / clientWidth)];
          if (now && now.id !== id) {
            setFailed(false);
            onChange(now.id);
          }
        }}
        className="pager absolute inset-0 flex overflow-x-auto overflow-y-hidden"
      >
        {items.map((each, i) => (
          <Slide key={each.id} item={each} active={i === index} near={Math.abs(i - index) <= 1} onRendered={onRendered} />
        ))}
      </div>
    </div>
  );
}

/** Verschiebung, die `card` genau auf `rect` legt. Ausgangspunkt ist die Lage ohne laufende Bewegung. */
function toRect(card: HTMLElement, rect: DOMRect): string {
  const box = card.parentElement!.getBoundingClientRect();
  const x = rect.left + rect.width / 2 - (box.left + box.width / 2);
  const y = rect.top + rect.height / 2 - (box.top + box.height / 2);
  return `translate(${x}px, ${y}px) scale(${rect.width / box.width})`;
}

function Tool(props: { icon: IconName; label: string; disabled?: boolean; onClick: (event: MouseEvent) => void }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className="pressable flex min-h-[52px] min-w-[76px] flex-col items-center justify-center gap-0.5 text-[12px] whitespace-nowrap disabled:opacity-40"
    >
      <Icon name={props.icon} />
      {props.label}
    </button>
  );
}

type SlideProps = {
  item: Item;
  active: boolean;
  near: boolean;
  onRendered: (id: string, canvas: HTMLCanvasElement) => void;
};

/** Eine Seite beim Blättern. Nur die sichtbare Karte und ihre Nachbarn werden in voller Größe gerechnet. */
function Slide({ item, active, near, onRendered }: SlideProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const { id } = item;
  const thumb = useThumb(near ? id : undefined);

  useEffect(() => {
    if (!near) return;
    let gone = false;
    let mine: HTMLCanvasElement | null = null;
    renderItem(id, { skip: () => gone }).then(
      (result) => {
        if (!result) return;
        if (gone) return releaseCanvas(result);
        mine = result;
        setCanvas(result);
      },
      () => {}, // dann bleibt das Vorschaubild stehen
    );
    return () => {
      gone = true;
      setCanvas(null);
      if (mine) releaseCanvas(mine);
    };
  }, [id, near]);

  useEffect(() => {
    if (!active || !canvas) return;
    const timer = setTimeout(() => onRendered(id, canvas), 250); // nicht bei jedem schnellen Weiterwischen
    return () => clearTimeout(timer);
  }, [active, canvas, id, onRendered]);

  return (
    <div aria-hidden={!active} className="viewer-slide flex w-full shrink-0 snap-center snap-always items-center justify-center">
      <div className="viewer-card relative">
        <div data-active={active} data-card-id={id} role="img" aria-label={describe(item)} className="absolute inset-0 will-change-transform">
          {thumb && <img src={thumb} alt="" draggable={false} className={`card-corners absolute inset-0 size-full ${canvas ? "invisible" : ""}`} />}
          {canvas && <CanvasSlot canvas={canvas} label="" />}
        </div>
      </div>
    </div>
  );
}
