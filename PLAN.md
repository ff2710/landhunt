# Landhunt – Bauplan v1

_Stand: 26.12.2026_

## Kontext

iPhone-App für die „Basic Land Hunt“: Du suchst dir eine Magic-Basic-Land-Karte aus, das Artwork ist durchsichtig, dahinter läuft live die Kamera. Sumpf gefunden, Karte drüberhalten, auslösen, Karte gehört dir. Vorbild ist ein Instagram-Reel, in dem jemand das mit echten, ausgeschnittenen Karten macht (Screenshots: `local/`, nicht im Repo; sie zeigen die Idee, nicht das Layout).

**Der Moment, der die App rechtfertigt:** Das iPhone *ist* die Karte. Sie füllt den Bildschirm in voller Breite, und nur durch das Artwork-Fenster sieht man die Kamera. Rund um das Fenster ist nie Kamerabild zu sehen (anders als im Reel).

**Nutzer:** Fidel. Keine Konten, kein Server, kostenlos. Nur privat, nichts wird verkauft.

**Anspruch:** Fühlt sich an wie eine native iOS-App, für die man einmalig 9,99 € zahlt. Das ist Abnahmekriterium jeder Phase, nicht Politur am Ende.

## Umfang

**v1**
- Land wählen: Plains, Island, Swamp, Mountain, Forest, dann Rahmen und Set
- Live-Kamera mit Kartenfenster, Auslöser, Ergebnis behalten oder verwerfen
- Sammlung auf dem Gerät, mit Datum und Ort (Standort automatisch oder von Hand, dazu ein freier Ortsname)
- Weltkarte: zoombare Übersicht, wo welche Karte gesammelt wurde
- Einstellungen: Standort merken an oder aus
- Export: Karte als Bild, Druckbogen als PDF, Einzelkarte mit Beschnitt
- Sicherung der ganzen Sammlung als Datei, und Wiederherstellen

**Später, nicht ungefragt bauen:** Full-Art- und randlose Länder (brauchen je Design eine eigene Maske), Wastes und Snow-Covered, Ortssuche und automatische Ortsnamen, Video, Cloud-Sync, eigene Kartennamen.

## Entscheidungen

| Thema | Entscheidung | Grund |
|---|---|---|
| Form | Web-App auf dem Homescreen (PWA) | Kein Apple-Entwicklerkonto nötig |
| Stack | React, Vite, TypeScript, Tailwind, `vite-plugin-pwa`, vitest | Wie Strickapp3000, kein neuer Stack |
| Hosting | GitHub Pages, öffentliches Repo | Wie Blog und Strickapp3000 |
| Speicher | IndexedDB über `idb` | Fotos sind zu groß für localStorage |
| PDF | `pdf-lib`, erst beim Export geladen | Läuft komplett im Browser |
| Navigation | Zustand im Speicher, **kein Hash-Routing** | siehe Risiko 2 |
| Sprache | Oberfläche Deutsch, Kartenbegriffe Englisch | Karten sind `lang:en` |

## So funktioniert der Kern

### Kamera hinter der Karte

Drei Ebenen: unten die Kamera, darüber die undurchsichtige Karte mit Loch, darüber die Bedienung.

- Die Kamera wird **nicht** ins Fenster eingepasst, verkleinert oder herangezoomt. Sie liegt in voller Bildschirmbreite und im normalen 1x-Ausschnitt dahinter, wie in der Kamera-App. Die Karte verdeckt nur, was außerhalb des Fensters liegt.
- Angefragt wird die Rückkamera im Fotoformat 4:3 (hochkant 3:4). Die Bildmitte liegt auf der Mitte des Fensters, damit man trifft, worauf man zielt.
- Die Karte behält ihr Format 63:88 und wird nie verzerrt oder beschnitten. Bei 390 px Breite ist sie rund 545 px hoch. Darüber und darunter ist die Fläche schwarz und geht in den schwarzen Kartenrand über, dort sitzt die Bedienung.
- Karte und Kamera haben eine feste Position: kein Verschieben, kein Skalieren.

### Kartenfenster

Zu jedem Kartenrahmen gehört ein Rechteck: wo sitzt das Artwork? Es steht in `src/frames.ts` als Anteil von Breite und Höhe, eines **pro Rahmentyp**, nicht pro Karte. Die Werte werden in Phase 0 bzw. 2 an echten Scans ausgemessen, nicht geschätzt.

Scryfall unterscheidet `frame:1993`, `1997`, `2003`, `2015`. v1 startet mit 2015, die drei anderen kommen in Phase 2. Unterstützt wird nur, was in `frames.ts` steht. Weicht ein Set trotz gleichem Rahmentyp ab, bekommt es ein eigenes Rechteck.

**Befund 25.12.2026:** Die Scans mit Rahmen 1993 sind je Set anders beschnitten, das Fenster liegt bis zu 12 px woanders. Sieben Sets (u. a. Alpha, Beta, Unlimited, Revised) haben deshalb eigene Werte. Karten mit `extendedart` und `showcase` haben ein anders geformtes Fenster und fehlen in der Auswahl (15 Karten), ebenso unscharfe Scans.

### Auswahl

Ohne Artwork sehen hunderte Drucke fast gleich aus: Es unterscheiden sie nur Rahmen, Setsymbol, Nummer und Künstlerzeile. Eine endlose Thumbnail-Wand wäre also sinnlos. Darum drei Schritte: **Land → Rahmen → Set** (mit Suche, neueste zuerst). Karten werden schon in der Auswahl mit ausgeschnittenem Fenster gezeigt. Die letzte Auswahl ist beim nächsten Start sofort da.

### Aufnahme: das Original behalten

Gespeichert wird immer das **volle Kamerabild** plus die Position der Karte, nie nur das fertige Kartenbild. Die Karte wird daraus beim Anzeigen und Exportieren gerechnet. So bleibt jede spätere Exportgröße möglich, und die Karte lässt sich nachträglich austauschen.

```ts
Capture {
  id, createdAt, place?: string            // freier Ortsname
  location?: { lat, lng, accuracy?, source: "gps" | "manual" }
  locationRemoved?: true      // von Hand entfernt, wird nicht wieder automatisch gesetzt
  photo: Blob                 // volles Kamerabild, JPEG
  photoSize: { w, h }
  cardRect: { x, y, w, h }    // Lage der Karte relativ zum Kamerabild, darf darüber hinausragen
  cardId                      // Scryfall-ID
}
SavedCard {                   // Kopie, damit die Sammlung offline funktioniert
  cardId, name, set, setName, collectorNumber, artist, frame
  image: Blob                 // Scryfall-PNG
}
```

Die Rechnerei (Bildschirm ↔ Kamerabild ↔ Karte) liegt als reine Funktionen in `src/geometry.ts` und bekommt Tests. Vorschau und Export benutzen dieselben Funktionen, sonst stimmt der Ausschnitt nicht.

### Standort

- Gefragt wird erst beim ersten „Behalten“, nicht beim Start und nicht zusammen mit der Kamera. So ist klar, wofür.
- Die Karte wird sofort gespeichert. Der Standort kommt nach, sobald er da ist. Er darf das Behalten nie aufhalten.
- Abgelehnt, kein Empfang oder zu langsam: Die Karte bleibt ohne Standort, ohne Fehlermeldung. In der Detailansicht steht dann „Ort hinzufügen“.
- Jeder Standort lässt sich nachträglich setzen, verschieben und entfernen: Weltkarte unter einer festen Nadel verschieben, fertig. Von Hand gesetzte Orte überschreibt die App nie.
- Standorte bleiben auf dem Gerät. Sie stehen in der Sicherungsdatei, aber nie in geteilten Bildern oder PDFs.

### Weltkarte

- Wie die Orte-Ansicht in Apple Fotos: Miniaturen der Karten auf der Weltkarte, nahe Karten werden zu einem Stapel mit Anzahl. Hineinzoomen löst Stapel auf, Antippen öffnet die Karte oder das Raster des Stapels.
- Karten ohne Standort stehen als „Ohne Ort“ darunter, damit sie nicht verschwinden.
- Gebaut mit `maplibre-gl`, erst beim Öffnen geladen, Kartendaten von OpenFreeMap (Stile `positron` und `dark`). Geprüft am 25.12.2026: frei nutzbar ohne Schlüssel, keine Zusage zur Verfügbarkeit. Die Quellenangabe setzt MapLibre selbst und muss sichtbar bleiben. Das Paket wiegt rund 270 KB gepackt.
- Die Stapel rechnet `clusterPoints` in `src/geometry.ts`.
- Der Kartendienst sieht, welchen Ausschnitt man anschaut, aber nicht die Sammlung. Ohne Netz bleibt die Sammlung voll benutzbar, die Weltkarte zeigt einen klaren Satz.

### Auflösung

Die Kamera wird mit hoher Auflösung angefragt (`ideal`, nicht `exact`). Beispielrechnung für den Druck: Das Fenster nimmt ca. 85 % der Breite ein, gedruckt sind das 53,5 mm.
- Kamerabild 1080 px breit: ca. 918 px, rund 435 dpi
- Kamerabild 1440 px breit: ca. 1224 px, rund 580 dpi

Beides reicht für den Druck.

Der Scryfall-Scan selbst hat 745 × 1040 px, auf 63 × 88 mm sind das 300 dpi. Gedruckt wird mit 600 dpi, der Rahmen wird dafür hochgerechnet.

## Scryfall

- Suche: `!"Swamp" t:basic game:paper lang:en frame:2015 -is:full -is:extendedart -is:showcase -border:borderless`, `unique=prints`, alle Seiten laden. In Phase 0 an echten Treffern prüfen.
- Bild: Format `png` (745 × 1040, transparente runde Ecken).
- Header `Accept: application/json` setzen, den User-Agent im Browser **nicht** ändern.
- Zwischen API-Anfragen 100 ms Pause. Trefferlisten mindestens 24 Stunden zwischenspeichern.
- **Befund 25.12.2026:** Selten abgerufene PNGs (rund 2 MB) brauchen beim ersten Mal oft 5 bis 10 Sekunden, einmal waren es 35. Die Auswahl zeigt darum „Lädt …“ und wartet bis zu 45 Sekunden. Die letzten 30 benutzten Karten bleiben auf dem Gerät.
- Bilder mit `crossOrigin="anonymous"` laden, sonst lässt sich die Leinwand nicht exportieren. Laut Doku ist CORS für die Bildserver gesetzt.
- Regeln von Scryfall: Copyright- und Künstlerzeile nicht verdecken oder abschneiden, Bilder nicht verzerren oder umfärben, kein Wasserzeichen, keine Bezahlschranke, kein Scryfall-Logo.
- Die Künstlerzeile nennt weiter den Künstler des Originals, nicht den Fotografen. Das ist beim Vorbild auch so. In den Karten-Details der App steht „Foto: eigene Aufnahme, Originalkarte illustriert von …“.

## Bedienung und Gestaltung

**Screens**
1. **Kamera** (Startbildschirm). Karte in voller Bildschirmbreite, Kamera nur im Artwork-Fenster, Rest schwarz. Unterhalb der Karte: links letzte Aufnahme, Mitte Auslöser, rechts Kartenwahl. Sonst nichts.
2. **Kartenwahl** als Bottom Sheet. Fünf Manafarben oben, darunter Rahmen und Sets. Antippen wechselt die Karte dahinter sofort, das Fenster bleibt sichtbar.
3. **Ergebnis.** Das Bild im Fenster friert ein, die Karte löst sich leicht vom Bildschirm und wird zum Objekt. „Behalten“ oder „Nochmal“, optional Ortsname.
4. **Sammlung.** Kartenraster, Filter nach Land, Mehrfachauswahl. Umschalter zwischen Raster und Weltkarte.
5. **Karte im Detail.** Groß, wischen zur nächsten, Ort ändern, Teilen, Löschen.
6. **Export** als Bottom Sheet.
7. **Einstellungen** als Bottom Sheet, erreichbar aus der Sammlung. Der Kamera-Screen bleibt frei davon. Erster Punkt: „Standort merken“. Aus heißt: Die App fragt iOS gar nicht erst, schon gespeicherte Standorte bleiben. Hat iOS den Zugriff gesperrt, steht dort, wo man ihn in den iPhone-Einstellungen wieder erlaubt, denn das kann die App nicht selbst.

**Was „nativ“ hier konkret heißt (prüfbar)**
- Startet vom Homescreen ohne Browserleiste, mit eigenem Icon und Startbild, ohne weißes Aufblitzen
- Systemschrift (`-apple-system`), iOS-Schriftgrößen, Safe Areas überall beachtet
- Sheets folgen dem Finger, rasten ein und lassen sich herunterwischen. Übergänge sind unterbrechbar, Federbewegung statt linearer Animation
- Die Karte fliegt aus der Kamera in die Sammlung, statt dass ein neuer Bildschirm aufploppt
- Kein Gummiband-Scrollen der ganzen Seite, keine Textmarkierung, kein Zoom bei Doppeltipp, kein graues Tap-Aufblitzen
- Sofortige Reaktion beim Drücken. Tippflächen mindestens 44 × 44 px
- Zurück per Wisch vom linken Rand
- Hell- und Dunkelmodus, `prefers-reduced-motion` beachtet. Kamera, Ergebnis und Großansicht sind immer dunkel, wie in Apples Kamera-App. Die Schrift der Statusleiste ist in einer Web-App immer weiß, darum beginnen helle Seiten als Sheet unterhalb davon
- Keine Ladekringel, wo ein Platzhalter reicht. Jeder leere Zustand und jeder Fehler hat einen klaren Satz und eine Aktion

**Gestalterische Haltung:** Die Karte ist der Star, die Oberfläche hält sich zurück. Neutrale Flächen, Farbe kommt nur aus dem gewählten Land. Kein Fantasy-Pergament, keine Verlaufsorgie, keine Emojis als Icons, ein einheitliches Icon-Set. Eigenes App-Icon ohne Mana-Symbole und Magic-Logo.

**Grenzen einer Web-App, ehrlich benannt:** kein direktes Speichern in die Fotos-App (geht über das Teilen-Menü → „Bild sichern“), kein verlässliches Vibrieren, kein Auslösen per Lautstärketaste, Kamera-Erlaubnis kann beim Start erneut erscheinen.

## Export

| Ausgabe | Format |
|---|---|
| Karte | PNG, transparente runde Ecken |
| Druckbogen | PDF, A4, 3 × 3 Karten à 63 × 88 mm, Schnittmarken |
| Einzelkarte für Druckdienst | PNG, 600 dpi, eckig, mit Beschnitt in Rahmenfarbe |

- Bilder und PDF gehen über das iOS-Teilen-Menü (`navigator.share` mit Dateien), sonst als Download.
- Der Beschnitt ist einstellbar, Vorgabe 3 mm. Vor der ersten Bestellung die Vorgabe des Druckdienstes prüfen.
- Hinweis im Druckdialog: „100 % / Tatsächliche Größe“, sonst passen die Karten nicht in Hüllen.
- Proxys sind für private Runden. Auf offiziellen Turnieren sind sie nicht erlaubt, auch nicht als Basic Land.

## Risiken (1–4 klärt Phase 0)

1. **Kamera braucht HTTPS.** `npm run dev -- --host` über normales HTTP zeigt am iPhone **kein** Kamerabild. Entwicklung deshalb mit `@vitejs/plugin-basic-ssl` (Zertifikatswarnung einmal bestätigen).
   **Befund 24.12.2026:** Damit brach Safari am iPhone die Verbindung ab. Es klappte mit einem Zertifikat, das auf die IP-Adresse des Macs ausgestellt ist, und über GitHub Pages.
2. **Wiederholte Kamera-Abfrage.** Als Homescreen-App hat iOS bei Hash-Wechseln erneut gefragt (WebKit-Bug 215884). Gegenmittel: kein Hash-Routing, ein einziger Kamera-Stream für die ganze App, Kamera-Element bleibt beim Screenwechsel bestehen.
3. **Rückkehr aus dem Hintergrund.** iOS hält den Stream an. Bei `visibilitychange` prüfen und still neu starten.
4. **Bildausschnitt und Drehung.** Prüfen, ob iOS der Web-App 4:3 liefert und ob der Ausschnitt der Kamera-App bei 1x entspricht; ist er enger, Fidel zeigen. Für iPadOS 26 ist das bei Homescreen-Apps gemeldet (WebKit-Bug 299591). Am iPhone prüfen.
   **Befund 24.12.2026:** iOS liefert 1440 × 1920 und denselben Ausschnitt wie die Kamera-App. Ein direkt gezeigtes `<video>` schrumpft iOS aber auf drei Viertel der Breite (Streifen links und rechts). Darum wird die Vorschau auf eine Leinwand gezeichnet, mit derselben Funktion wie der Export.
5. **Datenverlust.** Safari löscht Speicher nach 7 Tagen ohne Nutzung, Homescreen-Apps sind laut WebKit ausgenommen. Beide haben getrennten Speicher. Im normalen Browser zeigt die App darum zuerst „Zum Home-Bildschirm hinzufügen“.
6. **Speicherdruck.** 4K-Leinwände können iOS überfordern. Immer nur ein Bild gleichzeitig rechnen, Leinwände danach freigeben, im Raster nur Vorschaubilder.
7. **Standort (Phase 1).** Am iPhone prüfen, ob iOS die Homescreen-App bei jedem Start erneut nach dem Standort fragt. Der Schalter „Standort merken“ kommt mit den Einstellungen in Phase 3.

## Phasen (je ein Review-Häppchen)

Pro Phase: lokal committen, `code-reviewer`, Test am echten iPhone. Push und Deploy entscheidet Fidel.

**Phase 0 – Machbarkeit. ✓ Fertig am 24.12.2026, am iPhone vom Homescreen bestätigt.** Eine fest eingebaute 2015er-Karte von Scryfall, Karte bildschirmbreit mit ausgeschnittenem Fenster, Kamera dahinter, Auslöser erzeugt ein Kartenbild. Noch hässlich. *Fertig, wenn:* auf dem iPhone **vom Homescreen aus** der Bildausschnitt im gespeicherten PNG exakt dem auf dem Bildschirm entspricht und Risiken 1–4 abgehakt sind. Für den Homescreen-Test ist ein früher Push auf GitHub Pages nötig: vorher Fidel fragen.

**Phase 1 – Der Kernmoment.** Kamera-Screen in Endqualität, Auslösen, Ergebnis, Speichern samt Standort (sonst fehlt er den ersten Karten). *Fertig, wenn:* Fidel draußen drei Länder jagt und nichts dabei nach Website aussieht.

**Phase 2 – Kartenwahl.** Alle fünf Länder, vier Rahmentypen, Sets mit Suche, Zwischenspeicher, letzte Auswahl gemerkt. *Fertig, wenn:* je Rahmentyp drei Karten aus verschiedenen Sets ein sauberes Fenster ohne Artwork-Reste zeigen und zuletzt genutzte Karten im Flugmodus funktionieren.

**Phasen 3 bis 6: gebaut am 25. und 26.12.2026 in einem Zug (Wunsch von Fidel), Test am iPhone steht aus.** Am Mac nachgemessen: Der Druckbogen hat exakt 63 × 88 mm je Karte, und eine Sicherung ließ sich nach dem Leeren des Speichers byte-genau einlesen.

**Phase 3 – Sammlung.** Raster, Detail, Ort, Löschen mit Rückgängig, Einstellungen. *Fertig, wenn:* „Standort merken“ wirkt, 100 Testkarten ruckelfrei scrollen und alles einen Neustart übersteht.

**Phase 4 – Orte und Weltkarte.** Weltkarte mit Stapeln, Standort von Hand setzen und ändern. *Fertig, wenn:* 100 Testkarten auf der Weltkarte flüssig zoomen, eine Karte ohne Standort nachträglich einen bekommt und die App mit abgelehntem Standort ohne Einschränkung läuft.

**Phase 5 – Export und Sicherung.** Alle drei Ausgaben, dazu Sicherung als Datei und Wiederherstellen. *Fertig, wenn:* ein ausgedruckter Bogen mit dem Lineal 63 × 88 mm misst, eine Karte in eine Hülle passt und eine Sicherung sich nach dem Löschen der App vollständig einlesen lässt.

**Phase 6 – 9,99-€-Prüfung.** Liste „Was nativ heißt“ Punkt für Punkt am iPhone durchgehen, Icon, Startbild, Fehlerfälle (kein Netz, Kamera abgelehnt, Speicher voll). *Fertig, wenn:* jeder Punkt abgehakt oder bewusst gestrichen ist.
