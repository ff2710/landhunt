import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getCameraState, startCamera, subscribeCamera } from "./camera";
import { CARD_URL, composeCard, drawPreview, grabFrame, loadCardWithHole, releaseCanvas, toBlob } from "./card";
import { Diagnostics } from "./Diagnostics";
import { FRAME_2015, SCAN } from "./frames";
import { cardRectInPhoto, percentOf, photoAreaRect, type Rect, type Size } from "./geometry";
import { shareFile } from "./share";

// Lage der Fotofläche auf der Karte, als Prozente für CSS. So stimmt sie bei jeder Bildschirmgröße.
// Welchen Ausschnitt des Kamerabilds sie zeigt, rechnet drawPreview.
const CARD: Rect = { x: 0, y: 0, ...SCAN };
const PHOTO_AREA = photoAreaRect(CARD, FRAME_2015);

type Result = { url: string; card: Blob; photo: Blob };

const button = "min-h-11 whitespace-nowrap rounded-full bg-neutral-800 px-4 text-[15px] active:bg-neutral-600";

export function App() {
  const camera = useSyncExternalStore(subscribeCamera, getCameraState);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const cardSlotRef = useRef<HTMLDivElement>(null);
  const [videoSize, setVideoSize] = useState<Size | null>(null);
  const [card, setCard] = useState<HTMLCanvasElement | null>(null);
  const [cardFailed, setCardFailed] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadCard = useCallback(() => {
    setCardFailed(false);
    loadCardWithHole(CARD_URL, FRAME_2015).then(setCard, () => setCardFailed(true));
  }, []);

  useEffect(() => {
    loadCard();
    if (getCameraState().requests === 0) void startCamera();
  }, [loadCard]);

  useEffect(() => {
    if (card) cardSlotRef.current?.replaceChildren(card);
  }, [card]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = camera.stream;
    if (!camera.stream) setVideoSize(null);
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
  }, [camera.stream]);

  // Vorschau: jedes neue Kamerabild auf die Leinwand zeichnen, solange die Kamera läuft.
  useEffect(() => {
    if (!camera.stream) return;
    let request = 0;
    const draw = () => {
      request = requestAnimationFrame(draw);
      const video = videoRef.current;
      const canvas = previewRef.current;
      if (video && canvas && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
        drawPreview(canvas, video, FRAME_2015);
    };
    draw();
    return () => cancelAnimationFrame(request);
  }, [camera.stream]);

  useEffect(() => {
    if (result) return () => URL.revokeObjectURL(result.url);
  }, [result]);

  const readVideoSize = () => {
    const video = videoRef.current;
    if (video?.videoWidth) setVideoSize({ w: video.videoWidth, h: video.videoHeight });
  };

  const ready = camera.status === "live" && videoSize !== null && card !== null;

  async function capture() {
    const video = videoRef.current;
    if (!ready || busy || !video || !card) return;
    if (camera.stream?.getVideoTracks()[0]?.muted) {
      setMessage("Die Kamera ist gerade unterbrochen. Warte kurz und lös noch einmal aus.");
      return;
    }
    setBusy(true);
    setMessage(null);
    const canvases: HTMLCanvasElement[] = [];
    try {
      const photo = grabFrame(video);
      canvases.push(photo);
      const cardRect = cardRectInPhoto(CARD, FRAME_2015, { w: photo.width, h: photo.height });
      const composed = composeCard(photo, card, cardRect, FRAME_2015);
      canvases.push(composed);
      const cardBlob = await toBlob(composed, "image/png");
      const photoBlob = await toBlob(photo, "image/jpeg");
      setResult({ url: URL.createObjectURL(cardBlob), card: cardBlob, photo: photoBlob });
    } catch {
      setMessage("Die Aufnahme hat nicht geklappt. Versuch es noch einmal.");
    } finally {
      canvases.forEach(releaseCanvas);
      setBusy(false);
    }
  }

  function share(blob: Blob, name: string) {
    setMessage(null);
    shareFile(blob, name).catch(() => setMessage("Teilen hat nicht geklappt. Versuch es noch einmal."));
  }

  function discard() {
    setResult(null);
    setComparing(false);
    setMessage(null);
  }

  return (
    <main className="fixed inset-0 flex flex-col items-center bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="card-box relative shrink-0">
        {/* Ebene 1: Kamera, nur im Fenster sichtbar */}
        <div className="absolute overflow-hidden bg-neutral-900" style={percentOf(PHOTO_AREA, CARD)}>
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            onLoadedMetadata={readVideoSize}
            onResize={readVideoSize}
            className="absolute inset-0 size-full opacity-0"
          />
          <canvas ref={previewRef} className="absolute inset-0 size-full" hidden={!videoSize} />
        </div>
        {/* Ebene 2: Karte mit Loch */}
        <div ref={cardSlotRef} className="pointer-events-none absolute inset-0 *:block *:size-full" />
        {/* Ergebnis: das fertige PNG, deckungsgleich über der Live-Ansicht */}
        {result && (
          <img
            src={result.url}
            alt="Aufgenommene Karte"
            className="absolute inset-0 size-full bg-black"
            style={{ visibility: comparing ? "hidden" : "visible" }}
          />
        )}
        {showDiagnostics && <Diagnostics camera={camera} videoSize={videoSize} />}
        {camera.status === "error" && !result && (
          <Notice text={camera.error ?? ""} action="Kamera starten" onAction={() => void startCamera()} />
        )}
        {cardFailed && camera.status !== "error" && (
          <Notice
            text="Die Karte konnte nicht geladen werden. Bist du online?"
            action="Noch einmal laden"
            onAction={loadCard}
          />
        )}
      </div>

      {message && <p className="px-4 pt-2 text-center text-[13px]">{message}</p>}

      <div className="flex w-full flex-1 items-center justify-center gap-2 px-3">
        {result ? (
          <>
            <button className={button} onClick={discard}>
              Nochmal
            </button>
            <button
              className={button}
              onPointerDown={() => setComparing(true)}
              onPointerUp={() => setComparing(false)}
              onPointerCancel={() => setComparing(false)}
              onPointerLeave={() => setComparing(false)}
            >
              Vergleich
            </button>
            <button className={button} onClick={() => share(result.card, "landhunt-karte.png")}>
              Karte
            </button>
            <button className={button} onClick={() => share(result.photo, "landhunt-kamerabild.jpg")}>
              Rohbild
            </button>
          </>
        ) : (
          <>
            <span className="flex-1" />
            <button
              aria-label="Auslösen"
              disabled={!ready || busy}
              onClick={() => void capture()}
              className="size-[72px] rounded-full border-4 border-black bg-white outline-4 outline-white active:scale-95 disabled:opacity-30"
            />
            <span className="flex flex-1 justify-end">
              <button className={button} onClick={() => setShowDiagnostics((shown) => !shown)}>
                Prüfwerte
              </button>
            </span>
          </>
        )}
      </div>
    </main>
  );
}

function Notice(props: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="absolute inset-x-6 top-1/4 flex flex-col items-center gap-3 rounded-2xl bg-black p-5 text-center text-[17px]">
      <p>{props.text}</p>
      <button className={button} onClick={props.onAction}>
        {props.action}
      </button>
    </div>
  );
}
