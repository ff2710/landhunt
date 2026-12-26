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

/** Der dunkle Stil ist ab Werk fast schwarz auf schwarz. Land, Straßen und Namen heller, damit man ihn lesen kann. */
function readable(style: StyleSpecification): StyleSpecification {
  for (const layer of style.layers) {
    if (layer.type === "background") layer.paint = { ...layer.paint, "background-color": "#2a2a2d" };
    if (layer.type === "fill" && layer.id.startsWith("water")) layer.paint = { ...layer.paint, "fill-color": "#141a20" };
    if (layer.type === "line" && /^highway/.test(layer.id) && !layer.id.endsWith("casing"))
      layer.paint = { ...layer.paint, "line-color": /major|motorway/.test(layer.id) ? "#6c6c72" : "#4e4e54" };
    if (layer.type === "symbol" && layer.layout?.["text-field"])
      layer.paint = { ...layer.paint, "text-color": "#c4c4c8", "text-halo-color": "#1a1a1c", "text-halo-width": 1 };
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
  const style = inGerman((await response.json()) as StyleSpecification);
  const map = new WorldMap({
    container,
    style: options.dark ? readable(style) : style,
    center: options.center,
    zoom: options.zoom,
    maxZoom: 17,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: { compact: true },
    locale: {
      "Map.Title": "Weltkarte",
      "Marker.Title": "Karte auf der Weltkarte",
      "AttributionControl.ToggleAttribution": "Quellen der Weltkarte",
    },
  });
  map.touchZoomRotate.disableRotation();
  return map;
}
