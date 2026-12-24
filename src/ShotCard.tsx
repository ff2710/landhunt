import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { CanvasSlot } from "./LiveCard";
import type { VisibleArea } from "./useVisibleArea";

/** So lange dauert der Flug einer Karte. */
export const MOVE_MS = 600;

/**
 * Wo die Karte gerade ist:
 * `screen` deckungsgleich über der Live-Karte, `held` als Objekt vor dir, `thumb` in der Miniatur.
 */
export type Pose = "screen" | "held" | "thumb";

type Props = {
  canvas: HTMLCanvasElement;
  from: Pose;
  pose: Pose;
  thumbRef: RefObject<HTMLElement | null>;
  area: VisibleArea;
  /** Platz, den die Bedienung unten im sichtbaren Bereich braucht */
  panelHeight: number;
};

/** Die aufgenommene Karte als Objekt. Bewegt sich mit einer Feder und lässt sich jederzeit umlenken. */
export function ShotCard({ canvas, from, pose, thumbRef, area, panelHeight }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;

    const transformFor = (target: Pose): string => {
      const box = element.parentElement!.getBoundingClientRect();
      if (target === "screen") return "translate(0px, 0px) scale(1)";
      if (target === "thumb" && thumbRef.current) {
        const thumb = thumbRef.current.getBoundingClientRect();
        return `translate(${thumb.left - box.left}px, ${thumb.top - box.top}px) scale(${thumb.width / box.width})`;
      }
      // Mitten in den sichtbaren Platz über der Bedienung, auch wenn die Tastatur offen ist
      const top = Math.max(box.top, area.top);
      const space = area.top + area.height - top - panelHeight;
      const scale = Math.min(0.88, (space - 16) / box.height);
      const x = (box.width * (1 - scale)) / 2;
      const y = top - box.top + Math.max(8, (space - box.height * scale) / 2);
      return `translate(${x}px, ${y}px) scale(${scale})`;
    };

    if (!placed.current) {
      placed.current = true;
      element.style.transition = "none";
      element.style.transform = transformFor(from);
      element.getBoundingClientRect(); // Startlage festschreiben, sonst gibt es keine Bewegung
      element.style.transition = "";
    }
    element.style.transform = transformFor(pose);
  }, [from, pose, thumbRef, area, panelHeight]);

  // Verworfen: Die Karte legt sich zurück und gibt die Kamera wieder frei.
  useEffect(() => {
    if (ref.current) ref.current.style.opacity = pose === "screen" ? "0" : "1";
  }, [pose]);

  return (
    <div
      ref={ref}
      className="shot-card pointer-events-none absolute inset-0 origin-top-left"
      data-pose={pose}
    >
      <CanvasSlot canvas={canvas} label="Aufgenommene Karte" />
    </div>
  );
}
