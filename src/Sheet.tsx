import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import type { VisibleArea } from "./useVisibleArea";

type Detent = "closed" | "resting" | "large";
export type SheetHandle = { expand: () => void };

/** Abstand zur Oberkante, wenn das Sheet ganz offen ist */
const LARGE_TOP = 8;
/** Passend zur Dauer von .sheet in index.css */
const CLOSE_MS = 450;

const hideKeyboard = () => (document.activeElement as HTMLElement | null)?.blur();

type Props = {
  ref: Ref<SheetHandle>;
  label: string;
  /** Oberkante in Ruhelage, in Pixeln. Darüber bleibt die Seite sichtbar. */
  restingTop: number;
  area: VisibleArea;
  onClosed: () => void;
  /** Bekommt den Platz, den der scrollende Inhalt unten freilassen muss */
  children: (bottomPadding: number) => ReactNode;
};

/**
 * Bottom Sheet wie in iOS: folgt dem Finger, rastet halb oder ganz offen ein, lässt sich
 * herunterwischen. Der scrollende Inhalt trägt `data-scroll`.
 */
export function Sheet({ ref, label, restingTop, area, onClosed, children }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [detent, setDetent] = useState<Detent>("closed");

  const screenBottom = area.top + area.height + area.keyboard;
  const height = screenBottom - LARGE_TOP;
  const tops: Record<Detent, number> = {
    closed: screenBottom + 20,
    resting: Math.max(restingTop, area.top + LARGE_TOP),
    large: area.top + LARGE_TOP,
  };
  const top = tops[detent];

  // Die Finger-Zuhörer hängen einmal am Element und lesen hier immer den neuesten Stand.
  const latest = useRef({ detent, tops });
  useLayoutEffect(() => {
    latest.current = { detent, tops };
  });

  useImperativeHandle(ref, () => ({
    expand: () => setDetent("large"),
  }));

  // Erst unten zeigen, dann hochfahren
  useLayoutEffect(() => {
    rootRef.current?.getBoundingClientRect();
    setDetent("resting");
  }, []);

  const opened = useRef(false);
  useEffect(() => {
    if (detent !== "closed") opened.current = true;
    else if (opened.current) {
      hideKeyboard();
      const timer = setTimeout(onClosed, CLOSE_MS);
      return () => clearTimeout(timer);
    }
  }, [detent, onClosed]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let finger: { x: number; y: number; top: number; scroller: HTMLElement | null } | null = null;
    let dragging = false;
    let position = 0;
    let speed = 0; // Pixel pro Millisekunde, nach unten positiv
    let lastTime = 0;

    const start = (event: TouchEvent) => {
      if (event.touches.length > 1) return;
      const { clientX: x, clientY: y } = event.touches[0];
      const scroller = (event.target as Element).closest<HTMLElement>("[data-scroll]");
      finger = { x, y, top: root.getBoundingClientRect().top, scroller };
      dragging = false;
    };

    const move = (event: TouchEvent) => {
      if (!finger) return;
      const { clientX, clientY } = event.touches[0];
      const dy = clientY - finger.y;
      if (!dragging) {
        if (dy === 0 && clientX === finger.x) return;
        // In der Liste zieht der Finger das Sheet nur, wenn sie oben steht und es nach unten geht.
        const scrolls = finger.scroller && (finger.scroller.scrollTop > 0 || dy <= 0);
        if (scrolls || Math.abs(clientX - finger.x) > Math.abs(dy) || !event.cancelable) {
          finger = null;
          return;
        }
        dragging = true;
        hideKeyboard();
        position = finger.top;
        speed = 0;
        lastTime = event.timeStamp;
        root.style.transition = "none";
      }
      event.preventDefault();
      const { large } = latest.current.tops;
      const wanted = finger.top + dy;
      const next = wanted < large ? large + (wanted - large) / 4 : wanted; // oben federt es nach
      const elapsed = event.timeStamp - lastTime;
      if (elapsed > 0) speed = 0.6 * ((next - position) / elapsed) + 0.4 * speed;
      lastTime = event.timeStamp;
      position = next;
      root.style.transform = `translateY(${next}px)`;
    };

    const end = (event: TouchEvent) => {
      finger = null;
      if (!dragging) return;
      dragging = false;
      if (event.timeStamp - lastTime > 80) speed = 0; // erst angehalten, dann losgelassen
      const { tops, detent } = latest.current;
      const target = position + speed * 180;
      const nearest = (["large", "resting", "closed"] as const).reduce((a, b) =>
        Math.abs(tops[b] - target) < Math.abs(tops[a] - target) ? b : a,
      );
      root.style.transition = "";
      root.style.transform = `translateY(${tops[nearest]}px)`;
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
    if (rootRef.current) rootRef.current.style.transform = `translateY(${top}px)`;
  }, [top]);

  const hiddenBelow = Math.max(0, top + height - (area.top + area.height));
  return (
    <>
      <div className="absolute inset-0 z-10" onClick={() => setDetent("closed")} />
      <div
        ref={rootRef}
        role="dialog"
        aria-label={label}
        onKeyDown={(event) => event.key === "Escape" && setDetent("closed")}
        className="sheet absolute inset-x-0 top-0 z-20 mx-auto flex max-w-md flex-col rounded-t-[20px] bg-neutral-900"
        style={{ height }}
      >
        <button
          type="button"
          aria-label={`${label} schließen`}
          onClick={() => setDetent("closed")}
          className="relative mx-auto flex h-6 w-24 shrink-0 items-center justify-center after:absolute after:-inset-x-4 after:-top-3 after:-bottom-2"
        >
          <span className="h-[5px] w-9 rounded-full bg-white/30" />
        </button>
        {children(detent === "closed" ? 0 : hiddenBelow)}
      </div>
    </>
  );
}
