// Ein einziger Kamera-Stream für die ganze App. Er lebt außerhalb von React, damit kein
// Bildschirmwechsel ihn neu startet und iOS nicht erneut nach der Erlaubnis fragt.

export type CameraState = {
  status: "starting" | "live" | "error";
  stream: MediaStream | null;
  error: string | null;
  /** Erlaubnis verweigert: dann fragt die App nicht von selbst noch einmal. */
  denied: boolean;
  /** Wie oft die Kamera angefragt wurde. 0 heißt: noch nie gestartet. */
  requests: number;
};

let state: CameraState = { status: "starting", stream: null, error: null, denied: false, requests: 0 };
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function update(patch: Partial<CameraState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export const getCameraState = () => state;

export function subscribeCamera(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Startet die Kamera. Läuft schon ein Start, wird auf diesen gewartet. */
export function startCamera(): Promise<void> {
  pending ??= requestStream().finally(() => (pending = null));
  return pending;
}

async function requestStream() {
  state.stream?.getTracks().forEach((track) => track.stop());
  update({ status: "starting", stream: null, error: null, denied: false, requests: state.requests + 1 });
  try {
    if (!navigator.mediaDevices) throw new DOMException("", "SecurityError");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      // Querformat-Maße, wie der Sensor sie liefert. iOS dreht sie hochkant zu 1440 × 1920.
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    });
    const track = stream.getVideoTracks()[0];
    track?.addEventListener("ended", () => void resumeCamera());
    track?.addEventListener("mute", () => void resumeCamera());
    update({ status: "live", stream });
  } catch (error) {
    const denied = error instanceof DOMException && error.name === "NotAllowedError";
    update({ status: "error", error: describeError(error), denied });
  }
}

/** Nach der Rückkehr aus dem Hintergrund oder einer Unterbrechung: läuft der Stream noch? Wenn nicht, still neu starten. */
async function resumeCamera() {
  if (document.visibilityState !== "visible" || state.status === "starting") return;
  if (state.status === "error") {
    if (!state.denied) await startCamera(); // war z. B. nur kurz von einer anderen App belegt
    return;
  }
  const track = state.stream?.getVideoTracks()[0];
  if (track?.readyState === "live") {
    if (!track.muted) return;
    // iOS schaltet den Stream oft selbst wieder frei. Erst danach neu anfragen.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const recovered = track.readyState === "live" && !track.muted;
    if (recovered || document.visibilityState !== "visible") return;
    if (state.stream?.getVideoTracks()[0] !== track) return;
  }
  await startCamera();
}

function describeError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "Landhunt darf die Kamera nicht benutzen. Erlaube sie in den iPhone-Einstellungen unter „Apps“ → „Safari“ → „Kamera“ und lade Landhunt dann neu.";
  if (name === "NotFoundError") return "Es wurde keine Kamera gefunden.";
  if (name === "SecurityError") return "Die Kamera funktioniert nur über eine sichere Adresse (https).";
  return "Die Kamera konnte nicht gestartet werden.";
}

document.addEventListener("visibilitychange", () => void resumeCamera());
window.addEventListener("pageshow", () => void resumeCamera());
