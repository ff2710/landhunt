// Alles rund um die Kartenbibliothek. Wird erst geladen, wenn man eine Weltkarte öffnet.
import { Map as WorldMap, Marker, setWorkerUrl, type LngLatLike, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

setWorkerUrl(new URL(workerUrl, location.href).href);

export { Marker };
export type { WorldMap };

/** Ortsnamen auf Deutsch, wo es sie gibt. */
function inGerman(style: StyleSpecification): StyleSpecification {
  for (const layer of style.layers) {
    if (layer.type !== "symbol" || !layer.layout?.["text-field"]) continue;
    if (!JSON.stringify(layer.layout["text-field"]).includes("name")) continue; // Straßennummern so lassen
    layer.layout["text-field"] = ["coalesce", ["get", "name:de"], ["get", "name:latin"], ["get", "name"]];
  }
  return style;
}

const STYLES = "https://tiles.openfreemap.org/styles/";

export async function createMap(
  container: HTMLElement,
  options: { dark: boolean; center: LngLatLike; zoom: number },
): Promise<WorldMap> {
  const response = await fetch(STYLES + (options.dark ? "dark" : "positron"), { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Kartendienst antwortet mit ${response.status}.`);
  const map = new WorldMap({
    container,
    style: inGerman((await response.json()) as StyleSpecification),
    center: options.center,
    zoom: options.zoom,
    maxZoom: 17,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  return map;
}
