import type { CameraState } from "./camera";
import type { Size } from "./geometry";

/** Nur für Phase 0: Werte, mit denen sich die Risiken 1–4 am iPhone abhaken lassen. */
export function Diagnostics({ camera, videoSize }: { camera: CameraState; videoSize: Size | null }) {
  const track = camera.stream?.getVideoTracks()[0];
  const settings = track?.getSettings();
  const rows = [
    ["Vom Homescreen", matchMedia("(display-mode: standalone)").matches ? "ja" : "nein"],
    ["HTTPS", window.isSecureContext ? "ja" : "nein"],
    ["Kamera", track?.label || "–"],
    ["Bild", videoSize ? `${videoSize.w} × ${videoSize.h} (${(videoSize.h / videoSize.w).toFixed(3)})` : "–"],
    ["Laut Kamera", settings ? `${settings.width} × ${settings.height}` : "–"],
    ["Kamera angefragt", `${camera.requests}×`],
    ["Bildschirm", `${window.innerWidth} × ${window.innerHeight}`],
  ];
  return (
    <dl className="absolute inset-x-6 bottom-[14%] grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl bg-black p-3 text-[13px]">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-neutral-400">{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
