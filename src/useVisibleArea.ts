import { useEffect, useState } from "react";

/** Der Teil der Seite, den man gerade sieht, in Pixeln. */
export type VisibleArea = {
  /** iOS schiebt die Seite nach oben, wenn die Tastatur aufgeht. So weit ist sie verschoben. */
  top: number;
  height: number;
  /** Was unten von der Tastatur verdeckt ist */
  keyboard: number;
};

function measure(): VisibleArea {
  const viewport = window.visualViewport;
  if (!viewport) return { top: 0, height: window.innerHeight, keyboard: 0 };
  const top = Math.max(0, Math.round(viewport.offsetTop));
  const height = Math.round(viewport.height);
  return { top, height, keyboard: Math.max(0, window.innerHeight - top - height) };
}

export function useVisibleArea(): VisibleArea {
  const [area, setArea] = useState(measure);
  useEffect(() => {
    const update = () =>
      setArea((current) => {
        const next = measure();
        const same =
          next.top === current.top && next.height === current.height && next.keyboard === current.keyboard;
        return same ? current : next;
      });
    update();
    const viewport = window.visualViewport;
    window.addEventListener("resize", update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      window.removeEventListener("resize", update);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, []);
  return area;
}
