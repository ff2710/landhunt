import { useEffect, useRef, useState, type RefObject } from "react";
import type { CameraState } from "./camera";
import { drawPreview } from "./card";
import { SCAN, type Frame } from "./frames";
import { percentOf, photoAreaRect, type Rect } from "./geometry";

/** Karte in Scan-Pixeln. Alle Lagen auf der Karte gehen als Prozente an CSS. */
export const CARD: Rect = { x: 0, y: 0, ...SCAN };

type Props = {
  camera: CameraState;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Karte mit Loch, `null` solange sie lädt */
  card: HTMLCanvasElement | null;
  frame: Frame;
  /** Verdeckt: dann wird nicht gezeichnet, das spart Akku */
  paused: boolean;
  onReadyChange: (ready: boolean) => void;
};

/** Die Karte mit der laufenden Kamera im Fenster. */
export function LiveCard({ camera, videoRef, card, frame, paused, onReadyChange }: Props) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [hasPicture, setHasPicture] = useState(false);

  useEffect(() => onReadyChange(hasPicture && camera.status === "live"), [hasPicture, camera.status, onReadyChange]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = camera.stream;
    if (!camera.stream) setHasPicture(false);
    // iOS pausiert das Video im Hintergrund, auch wenn der Stream weiterläuft.
    const play = () => {
      if (document.visibilityState === "visible" && video.srcObject) video.play().catch(() => {});
    };
    play();
    document.addEventListener("visibilitychange", play);
    video.addEventListener("pause", play); // z. B. nach Kontrollzentrum oder Anruf
    return () => {
      document.removeEventListener("visibilitychange", play);
      video.removeEventListener("pause", play);
    };
  }, [camera.stream, videoRef]);

  // Jedes neue Kamerabild auf die Leinwand zeichnen, solange die Kamera läuft.
  useEffect(() => {
    if (!camera.stream || paused) return;
    let request = 0;
    const draw = () => {
      request = requestAnimationFrame(draw);
      const video = videoRef.current;
      const canvas = previewRef.current;
      if (!video?.videoWidth || !canvas || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      drawPreview(canvas, video, frame);
      setHasPicture(true);
    };
    draw();
    return () => cancelAnimationFrame(request);
  }, [camera.stream, paused, frame, videoRef]);

  return (
    <>
      <div className="absolute overflow-hidden bg-neutral-900" style={percentOf(photoAreaRect(CARD, frame), CARD)}>
        <video ref={videoRef} autoPlay muted playsInline className="absolute inset-0 size-full opacity-0" />
        <canvas
          ref={previewRef}
          className={`absolute inset-0 size-full transition-opacity duration-300 ${hasPicture ? "" : "opacity-0"}`}
        />
      </div>
      {card ? <CanvasSlot canvas={card} label="Karte mit Kamerabild" className="fade-in" /> : <CardPlaceholder />}
    </>
  );
}

/** Hängt eine fertige Leinwand ein. */
export function CanvasSlot(props: { canvas: HTMLCanvasElement; label: string; className?: string }) {
  const { canvas, label, className = "" } = props;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.replaceChildren(canvas), [canvas]);
  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      className={`pointer-events-none absolute inset-0 *:block *:size-full ${className}`}
    />
  );
}

/** Umriss der Karte, bis der Scan geladen ist. */
function CardPlaceholder() {
  const bar = "absolute inset-x-[6%] rounded-md bg-neutral-900";
  return (
    <div className="absolute inset-0" role="status">
      <div className={`${bar} top-[4.5%] h-[5.5%]`} />
      <div className={`${bar} top-[57%] h-[5%]`} />
      <div className={`${bar} top-[63%] flex h-[29%] items-center justify-center text-[15px] text-neutral-300`}>Karte wird geladen …</div>
    </div>
  );
}
