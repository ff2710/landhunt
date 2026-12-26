import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { Button } from "./Button";
import { getCameraState, startCamera, subscribeCamera } from "./camera";
import {
  composeCard,
  cutHole,
  grabFrame,
  loadCard,
  makeThumbnail,
  releaseCanvas,
  toBlob,
} from "./card";
import { useThumb } from "./CardGrid";
import { CardPicker } from "./CardPicker";
import { CollectionScreen } from "./CollectionScreen";
import { addItem, loadCollection, putThumb, showLocation, useCollection } from "./collection";
import {
  addLocation,
  saveCapture,
  type Capture,
  type CardInfo,
  type SavedCard,
} from "./db";
import { frameOf, type Frame } from "./frames";
import { cardRectInPhoto, percentOf, windowRect, type Rect, type Size } from "./geometry";
import { CARD, LiveCard } from "./LiveCard";
import { LAND_COLORS } from "./lands";
import { locate } from "./location";
import type { Land } from "./scryfall";
import { readSelection, writeSelection } from "./selection";
import { MOVE_MS, ShotCard, type Pose } from "./ShotCard";
import { UndoToast } from "./UndoToast";
import { useSettled } from "./useSettled";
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
/** Eine Karte, die gerade als Objekt zu sehen ist. */
type Shot = { id: string; canvas: HTMLCanvasElement; pose: Pose; draft: Draft };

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
  const { items } = useCollection();
  /** Schon getippter Ortsname. „Nochmal“ behält ihn für den nächsten Versuch. */
  const typedPlace = useRef("");
  useEffect(() => {
    // Beim nächsten Mal bist du vermutlich woanders
    const forget = () => document.visibilityState === "hidden" && (typedPlace.current = "");
    document.addEventListener("visibilitychange", forget);
    return () => document.removeEventListener("visibilitychange", forget);
  }, []);
  const [announcement, setAnnouncement] = useState("");
  const thumb = useThumb(items?.[0]?.id);
  const [collectionOpen, setCollectionOpen] = useState(false);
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

  useEffect(() => void loadCollection(), []);

  function capture() {
    const video = videoRef.current;
    if (!cameraReady || held || !video || !card) return;
    if (camera.stream?.getVideoTracks()[0]?.muted) {
      setMessage("Die Kamera ist gerade unterbrochen. Warte kurz und lös noch einmal aus.");
      return;
    }
    setMessage(null);
    setAnnouncement("");
    try {
      const picture = grabFrame(video);
      const photoSize = { w: picture.width, h: picture.height };
      const cardRect = cardRectInPhoto(CARD, frame, photoSize);
      const canvas = composeCard(picture, card.holed, cardRect, frame);
      // Das Speichern des Kamerabilds läuft nebenher, damit die Karte sofort reagiert.
      const photo = toBlob(picture, "image/jpeg");
      photo.catch(() => {}); // wird in keep() behandelt
      const draft = { createdAt: Date.now(), card: card.saved, picture, photo, photoSize, cardRect };
      setShot({ id: crypto.randomUUID(), canvas, pose: "held", draft });
    } catch {
      setMessage("Die Aufnahme hat nicht geklappt. Versuch es noch einmal.");
    }
  }

  /** Lässt die Karte zu `pose` fliegen und räumt sie danach weg. Wurde inzwischen wieder ausgelöst, bleibt das Neue stehen. */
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
    try {
      const { createdAt, card, picture, photoSize, cardRect } = draft;
      const photo = await draft.photo.catch(() => toBlob(picture, "image/jpeg"));
      capture = { id: current.id, createdAt, photo, photoSize, cardRect, cardId: card.cardId };
      if (place) capture.place = place;
      await saveCapture(capture, card);
      // Das Vorschaubild ist Beiwerk. Fehlt es, rechnet die Sammlung es später neu.
      await makeThumbnail(canvas).then(
        (image) => putThumb(capture.id, image),
        () => {},
      );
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

    typedPlace.current = "";
    setAnnouncement("Karte gespeichert");
    void navigator.storage?.persist?.().catch(() => {});
    void rememberLocation(capture);
    await send(current, "thumb");
    releaseCanvas(canvas);
    const { photo: _photo, ...info } = capture;
    const { image: _image, ...card } = draft.card;
    addItem({ ...info, card });
  }

  /** Trägt den Standort nach. Die Karte ist da schon gespeichert. */
  async function rememberLocation(capture: Capture) {
    const { id } = capture;
    const location = await locate(capture.createdAt);
    if (!location) return;
    const stored = await addLocation(id, location).catch(() => false);
    if (!stored) return;
    capture.location = location; // falls die Karte noch fliegt und erst gleich zur letzten wird
    showLocation(id, location);
  }

  // Nach „Behalten“ und „Nochmal“ steht der Fokus wieder auf dem Auslöser
  const shutterRef = useRef<HTMLButtonElement>(null);
  const wasHeld = useRef(false);
  useEffect(() => {
    if (wasHeld.current && !held) shutterRef.current?.focus({ preventScroll: true });
    wasHeld.current = held !== null;
  }, [held]);

  const covered = held !== null || pickerTop !== null || collectionOpen;
  return (
    <>
    <main data-theme="dark" inert={collectionOpen} className="fixed inset-0 overflow-hidden bg-black text-label">
      <div className="absolute inset-0 flex flex-col items-center pt-[var(--safe-top)] pb-[var(--safe-bottom)]">
        <div ref={cardBoxRef} className="card-box relative shrink-0">
          <LiveCard
            camera={camera}
            videoRef={videoRef}
            card={card?.holed ?? null}
            frame={frame}
            paused={held !== null || collectionOpen}
            onReadyChange={setCameraReady}
          />
          {camera.status === "error" ? (
            <Notice frame={frame} text={camera.error ?? ""} action={camera.denied ? "Neu laden" : "Kamera starten"} onAction={() => (camera.denied ? location.reload() : void startCamera())} />
          ) : (
            cardFailed &&
            pickerTop === null && (
              <Notice
                frame={frame}
                text="Die Karte konnte nicht geladen werden. Bist du online?"
                action="Noch einmal laden"
                onAction={() => void select(wanted)}
              />
            )
          )}
        </div>

        <div className="relative flex w-full flex-1 items-center justify-between px-8" inert={covered}>
          <p role="status" className="sr-only">
            {announcement}
          </p>
          {!message && !held && items?.length === 0 && card && cameraReady && (
            <p className="fade-in absolute inset-x-8 top-1 text-center text-[13px] leading-snug text-neutral-300">
              Such dir ein Land, halt die Karte davor und lös aus.
            </p>
          )}
          {message && !held && (
            <p role="alert" className="fade-in absolute inset-x-8 top-1 text-center text-[13px] text-neutral-300">
              {message}
            </p>
          )}
          <button
            ref={thumbRef}
            type="button"
            aria-label="Sammlung"
            onClick={() => {
              setMessage(null);
              setCollectionOpen(true);
            }}
            className={`pressable relative rounded-[3px] after:absolute after:-inset-2 ${thumb ? "" : "border-2 border-dashed border-white/40"}`}
            style={{ width: THUMB_WIDTH, aspectRatio: "744 / 1040" }}
          >
            {thumb && <img src={thumb} alt="" draggable={false} className="size-full rounded-[3px] ring-1 ring-white/25" />}
          </button>
          <button
            ref={shutterRef}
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
            className="pressable relative flex h-16 items-center justify-end after:absolute after:-inset-1"
            style={{ width: THUMB_WIDTH }}
          >
            <CardIcon color={LAND_COLORS[(card?.saved ?? wanted).name as Land]} />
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
        />
      )}

      <div
        className={`absolute inset-0 bg-neutral-800 transition-opacity duration-300 ${held ? "" : "pointer-events-none opacity-0"}`}
      />

      {held && (
        <KeepPanel
          key={held.id}
          busy={busy}
          message={message}
          typedPlace={typedPlace}
          keyboard={area.keyboard}
          onDiscard={() => void discard(held, held.draft)}
          onKeep={(place) => void keep(held, held.draft, place)}
        />
      )}

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center pt-[var(--safe-top)]">
        <div className="card-box relative shrink-0">
          {shot && (
            <ShotCard
              key={shot.id}
              canvas={shot.canvas}
              pose={shot.pose}
              thumbRef={thumbRef}
              area={area}
              panelHeight={area.keyboard > 0 ? PANEL_HEIGHT_TYPING : PANEL_HEIGHT}
            />
          )}
        </div>
      </div>
    </main>
    {collectionOpen ? (
      <CollectionScreen onClosed={() => setCollectionOpen(false)} />
    ) : (
      !held && pickerTop === null && (
        // Unter der Karte, wo der Platz reicht
        <UndoToast className="top-[calc(var(--safe-top)+8px)] px-4 [@media(min-height:780px)]:top-[min(calc(var(--safe-top)+100vw*1040/744+8px),calc(100dvh-var(--safe-bottom)-178px))]" />
      )
    )}
    </>
  );
}

const panel = "fade-in absolute inset-x-0 bottom-0 z-10 mx-auto flex max-w-md flex-col justify-end gap-3 px-4";
const panelBottom = "pb-[calc(var(--safe-bottom)+12px)]";

function KeepPanel(props: {
  busy: boolean;
  message: string | null;
  typedPlace: RefObject<string>;
  keyboard: number;
  onDiscard: () => void;
  onKeep: (place: string) => void;
}) {
  const [place, setPlace] = useState(props.typedPlace.current);
  const { settled, guard } = useSettled(400);
  const { keyboard } = props;
  return (
    <form
      {...guard}
      className={`${panel} ${keyboard > 0 ? "pb-3" : panelBottom} bg-neutral-800 pt-3 transition-transform duration-200`}
      style={{ transform: `translateY(${-keyboard}px)`, pointerEvents: settled ? undefined : "none" }}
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
        onChange={(event) => {
          setPlace(event.target.value);
          props.typedPlace.current = event.target.value;
        }}
        // iOS lässt die Seite sonst manchmal verschoben stehen. Verzögert, damit ein Tipp auf einen Knopf noch trifft.
        onBlur={() => setTimeout(() => window.scrollTo(0, 0), 0)}
        // Ohne das Wort „Ort“: Sonst hält iOS es für ein Adressfeld und bietet die eigene Adresse an.
        aria-label="Wo war das?"
        placeholder="Wo war das? (optional)"
        name="landhunt-notiz"
        enterKeyHint="done"
        autoComplete="off"
        maxLength={80}
        className="h-11 rounded-[12px] bg-white/10 px-4 text-[17px] caret-white outline-none placeholder:text-neutral-300 focus:bg-white/15"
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

/** Zwei Karten hintereinander, das Fenster in der Farbe des gewählten Lands. */
function CardIcon({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 34 40" aria-hidden className="h-12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M10 6V4.5A2.5 2.5 0 0 1 12.5 2H29.5A2.5 2.5 0 0 1 32 4.5V29.5A2.5 2.5 0 0 1 29.5 32H27" opacity="0.55" />
      <rect x="2" y="8" width="23" height="30" rx="2.5" />
      <rect x="6" y="12.5" width="15" height="11" rx="1" fill={color} stroke="none" />
    </svg>
  );
}

/** Hinweis genau im Fenster der Karte, dort wo sonst die Kamera zu sehen ist. */
function Notice(props: { frame: Frame; text: string; action: string; onAction: () => void }) {
  return (
    <div
      role="alert"
      className="fade-in absolute flex flex-col items-center justify-center gap-4 bg-neutral-900 px-5 text-center text-[15px] leading-snug"
      style={percentOf(windowRect(CARD, props.frame), CARD)}
    >
      <p>{props.text}</p>
      <Button onClick={props.onAction}>{props.action}</Button>
    </div>
  );
}
