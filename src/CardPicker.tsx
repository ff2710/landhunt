import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getPrints } from "./catalog";
import type { CardInfo } from "./db";
import { FRAME_IDS, frameOf, type FrameId } from "./frames";
import { Hint } from "./Hint";
import { Icon } from "./Icon";
import { percentOf, windowRect } from "./geometry";
import { CARD } from "./LiveCard";
import { LAND_COLORS } from "./lands";
import { groupBySet, imageUrl, LANDS, searchSets, symbolUrl, type Land, type Print, type SetGroup } from "./scryfall";
import { Sheet, type SheetHandle } from "./Sheet";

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
};

/** Land, dann Rahmen, dann Set. Jede Wahl wechselt sofort die Karte dahinter. */
export function CardPicker({ selected, status, onSelect, onClosed, restingTop }: Props) {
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
        if (request !== newest.current) return;
        setListFailed(true);
        sheet.current?.expand(); // halb offen wäre auf kleinen iPhones der Knopf nicht zu sehen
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
    <Sheet ref={sheet} label="Kartenwahl" resting={restingTop} onClosed={onClosed}>
      {({ bottomPadding }) => (
        <>
          <div role="radiogroup" aria-label="Land" className="flex shrink-0 justify-between px-4 pb-2">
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
                <span className={`text-[13px] ${name === land ? "font-semibold" : "text-secondary"}`}>{name}</span>
              </button>
            ))}
          </div>

          <div
            data-scroll
            className="scroll-area min-h-0 flex-1 px-4"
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
                  <span className={`text-[13px] ${id === frame ? "font-semibold" : "text-secondary"}`}>ab {id}</span>
                </button>
              ))}
            </div>

            <div className="sticky top-0 z-10 bg-page pb-2">
              <Icon name="search" className="pointer-events-none absolute top-2.5 left-3 size-6 text-secondary" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onFocus={(event) => {
                  sheet.current?.expand();
                  // Suchfeld nach oben holen, damit über der Tastatur Platz für Treffer bleibt
                  const field = event.currentTarget.parentElement!;
                  const scroller = field.closest<HTMLElement>("[data-scroll]")!;
                  scroller.scrollTo({ top: field.offsetTop - scroller.offsetTop });
                }}
                onBlur={() => setTimeout(() => window.scrollTo(0, 0), 0)}
                onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
                aria-label="Set suchen"
                placeholder="Set suchen"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-11 w-full appearance-none rounded-[12px] bg-raised pr-11 pl-11 text-[17px] caret-white outline-none placeholder:text-secondary"
              />
              {search && (
                <button type="button" aria-label="Suche löschen" onClick={() => setSearch("")} className="pressable absolute top-0 right-0 flex size-11 items-center justify-center text-secondary">
                  <Icon name="close" className="size-5" />
                </button>
              )}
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
      className={`relative block w-[58px] overflow-hidden rounded-[4px] bg-raised ${active ? "ring-2 ring-white" : "ring-1 ring-white/15"}`}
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
      <span className="absolute bg-page" style={percentOf(windowRect(CARD, frameOf({ set: "ice", frame })), CARD)} />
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
    <li className="border-b border-line last:border-0">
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
          <span className={`block text-[17px] leading-snug ${current ? "font-semibold" : ""}`}>{group.setName}</span>
          <span className="block text-[13px] text-secondary">
            {group.year}
            {group.whiteBorder && " · weißer Rand"}
            {group.prints.length > 1 && ` · ${group.prints.length} Karten`}
          </span>
        </span>
        {current && status === "loading" && (
          <span role="status" className="shrink-0 animate-pulse text-[15px] text-secondary motion-reduce:animate-none">
            Lädt …
          </span>
        )}
        {current && status === "failed" && <span className="shrink-0 text-[15px] text-secondary">Nicht geladen</span>}
        {current && status === "shown" && <Icon name="check" />}
      </button>
      {current && (
        <div className="pb-3 pl-9">
          {group.prints.length > 1 && <p className="pb-1.5 text-[13px] text-secondary">Motiv</p>}
          {group.prints.length > 1 && (
            <div role="radiogroup" aria-label="Motiv, nach Kartennummer" className="mb-2 flex flex-wrap gap-2">
              {group.prints.map((print) => (
                <button
                  key={print.cardId}
                  type="button"
                  role="radio"
                  aria-checked={print === current}
                  onClick={() => print !== current && onSelect(print)}
                  className={`pressable h-11 min-w-14 rounded-[10px] px-3 text-[15px] tabular-nums ${print === current ? "bg-label font-semibold text-page" : "bg-raised"}`}
                >
                  {print.collectorNumber}
                </button>
              ))}
            </div>
          )}
          <p className="text-[13px] text-secondary">Illustriert von {current.artist}</p>
        </div>
      )}
    </li>
  );
}

/** Umrisse der Zeilen, bis die Liste da ist. */
function Placeholder() {
  return (
    <div role="status" aria-label="Sets werden geladen">
      {[60, 45, 70, 52, 64].map((width) => (
        <div key={width} className="flex h-[57px] items-center gap-3">
          <span className="size-6 rounded-full bg-raised" />
          <span className="h-4 rounded bg-raised" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  );
}
