import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "./Button";
import { getCameraState, startCamera, subscribeCamera } from "./camera";
import {
  composeCard,
  cutHole,
  grabFrame,
  loadCard,
  makeThumbnail,
  releaseCanvas,
  renderCapture,
  toBlob,
} from "./card";
import { CardPicker, LAND_COLORS } from "./CardPicker";
import {
  addLocation,
  getCard,
  getLatestCapture,
  saveCapture,
  type Capture,
  type CardInfo,
  type SavedCard,
} from "./db";
import { frameOf } from "./frames";
import { cardRectInPhoto, type Rect, type Size } from "./geometry";
import { CARD, LiveCard } from "./LiveCard";
import { locate } from "./location";
import type { Land } from "./scryfall";
import { readSelection, writeSelection } from "./selection";
import { shareFile } from "./share";
import { MOVE_MS, ShotCard, type Pose } from "./ShotCard";
import { useVisibleArea } from "./useVisibleArea";

const PANEL_HEIGHT = 168;
/** Bei offener Tastatur fällt der Abstand zum unteren Bildschirmrand weg. */
const PANEL_HEIGHT_TYPING = 130;
const THUMB_WIDTH = 46;

/** Frisch ausgelöst, noch nicht behalten. */
type Draft = {
  createdAt: number;
  /** Die Karte beim Auslösen, auch wenn danach noch eine andere fertig lädt */
  card: SavedCard;
  /** Volles Kamerabild. Bleibt bis zum Behalten oder Verwerfen, damit ein Fehler es nicht verliert. */
  picture: HTMLCanvasElement;
  /** Dasselbe als JPEG, läuft ab dem Auslösen nebenher */
  photo: Promise<Blob>;
  photoSize: Size;
  cardRect: Rect;
};
/** Behalten und gespeichert. */
type Kept = { capture: Capture; card: SavedCard; canvas: HTMLCanvasElement; thumbnail: string };
/** Eine Karte, die gerade als Objekt zu sehen ist. */
type Shot = { id: string; canvas: HTMLCanvasElement; from: Pose; pose: Pose; draft: Draft | null };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function CameraScreen() {
  const camera = useSyncExternalStore(subscribeCamera, getCameraState);
  const videoRef = useRef<HTMLVideoElement>(null);
  const thumbRef = useRef<HTMLButtonElement>(null);
  const [card, setCard] = useState<{ saved: SavedCard; holed: HTMLCanvasElement } | null>(null);
  /** Die gewünschte Karte. `card` zieht nach, sobald sie geladen ist. */
  const [wanted, setWanted] = useState<CardInfo>(readSelection);
  const [cardFailed, setCardFailed] = useState(false);
  const newestSelection = useRef(0);
  const holedRef = useRef<HTMLCanvasElement | null>(null);
  const cardBoxRef = useRef<HTMLDivElement>(null);
  /** Oberkante der Kartenwahl, `null` wenn sie zu ist */
  const [pickerTop, setPickerTop] = useState<number | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [shot, setShot] = useState<Shot | null>(null);
  const [last, setLast] = useState<Kept | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const area = useVisibleArea();

  const held = shot?.pose === "held" ? shot : null;

  const frame = frameOf(card?.saved ?? wanted);
  const cardStatus = cardFailed ? "failed" : card?.saved.cardId === wanted.cardId ? "shown" : "loading";

  /** Wechselt die Karte. Bis die neue da ist, bleibt die alte stehen. Bei schnellem Tippen gilt die letzte. */
  const select = useCallback(async (info: CardInfo) => {
    const request = ++newestSelection.current;
    setWanted(info);
    setCardFailed(false);
    try {
      const saved = await loadCard(info);
      if (request !== newestSelection.current) return;
      const holed = await cutHole(saved);
      if (request !== newestSelection.current) return releaseCanvas(holed);
      const old = holedRef.current;
      holedRef.current = holed;
      setCard({ saved, holed });
      writeSelection(saved);
      if (old) setTimeout(() => releaseCanvas(old), 1000); // erst wenn sie sicher nicht mehr zu sehen ist
    } catch {
      if (request === newestSelection.current) setCardFailed(true);
    }
  }, []);

  useEffect(() => {
    void select(readSelection());
    if (getCameraState().requests === 0) void startCamera();
  }, [select]);

  function openPicker() {
    const box = cardBoxRef.current?.getBoundingClientRect();
    if (!box) return;
    setMessage(null);
    // Knapp unter dem Fenster, damit man die Kamera weiter sieht
    setPickerTop(Math.round(box.top + box.height * 0.58));
  }

  const closePicker = useCallback(() => {
    setPickerTop(null);
    // Ließ sich die neue Karte nicht laden, gilt wieder die, die zu sehen ist.
    if (cardFailed && card) {
      setWanted(card.saved);
      setCardFailed(false);
    }
  }, [cardFailed, card]);

  // Letzte Aufnahme vom Gerät holen
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const capture = await getLatestCapture();
      const saved = capture && (await getCard(capture.cardId));
      if (!capture || !saved) return;
      const canvas = await renderCapture(capture, saved);
      const kept = { capture, card: saved, canvas, thumbnail: makeThumbnail(canvas, THUMB_WIDTH * 3) };
      if (!cancelled) setLast((current) => current ?? kept);
    })().catch(() => setMessage("Deine letzte Karte konnte nicht geladen werden."));
    return () => {
      cancelled = true;
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!cameraReady || held || !video || !card) return;
    if (camera.stream?.getVideoTracks()[0]?.muted) {
      setMessage("Die Kamera ist gerade unterbrochen. Warte kurz und lös noch einmal aus.");
      return;
    }
    setMessage(null);
    try {
      const picture = grabFrame(video);
      const photoSize = { w: picture.width, h: picture.height };
      const cardRect = cardRectInPhoto(CARD, frame, photoSize);
      const canvas = composeCard(picture, card.holed, cardRect, frame);
      // Das Speichern des Kamerabilds läuft nebenher, damit die Karte sofort reagiert.
      const photo = toBlob(picture, "image/jpeg");
      photo.catch(() => {}); // wird in keep() behandelt
      const draft = { createdAt: Date.now(), card: card.saved, picture, photo, photoSize, cardRect };
      setShot({ id: crypto.randomUUID(), canvas, from: "screen", pose: "held", draft });
    } catch {
      setMessage("Die Aufnahme hat nicht geklappt. Versuch es noch einmal.");
    }
  }

  /**
   * Lässt die Karte zu `pose` fliegen und räumt sie danach weg. Wurde inzwischen wieder ausgelöst
   * oder die Karte erneut geöffnet, bleibt das Neue stehen.
   */
  async function send(current: Shot, pose: Pose) {
    const moving = { ...current, pose };
    setShot(moving);
    await wait(MOVE_MS);
    setShot((now) => (now === moving ? null : now));
  }

  async function discard(current: Shot, draft: Draft) {
    setMessage(null);
    releaseCanvas(draft.picture);
    await send(current, "screen");
    releaseCanvas(current.canvas);
  }

  async function keep(current: Shot, draft: Draft, place: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const { canvas } = current;
    let capture: Capture;
    let thumbnail: string;
    try {
      const { createdAt, card, picture, photoSize, cardRect } = draft;
      const photo = await draft.photo.catch(() => toBlob(picture, "image/jpeg"));
      thumbnail = makeThumbnail(canvas, THUMB_WIDTH * 3);
      capture = { id: current.id, createdAt, photo, photoSize, cardRect, cardId: card.cardId };
      if (place) capture.place = place;
      await saveCapture(capture, card);
      releaseCanvas(picture);
    } catch (error) {
      const full = error instanceof DOMException && error.name === "QuotaExceededError";
      setMessage(
        full
          ? "Auf dem iPhone ist kein Platz mehr. Schaff etwas Platz und tippe noch einmal auf „Behalten“."
          : "Speichern hat nicht geklappt. Tippe noch einmal auf „Behalten“.",
      );
      return;
    } finally {
      setBusy(false);
    }

    void navigator.storage?.persist?.().catch(() => {});
    void rememberLocation(capture);
    await send(current, "thumb");
    if (last) releaseCanvas(last.canvas);
    setLast({ capture, card: draft.card, canvas, thumbnail });
  }

  /** Trägt den Standort nach. Die Karte ist da schon gespeichert. */
  async function rememberLocation(capture: Capture) {
    const { id } = capture;
    const location = await locate(capture.createdAt);
    if (!location) return;
    const stored = await addLocation(id, location).then(
      () => true,
      () => false,
    );
    if (!stored) return;
    capture.location = location; // falls die Karte noch fliegt und erst gleich zur letzten wird
    setLast((current) =>
      current?.capture.id === id ? { ...current, capture: { ...current.capture, location } } : current,
    );
  }

  const openLast = (kept: Kept) => {
    setMessage(null);
    setShot({ id: kept.capture.id, canvas: kept.canvas, from: "thumb", pose: "held", draft: null });
  };

  return (
    <main className="fixed inset-0 overflow-hidden bg-black">
      <div className="absolute inset-0 flex flex-col items-center pt-[var(--safe-top)] pb-[var(--safe-bottom)]">
        <div ref={cardBoxRef} className="card-box relative shrink-0">
          <LiveCard
            camera={camera}
            videoRef={videoRef}
            card={card?.holed ?? null}
            frame={frame}
            paused={held !== null}
            onReadyChange={setCameraReady}
          />
          {camera.status === "error" ? (
            <Notice text={camera.error ?? ""} action="Kamera starten" onAction={() => void startCamera()} />
          ) : (
            cardFailed &&
            pickerTop === null && (
              <Notice
                text="Die Karte konnte nicht geladen werden. Bist du online?"
                action="Noch einmal laden"
                onAction={() => void select(wanted)}
              />
            )
          )}
        </div>

        <div className="relative flex w-full flex-1 items-center justify-between px-8" inert={held !== null || pickerTop !== null}>
          {message && !held && (
            <p role="alert" className="fade-in absolute inset-x-8 top-1 text-center text-[13px] text-neutral-300">
              {message}
            </p>
          )}
          <button
            ref={thumbRef}
            type="button"
            aria-label="Letzte Karte ansehen"
            disabled={!last || held !== null || Boolean(shot?.draft)}
            onClick={() => last && openLast(last)}
            className="pressable relative rounded-[3px] after:absolute after:-inset-2"
            style={{ width: THUMB_WIDTH, aspectRatio: "744 / 1040" }}
          >
            {last && (
              <img
                src={last.thumbnail}
                alt=""
                draggable={false}
                className={`size-full rounded-[3px] ring-1 ring-white/25 ${shot && !shot.draft ? "opacity-0" : ""}`}
              />
            )}
          </button>
          <button
            type="button"
            aria-label="Auslösen"
            disabled={!cameraReady || !card || held !== null}
            onClick={capture}
            className="group flex size-[76px] items-center justify-center rounded-full border-4 border-white transition-opacity duration-200 disabled:opacity-40"
          >
            <span className="size-[60px] rounded-full bg-white transition-transform duration-100 motion-safe:group-active:scale-90 motion-reduce:group-active:opacity-70" />
          </button>
          <button
            type="button"
            aria-label="Karte wählen"
            onClick={openPicker}
            className="pressable relative flex h-16 items-center justify-center after:absolute after:-inset-1"
            style={{ width: THUMB_WIDTH }}
          >
            <CardIcon color={LAND_COLORS[wanted.name as Land]} />
            {card && cardStatus === "loading" && (
              <span role="status" className="absolute top-full animate-pulse text-[13px] whitespace-nowrap motion-reduce:animate-none">
                Lädt …
              </span>
            )}
          </button>
        </div>
      </div>

      {pickerTop !== null && (
        <CardPicker
          selected={wanted}
          status={cardStatus}
          onSelect={select}
          onClosed={closePicker}
          restingTop={pickerTop}
          area={area}
        />
      )}

      <div
        className={`absolute inset-0 bg-neutral-800 transition-opacity duration-300 ${held ? "" : "pointer-events-none opacity-0"}`}
      />

      {held &&
        (held.draft ? (
          <KeepPanel
            key={held.id}
            busy={busy}
            message={message}
            keyboard={area.keyboard}
            onDiscard={() => void discard(held, held.draft!)}
            onKeep={(place) => void keep(held, held.draft!, place)}
          />
        ) : (
          last && <LastPanel key={held.id} kept={last} onClose={() => void send(held, "thumb")} />
        ))}

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center pt-[var(--safe-top)]">
        <div className="card-box relative shrink-0">
          {shot && (
            <ShotCard
              key={shot.id}
              canvas={shot.canvas}
              from={shot.from}
              pose={shot.pose}
              thumbRef={thumbRef}
              area={area}
              panelHeight={area.keyboard > 0 ? PANEL_HEIGHT_TYPING : PANEL_HEIGHT}
            />
          )}
        </div>
      </div>
    </main>
  );
}

const panel = "fade-in absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-md flex-col justify-end gap-3 px-5";
const panelBottom = "pb-[calc(var(--safe-bottom)+12px)]";

function KeepPanel(props: {
  busy: boolean;
  message: string | null;
  keyboard: number;
  onDiscard: () => void;
  onKeep: (place: string) => void;
}) {
  const [place, setPlace] = useState("");
  const { keyboard } = props;
  return (
    <form
      className={`${panel} ${keyboard > 0 ? "pb-3" : panelBottom} bg-neutral-800 pt-3 transition-transform duration-200`}
      style={{ transform: `translateY(${-keyboard}px)` }}
      onSubmit={(event) => {
        event.preventDefault(); // „Fertig“ auf der Tastatur schließt nur die Tastatur
        (document.activeElement as HTMLElement | null)?.blur();
      }}
    >
      {props.message && (
        <p role="alert" className="text-center text-[15px] leading-snug text-neutral-200">
          {props.message}
        </p>
      )}
      <input
        value={place}
        onChange={(event) => setPlace(event.target.value)}
        // iOS lässt die Seite sonst manchmal verschoben stehen. Verzögert, damit ein Tipp auf einen Knopf noch trifft.
        onBlur={() => setTimeout(() => window.scrollTo(0, 0), 0)}
        // Ohne das Wort „Ort“: Sonst hält iOS es für ein Adressfeld und bietet die eigene Adresse an.
        aria-label="Wo war das?"
        placeholder="Wo war das? (optional)"
        name="landhunt-notiz"
        enterKeyHint="done"
        autoComplete="off"
        maxLength={80}
        className="h-11 rounded-[12px] bg-white/10 px-4 text-[17px] caret-white outline-none placeholder:text-neutral-400 focus:bg-white/15"
      />
      <div className="flex gap-3">
        <Button className="flex-1" disabled={props.busy} onClick={props.onDiscard}>
          Nochmal
        </Button>
        <Button primary className="flex-1" disabled={props.busy} onClick={() => props.onKeep(place.trim())}>
          Behalten
        </Button>
      </div>
    </form>
  );
}

const dateFormat = new Intl.DateTimeFormat("de-DE", { dateStyle: "long", timeStyle: "short" });

function LastPanel({ kept, onClose }: { kept: Kept; onClose: () => void }) {
  const { capture, card, canvas } = kept;
  const [file, setFile] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);

  // Vorab erzeugen: iOS öffnet das Teilen-Menü nur direkt beim Antippen.
  useEffect(() => {
    let cancelled = false;
    toBlob(canvas, "image/png").then(
      (blob) => !cancelled && setFile(blob),
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [canvas]);

  const place = capture.place ?? (capture.location ? "Standort gespeichert" : "Ohne Ort");
  return (
    <div className={`${panel} ${panelBottom}`}>
      <div className="text-center">
        <p className="truncate text-[17px] font-semibold">{place}</p>
        <p className="text-[13px] text-neutral-400">{dateFormat.format(capture.createdAt)}</p>
        <p className="text-[13px] text-neutral-400">
          {failed ? "Teilen hat nicht geklappt." : `Foto: eigene Aufnahme, Originalkarte illustriert von ${card.artist}`}
        </p>
      </div>
      <div className="flex gap-3">
        <Button
          className="flex-1"
          disabled={!file}
          onClick={() => {
            setFailed(false);
            if (file) shareFile(file, `landhunt-${card.name.toLowerCase()}.png`).catch(() => setFailed(true));
          }}
        >
          Teilen
        </Button>
        <Button primary className="flex-1" onClick={onClose}>
          Fertig
        </Button>
      </div>
    </div>
  );
}

/** Zwei Karten hintereinander, das Fenster in der Farbe des gewählten Lands. */
function CardIcon({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 34 40" aria-hidden className="h-10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M10 6V4.5A2.5 2.5 0 0 1 12.5 2H29.5A2.5 2.5 0 0 1 32 4.5V29.5A2.5 2.5 0 0 1 29.5 32H27" opacity="0.55" />
      <rect x="2" y="8" width="23" height="30" rx="2.5" />
      <rect x="6" y="12.5" width="15" height="11" rx="1" fill={color} stroke="none" />
    </svg>
  );
}

function Notice(props: { text: string; action: string; onAction: () => void }) {
  return (
    <div
      role="alert"
      className="fade-in absolute inset-x-6 top-1/4 flex flex-col items-center gap-4 rounded-[20px] bg-neutral-800 p-5 text-center text-[17px] leading-snug"
    >
      <p>{props.text}</p>
      <Button onClick={props.onAction}>{props.action}</Button>
    </div>
  );
}
