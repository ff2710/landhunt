import type { CameraState } from "./camera";
import type { Size } from "./geometry";

const describe = (size: Size | null) =>
  size?.w ? `${size.w} × ${size.h} (${(size.h / size.w).toFixed(3)})` : "–";

/** Nur für Phase 0: Werte, mit denen sich die Risiken 1–4 am iPhone abhaken lassen. */
export function Diagnostics(props: {
  camera: CameraState;
  video: HTMLVideoElement | null;
  startSize: Size | null;
}) {
  const { camera, video, startSize } = props;
  const track = camera.stream?.getVideoTracks()[0];
  const settings = track?.getSettings();
  const rows = [
    ["Vom Homescreen", matchMedia("(display-mode: standalone)").matches ? "ja" : "nein"],
    ["HTTPS", window.isSecureContext ? "ja" : "nein"],
    ["Kamera", track?.label || "–"],
    ["Bild jetzt", describe(video && { w: video.videoWidth, h: video.videoHeight })],
    ["Bild gemeldet", describe(startSize)],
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
