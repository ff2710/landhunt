import type { Location } from "./db";
import { readSettings } from "./settings";

/** So lange nach der Aufnahme gilt ein Standort noch als Ort der Aufnahme. */
const MAX_DELAY = 2 * 60_000;

/** Hat iOS den Zugriff gesperrt? Erst bekannt, nachdem gefragt wurde. */
export const locationDenied = () => denied;

// Abgelehnt: bis zum nächsten Start nicht noch einmal fragen.
let denied = false;

/** iOS kann die Antwort liefern, wenn man die App viel später woanders wieder öffnet. Die zählt nicht. */
export function belongsToCapture(capturedAt: number, locatedAt: number): boolean {
  return locatedAt - capturedAt <= MAX_DELAY;
}

/** Fragt den Standort ab. Ohne Erlaubnis, ohne Empfang oder zu spät: `null`, nie ein Fehler. */
export function locate(capturedAt: number): Promise<Location | null> {
  if (!readSettings().rememberLocation || denied || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve(
          belongsToCapture(capturedAt, Date.now())
            ? { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, source: "gps" }
            : null,
        ),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) denied = true;
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 30_000, maximumAge: 60_000 },
    );
  });
}
