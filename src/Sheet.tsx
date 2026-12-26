import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useSettled } from "./useSettled";
import { useVisibleArea } from "./useVisibleArea";

type Detent = "closed" | "resting" | "large";
export type SheetHandle = { expand: () => void; close: () => void };
export type SheetContent = {
  /** Platz, den der scrollende Inhalt unten freilassen muss */
  bottomPadding: number;
  close: () => void;
};

/** Abstand zur Statusleiste, wenn das Sheet ganz offen ist */
const LARGE_GAP = 8;
/** Passend zur Dauer von .sheet in index.css */
const CLOSE_MS = 450;
/** So nah am linken Rand beginnt die Zurück-Geste */
const EDGE = 24;

const hideKeyboard = () => (document.activeElement as HTMLElement | null)?.blur();

let cachedSafeTop: number | null = null;
/** Höhe der Statusleiste in Pixeln. CSS kennt sie, JavaScript muss sie messen. */
export function safeTop(): number {
  if (cachedSafeTop === null) {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-top)";
    document.body.append(probe);
    cachedSafeTop = probe.getBoundingClientRect().height;
    probe.remove();
  }
  return cachedSafeTop;
}
window.addEventListener("resize", () => (cachedSafeTop = null));

type Props = {
  ref?: Ref<SheetHandle>;
  label: string;
  /**
   * Höhe in Ruhelage: Abstand der Oberkante vom oberen Rand oder „full“ für eine ganze Seite.
   * Eine ganze Seite schließt auch per Wisch vom linken Rand.
   */
  resting: number | "full";
  /** Liegt über einer anderen ganzen Seite und lässt deren Oberkante hervorschauen */
  stacked?: boolean;
  /** Dunkelt den Hintergrund ab */
  dim?: boolean;
  /** Folgt Hell und Dunkel des iPhones. Sonst immer dunkel. */
  adaptive?: boolean;
  /** Darf es gerade zugehen? `false` hält es offen, etwa für eine Nachfrage. */
  mayClose?: () => boolean;
  /** Liegt gerade etwas anderes darüber? Dann ist hier nichts bedienbar und nichts wird vorgelesen. */
  covered?: boolean;
  onClosed: () => void;
  children: (content: SheetContent) => ReactNode;
};

/**
 * Bottom Sheet wie in iOS: folgt dem Finger, rastet halb oder ganz offen ein, lässt sich
 * herunterwischen. Der scrollende Inhalt trägt `data-scroll`, Inhalt mit eigener Geste `data-own-touch`.
 */
export function Sheet({ ref, label, resting, stacked = false, dim = false, adaptive = false, mayClose, covered = false, onClosed, children }: Props) {
  const area = useVisibleArea();
  const rootRef = useRef<HTMLDivElement>(null);
  const [detent, setDetent] = useState<Detent>("closed");
  /** Geschlossen nach rechts statt nach unten */
  const [aside, setAside] = useState(false);
  /** Bekommt am Ende den Fokus zurück */
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const full = resting === "full";

  const screenBottom = area.top + area.height + area.keyboard;
  const largeTop = area.top + safeTop() + LARGE_GAP + (stacked ? 10 : 0);
  const height = screenBottom - largeTop;
  const tops: Record<Detent, number> = {
    closed: screenBottom + 20,
    resting: full ? largeTop : Math.max(resting, largeTop),
    large: largeTop,
  };
  const top = tops[detent];
  const transform = detent === "closed" && aside ? `translate(105%, ${largeTop}px)` : `translate(0px, ${top}px)`;

  // Die Finger-Zuhörer hängen einmal am Element und lesen hier immer den neuesten Stand.
  const allowed = () => mayClose?.() ?? true;
  const latest = useRef({ detent, tops, full, allowed });
  useLayoutEffect(() => {
    latest.current = { detent, tops, full, allowed };
  });

  const { settled, guard } = useSettled(350);
  const close = () => allowed() && setDetent("closed");
  useImperativeHandle(ref, () => ({ expand: () => setDetent("large"), close }));

  // Erst unten zeigen, dann hochfahren. Danach gehört der Fokus dem Sheet und kehrt am Ende zurück.
  useLayoutEffect(() => {
    rootRef.current?.getBoundingClientRect();
    setDetent("resting");
    rootRef.current?.focus({ preventScroll: true });
    // Erst wenn die Seite darunter wieder bedienbar ist
    return () => void requestAnimationFrame(() => opener?.isConnected && opener.focus({ preventScroll: true }));
  }, []);

  const opened = useRef(false);
  const onClosedRef = useRef(onClosed);
  useLayoutEffect(() => {
    onClosedRef.current = onClosed;
  });
  useEffect(() => {
    if (detent !== "closed") opened.current = true;
    else if (opened.current) {
      hideKeyboard();
      const timer = setTimeout(() => onClosedRef.current(), CLOSE_MS);
      return () => clearTimeout(timer);
    }
  }, [detent]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    type Finger = { x: number; y: number; top: number; scroller: HTMLElement | null; own: boolean; edge: boolean };
    let finger: Finger | null = null;
    let dragging: "down" | "aside" | null = null;
    let position = 0;
    let speed = 0; // Pixel pro Millisekunde, in Zugrichtung positiv
    let lastTime = 0;

    const start = (event: TouchEvent) => {
      if (event.touches.length > 1) return void (dragging || (finger = null));
      const { clientX: x, clientY: y } = event.touches[0];
      const target = event.target as Element;
      const box = root.getBoundingClientRect();
      finger = {
        x,
        y,
        top: box.top,
        scroller: target.closest<HTMLElement>("[data-scroll]"),
        own: target.closest("[data-own-touch]") !== null,
        edge: latest.current.full && x - box.left < EDGE,
      };
    };

    const move = (event: TouchEvent) => {
      if (!finger) return;
      const { clientX, clientY } = event.touches[0];
      const dx = clientX - finger.x;
      const dy = clientY - finger.y;
      if (!dragging) {
        if (dy === 0 && dx === 0) return;
        const sideways = Math.abs(dx) > Math.abs(dy);
        // In der Liste zieht der Finger das Sheet nur, wenn sie oben steht und es nach unten geht.
        const scrolls = finger.own || (finger.scroller && (finger.scroller.scrollTop > 0 || dy <= 0));
        if (finger.edge && sideways && dx > 0 && event.cancelable) dragging = "aside";
        else if (!scrolls && !sideways && event.cancelable) dragging = "down";
        else {
          finger = null;
          return;
        }
        hideKeyboard();
        position = dragging === "down" ? finger.top : 0;
        speed = 0;
        lastTime = event.timeStamp;
        root.style.transition = "none";
      }
      event.preventDefault();
      const { large } = latest.current.tops;
      let next: number;
      if (dragging === "aside") next = Math.max(0, dx);
      else {
        const wanted = finger.top + dy;
        next = wanted < large ? large + (wanted - large) / 4 : wanted; // oben federt es nach
      }
      const elapsed = event.timeStamp - lastTime;
      if (elapsed > 0) speed = 0.6 * ((next - position) / elapsed) + 0.4 * speed;
      lastTime = event.timeStamp;
      position = next;
      root.style.transform = dragging === "aside" ? `translate(${next}px, ${large}px)` : `translate(0px, ${next}px)`;
    };

    const end = (event: TouchEvent) => {
      finger = null;
      if (!dragging) return;
      const direction = dragging;
      dragging = null;
      if (event.timeStamp - lastTime > 80) speed = 0; // erst angehalten, dann losgelassen
      const { tops, detent } = latest.current;
      const target = position + speed * 180;
      root.style.transition = "";
      if (direction === "aside") {
        const leaves = target > root.offsetWidth * 0.4 && latest.current.allowed();
        root.style.transform = leaves ? `translate(105%, ${tops.large}px)` : `translate(0px, ${tops[detent]}px)`;
        if (leaves) {
          setAside(true);
          setDetent("closed");
        }
        return;
      }
      let nearest = (["large", "resting", "closed"] as const).reduce((a, b) =>
        Math.abs(tops[b] - target) < Math.abs(tops[a] - target) ? b : a,
      );
      if (nearest === "closed" && !latest.current.allowed()) nearest = detent;
      root.style.transform = `translate(0px, ${tops[nearest]}px)`;
      if (nearest !== detent) setDetent(nearest);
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
  }, []);

  useLayoutEffect(() => {
    if (rootRef.current) rootRef.current.style.transform = transform;
  }, [transform]);

  const hiddenBelow = Math.max(0, top + height - (area.top + area.height));
  const shown = detent !== "closed";
  return (
    <div inert={covered} data-theme={adaptive ? "auto" : "dark"} data-page={full && detent !== "closed" ? "open" : undefined} className="sheet-layer fixed inset-0 z-20 isolate overflow-hidden text-label">
      <div
        className={`absolute inset-0 transition-opacity duration-300 ${dim ? "bg-black/50" : ""} ${shown ? "" : "opacity-0"}`}
        onClick={close}
      />
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        {...guard}
        data-settling={settled ? undefined : ""}
        onKeyDown={(event) => event.key === "Escape" && close()}
        className="sheet absolute inset-x-0 top-0 mx-auto flex max-w-md flex-col rounded-t-[20px] bg-page"
        style={{ height }}
      >
        <button
          type="button"
          aria-label={`${label} schließen`}
          onClick={close}
          className="sheet-handle relative mx-auto flex h-6 w-24 shrink-0 items-center justify-center after:absolute after:-inset-x-4 after:-top-3 after:-bottom-3"
        >
          <span className="h-[5px] w-9 rounded-full bg-label opacity-30" />
        </button>
        {children({ bottomPadding: shown ? hiddenBelow : 0, close })}
      </div>
    </div>
  );
}
