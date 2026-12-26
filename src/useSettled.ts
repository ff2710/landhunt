import { useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from "react";

/**
 * Schützt gerade Erschienenes vor dem zweiten Tipp eines Doppeltipps. `settled` wird nach `ms` wahr.
 * `guard` verwirft zusätzlich Tipps, die früher kamen, aber erst später verarbeitet werden, weil das iPhone beschäftigt war.
 */
export function useSettled(ms: number) {
  const [settled, setSettled] = useState(false);
  const shownAt = useRef(0);
  useLayoutEffect(() => {
    shownAt.current = performance.now();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  const guard = {
    onTouchEndCapture: (event: TouchEvent) => {
      if (event.timeStamp - shownAt.current < ms && event.cancelable) event.preventDefault();
    },
  };
  return { settled, guard };
}
