import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./Button";
import { getPrints } from "./catalog";
import type { CardInfo } from "./db";
import { FRAME_IDS, frameOf, type FrameId } from "./frames";
import { percentOf, windowRect } from "./geometry";
import { CARD } from "./LiveCard";
import { groupBySet, imageUrl, LANDS, searchSets, symbolUrl, type Land, type Print, type SetGroup } from "./scryfall";
import { Sheet, type SheetHandle } from "./Sheet";
import type { VisibleArea } from "./useVisibleArea";

export const LAND_COLORS: Record<Land, string> = {
  Plains: "#efe3b4",
  Island: "#4a9ad4",
  Swamp: "#8a7f94",
  Mountain: "#dc5f45",
  Forest: "#4a9a63",
};

/** Je Land und Rahmen eine Beispielkarte für die kleinen Vorschauen, beim Rahmen 1993 aus Ice Age. */
const SAMPLES: Record<FrameId, Record<Land, string>> = {
  "1993": {
    Plains: "27ac1fc7-0698-4a94-8353-cc4c13bd6ffa",
    Island: "82f11c42-9d67-4833-9519-e165e6a7e9c4",
    Swamp: "ddca7e2e-bb0a-47ed-ade3-31900da992dc",
    Mountain: "17ac61e4-b543-4c37-9bfa-43f0c928152d",
    Forest: "768c4d8f-5700-4f0a-9ff2-58422aeb1dac",
  },
  "1997": {
    Plains: "11f87b5c-78b4-443c-ad92-f37bb62d0bbe",
    Island: "43297ca7-846c-4bc4-a347-997279bc73d6",
    Swamp: "f7f24df7-65c6-4488-967a-e847bdec7db0",
    Mountain: "29b39c91-e367-487d-9820-893870df23b1",
    Forest: "0b43815e-8b8a-4745-bdf3-f72c8d60c48c",
  },
  "2003": {
    Plains: "f0b68c00-59ed-410f-87fe-b411f07662e3",
    Island: "f3d3de4f-dfef-4c04-a297-4fd90884087e",
    Swamp: "0eed3360-1634-4e60-b24d-4128c4896994",
    Mountain: "91df0ada-4828-41ca-9000-5132fcb29e6b",
    Forest: "40d4cf1d-6101-40e7-8e0a-a6ad5bd5d3fc",
  },
  "2015": {
    Plains: "eb17acb3-0765-4703-a03d-6867a2f59db2",
    Island: "90520e73-5c7e-4735-a16d-f737e1a230cf",
    Swamp: "058ebefe-ad31-430b-b298-c9df929e03cc",
    Mountain: "a4f7b582-dc68-4d12-bebd-baf79fd226f0",
    Forest: "060fa791-ccae-42df-b01c-2d4446d78422",
  },
};

type Props = {
  selected: CardInfo;
  /** Zustand der gewählten Karte: schon zu sehen, unterwegs oder gescheitert */
  status: "shown" | "loading" | "failed";
  onSelect: (card: CardInfo) => void;
  onClosed: () => void;
  restingTop: number;
  area: VisibleArea;
};

/** Land, dann Rahmen, dann Set. Jede Wahl wechselt sofort die Karte dahinter. */
export function CardPicker({ selected, status, onSelect, onClosed, restingTop, area }: Props) {
  const sheet = useRef<SheetHandle>(null);
  const [land, setLand] = useState(selected.name as Land);
  const [frame, setFrame] = useState<FrameId>(selected.frame);
  const [prints, setPrints] = useState<Print[] | null>(null);
  /** Das gewählte Set steht oben. Beim Antippen eines anderen springt die Liste nicht um. */
  const [topSet, setTopSet] = useState(selected.set);
  const [listFailed, setListFailed] = useState(false);
  const [search, setSearch] = useState("");
  const newest = useRef(0);

  // Nach dem Schließen darf eine spät eintreffende Liste die Karte nicht mehr wechseln.
  useEffect(
    () => () => {
      newest.current++;
    },
    [],
  );

  /** Lädt die Liste. `pick`: danach eine Karte wählen, möglichst aus demselben Set wie bisher. */
  const show = useCallback(
    async (land: Land, frame: FrameId, like: { set: string; whiteBorder?: boolean }, pick = true) => {
      const request = ++newest.current;
      setLand(land);
      setFrame(frame);
      setPrints(null);
      setListFailed(false);
      try {
        const list = await getPrints(land, frame);
        if (request !== newest.current) return;
        setPrints(list);
        const groups = groupBySet(list);
        const sameSet = groups.filter((group) => group.set === like.set);
        const group = sameSet.find((group) => group.whiteBorder === like.whiteBorder) ?? sameSet[0] ?? groups[0];
        if (!group) return;
        setTopSet(group.set);
        if (pick) onSelect(group.prints[0]);
      } catch {
        if (request === newest.current) setListFailed(true);
      }
    },
    [onSelect],
  );

  // Beim Öffnen die Liste zur aktuellen Karte zeigen, ohne etwas zu wechseln
  const initial = useRef(selected);
  useEffect(() => {
    const { name, frame } = initial.current;
    void show(name as Land, frame, initial.current, false);
  }, [show]);

  /** Die gewählte Karte aus der Liste. Dort steht auch, ob sie einen weißen Rand hat. */
  const current = prints?.find((print) => print.cardId === selected.cardId) ?? selected;

  const groups = useMemo(() => {
    const all = groupBySet(prints ?? []);
    return [...all.filter((group) => group.set === topSet), ...all.filter((group) => group.set !== topSet)];
  }, [prints, topSet]);
  const visible = useMemo(() => searchSets(groups, search), [groups, search]);

  return (
    <Sheet ref={sheet} label="Kartenwahl" restingTop={restingTop} area={area} onClosed={onClosed}>
      {(bottomPadding) => (
        <>
          <div role="radiogroup" aria-label="Land" className="flex shrink-0 justify-between px-5 pb-2">
            {LANDS.map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={name === land}
                onClick={() => name !== land && void show(name, frame, current)}
                className="pressable flex w-16 flex-col items-center gap-1"
              >
                <span
                  className={`flex size-10 items-center justify-center rounded-full border-2 ${name === land ? "border-white" : "border-transparent"}`}
                >
                  <span className="size-[30px] rounded-full" style={{ backgroundColor: LAND_COLORS[name] }} />
                </span>
                <span className={`text-[13px] ${name === land ? "font-semibold" : "text-neutral-400"}`}>{name}</span>
              </button>
            ))}
          </div>

          <div
            data-scroll
            className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-5"
            style={{ paddingBottom: `calc(${bottomPadding}px + var(--safe-bottom) + 12px)` }}
          >
            <div role="radiogroup" aria-label="Rahmen" className="flex justify-between pt-1 pb-3">
              {FRAME_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={id === frame}
                  aria-label={`Rahmen ab ${id}`}
                  onClick={() => id !== frame && void show(land, id, current)}
                  className="pressable flex w-[70px] flex-col items-center gap-1.5"
                >
                  <FramePreview id={SAMPLES[id][land]} frame={id} active={id === frame} />
                  <span className={`text-[13px] ${id === frame ? "font-semibold" : "text-neutral-400"}`}>ab {id}</span>
                </button>
              ))}
            </div>

            <div className="sticky top-0 z-10 bg-neutral-900 pb-2">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onFocus={() => sheet.current?.expand()}
                onBlur={() => setTimeout(() => window.scrollTo(0, 0), 0)}
                onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                aria-label="Set suchen"
                placeholder="Set suchen"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-11 w-full appearance-none rounded-[12px] bg-neutral-800 px-4 text-[17px] caret-white outline-none placeholder:text-neutral-400"
              />
            </div>

            {status === "failed" && (
              <Hint
                text="Diese Karte konnte nicht geladen werden. Bist du online?"
                action="Noch einmal laden"
                onAction={() => onSelect(selected)}
              />
            )}
            {listFailed ? (
              <Hint
                text="Die Sets konnten nicht geladen werden. Bist du online?"
                action="Noch einmal laden"
                onAction={() => void show(land, frame, current)}
              />
            ) : !prints ? (
              <Placeholder />
            ) : visible.length === 0 ? (
              <Hint text={`Kein Set passt zu „${search.trim()}“.`} action="Suche löschen" onAction={() => setSearch("")} />
            ) : (
              <ul>
                {visible.map((group) => (
                  <SetRow
                    key={`${group.set} ${group.whiteBorder}`}
                    group={group}
                    selectedId={selected.cardId}
                    status={status}
                    onSelect={onSelect}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Kleine Karte mit ausgeschnittenem Fenster. Verdeckt nur das Artwork, nie die Künstlerzeile. */
function FramePreview({ id, frame, active }: { id: string; frame: FrameId; active: boolean }) {
  return (
    <span
      className={`relative block w-[58px] overflow-hidden rounded-[4px] bg-neutral-800 ${active ? "ring-2 ring-white" : "ring-1 ring-white/15"}`}
      style={{ aspectRatio: "744 / 1040" }}
    >
      <img
        key={id}
        src={imageUrl(id, "small")}
        crossOrigin="anonymous"
        alt=""
        draggable={false}
        className="fade-in size-full"
      />
      <span className="absolute bg-neutral-900" style={percentOf(windowRect(CARD, frameOf({ set: "ice", frame })), CARD)} />
    </span>
  );
}

function SetRow(props: {
  group: SetGroup;
  selectedId: string;
  status: Props["status"];
  onSelect: (card: CardInfo) => void;
}) {
  const { group, selectedId, status, onSelect } = props;
  const current = group.prints.find((print) => print.cardId === selectedId);
  return (
    <li className="border-b border-white/10 last:border-0">
      <button
        type="button"
        aria-pressed={Boolean(current)}
        onClick={() => (!current || status === "failed") && onSelect(current ?? group.prints[0])}
        className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left active:opacity-60"
      >
        <img
          src={symbolUrl(group.set)}
          crossOrigin="anonymous"
          alt=""
          loading="lazy"
          draggable={false}
          onError={(event) => (event.currentTarget.style.visibility = "hidden")}
          className="size-6 shrink-0 object-contain invert"
        />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[17px] ${current ? "font-semibold" : ""}`}>{group.setName}</span>
          <span className="block text-[13px] text-neutral-400">
            {group.year}
            {group.whiteBorder && " · weißer Rand"}
            {group.prints.length > 1 && ` · ${group.prints.length} Karten`}
          </span>
        </span>
        {current && status === "loading" && (
          <span role="status" className="shrink-0 animate-pulse text-[15px] text-neutral-300 motion-reduce:animate-none">
            Lädt …
          </span>
        )}
        {current && status === "failed" && <span className="shrink-0 text-[15px] text-neutral-300">Nicht geladen</span>}
        {current && status === "shown" && <Check />}
      </button>
      {current && (
        <div className="pb-3 pl-9">
          {group.prints.length > 1 && (
            <div role="radiogroup" aria-label="Kartennummer" className="mb-2 flex flex-wrap gap-2">
              {group.prints.map((print) => (
                <button
                  key={print.cardId}
                  type="button"
                  role="radio"
                  aria-checked={print === current}
                  onClick={() => print !== current && onSelect(print)}
                  className={`pressable h-11 min-w-14 rounded-[10px] px-3 text-[15px] tabular-nums ${print === current ? "bg-white font-semibold text-black" : "bg-neutral-800"}`}
                >
                  {print.collectorNumber}
                </button>
              ))}
            </div>
          )}
          <p className="text-[13px] text-neutral-400">Illustriert von {current.artist}</p>
        </div>
      )}
    </li>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function Hint(props: { text: string; action: string; onAction: () => void }) {
  return (
    <div role="alert" className="fade-in flex flex-col items-center gap-3 py-5 text-center text-[17px] leading-snug">
      <p>{props.text}</p>
      <Button onClick={props.onAction}>{props.action}</Button>
    </div>
  );
}

/** Umrisse der Zeilen, bis die Liste da ist. */
function Placeholder() {
  return (
    <div role="status" aria-label="Sets werden geladen">
      {[60, 45, 70, 52, 64].map((width) => (
        <div key={width} className="flex h-[57px] items-center gap-3">
          <span className="size-6 rounded-full bg-neutral-800" />
          <span className="h-4 rounded bg-neutral-800" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  );
}
