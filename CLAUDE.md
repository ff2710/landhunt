# CLAUDE.md – Landhunt

iPhone-Web-App (Homescreen): Magic-Basic-Land wählen, Artwork-Fenster zeigt live die Kamera, Aufnahme wird zur Karte in der Sammlung. Bauplan, Datenmodell und Phasen: `PLAN.md`. Bei Widerspruch gilt `PLAN.md`.

## Arbeitsweise

- Besitzer ist Fidel, kein Berufsentwickler: einfach erklären, Klarheit vor Cleverness.
- Immer nur eine Phase bauen, dann `code-reviewer`, lokal committen, stoppen und sagen, was am iPhone zu testen ist.
- Push und Deploy nur nach Fidels OK.
- Nur bauen, was in `PLAN.md` unter v1 steht.

## Stack

React, Vite, TypeScript, Tailwind, `vite-plugin-pwa`, `idb`, `pdf-lib`, `maplibre-gl`, vitest. Weitere Pakete nur mit Begründung.

## Leitplanken

- **Maßstab ist eine native iOS-App für 9,99 €.** Vor jedem Commit an der Oberfläche die Liste „Was nativ hier heißt“ in `PLAN.md` prüfen. Getestet wird bei 390 px Breite und am echten iPhone.
- **Das Repo ist öffentlich.** Nie committen: Kartenbilder, eigene Fotos, Inhalte aus `local/`, Schlüssel. Kartenbilder kommen zur Laufzeit von Scryfall. Tests nutzen selbst erzeugte Platzhalter.
- **Karte füllt die Bildschirmbreite, Kamera nur im Artwork-Fenster.** Das Kamerabild liegt unskaliert im normalen 1x-Ausschnitt dahinter und wird nur maskiert. Die Screenshots in `local/` zeigen die Idee, nicht das Layout.
- **Ein Kamera-Stream** für die ganze App, kein Hash-Routing.
- **Geometrie nur in `src/geometry.ts`**, rein und getestet. Vorschau und Export nutzen dieselben Funktionen.
- **Original behalten:** volles Kamerabild plus Kartenposition speichern, nie nur das Ergebnis.
- **Kartenfenster ausmessen, nicht schätzen** (`src/frames.ts`).
- **Scryfall-Regeln** aus `PLAN.md` einhalten: Künstler- und Copyrightzeile bleiben sichtbar, 100 ms Pause, 24 h Zwischenspeicher.
- Datenformat geändert? IndexedDB-Version erhöhen und Umzug schreiben. Die Sammlung darf nie verloren gehen.
