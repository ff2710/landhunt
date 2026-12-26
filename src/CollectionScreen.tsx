import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./Button";
import { CardGrid } from "./CardGrid";
import { CardViewer } from "./CardViewer";
import { loadCollection, removeItems, useCollection, type Item } from "./collection";
import { ExportSheet } from "./ExportSheet";
import { countCards, formatMonth } from "./format";
import { Hint } from "./Hint";
import { Icon } from "./Icon";
import { LAND_COLORS } from "./lands";
import { PlaceEditor } from "./PlaceEditor";
import { LANDS, type Land } from "./scryfall";
import { BackButton, Header, Pill, Segments, TextButton } from "./SheetHeader";
import { BackupFileInput, SettingsSheet } from "./SettingsSheet";
import { Sheet, type SheetHandle } from "./Sheet";
import { UndoToast } from "./UndoToast";
import { WorldMap } from "./WorldMap";

/** Eine Auswahl von Karten, die als eigenes Raster aufgeht (Stapel der Weltkarte oder alle ohne Standort). */
type Stack = { title: string; ids: string[] | "unlocated" };

export function CollectionScreen({ onClosed }: { onClosed: () => void }) {
  const { items, failed } = useCollection();
  const sheet = useRef<SheetHandle>(null);
  const [view, setView] = useState<"grid" | "map">("grid");
  const [land, setLand] = useState<Land | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [stack, setStack] = useState<Stack | null>(null);
  const [viewer, setViewer] = useState<{ id: string; ids: string[] | null } | null>(null);
  const [settings, setSettings] = useState<{ restore?: File } | null>(null);
  const [exporting, setExporting] = useState<Item[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = items?.find((item) => item.id === editingId);

  const visible = useMemo(() => (items ?? []).filter((item) => !land || item.card.name === land), [items, land]);
  const months = useMemo(() => groupByMonth(visible), [visible]);
  const stackItems = useMemo(
    () => (stack?.ids === "unlocated" ? visible.filter((item) => !item.location) : pick(items, stack?.ids)),
    [items, visible, stack],
  );
  // Aus einem Stapel geöffnet, bleibt die Auswahl fest: Eine Karte verschwindet nicht, nur weil sie einen Standort bekommt.
  const viewerItems = useMemo(() => (viewer?.ids ? pick(items, viewer.ids) : visible), [items, visible, viewer?.ids]);
  useEffect(() => {
    if (viewer && viewerItems.length === 0) setViewer(null); // sonst bliebe die Seite darunter gesperrt
  }, [viewer, viewerItems.length]);

  // Beim Blättern in der Großansicht läuft das Raster mit, damit die Karte an ihren Platz zurückfindet.
  const viewerId = viewer?.id;
  useEffect(() => {
    if (!viewerId) return;
    for (const cell of document.querySelectorAll(`[data-card="${CSS.escape(viewerId)}"]`)) cell.scrollIntoView({ block: "nearest" });
  }, [viewerId]);

  // Alle Karten eines Stapels gelöscht: Stapel schließen
  const stackSheet = useRef<SheetHandle>(null);
  useEffect(() => {
    if (stack && stackItems.length === 0) stackSheet.current?.close();
  }, [stack, stackItems.length]);

  /** Was der Filter ausblendet, wird abgewählt: Löschen soll nur treffen, was man auch sieht. */
  function filterBy(next: Land | null) {
    setLand(next);
    if (selected && next) setSelected(new Set(selectedItems.filter((item) => item.card.name === next).map(({ id }) => id)));
  }

  function tap(item: Item) {
    if (!selected) return setViewer({ id: item.id, ids: null });
    const next = new Set(selected);
    if (!next.delete(item.id)) next.add(item.id);
    setSelected(next);
  }

  function deleteFromViewer(item: Item) {
    const index = viewerItems.findIndex(({ id }) => id === item.id);
    const next = viewerItems[index + 1] ?? viewerItems[index - 1];
    removeItems([item.id]);
    setViewer(next && viewer ? { ...viewer, id: next.id } : null);
  }

  /** Fenster, die über allem anderen liegen */
  const above = settings !== null || exporting !== null || Boolean(editing);
  const empty = items !== null && items.length === 0;
  const selectedItems = pick(items, selected ? [...selected] : undefined);
  return (
    <>
      <Sheet ref={sheet} label="Sammlung" resting="full" dim adaptive covered={Boolean(stack || viewer) || above} onClosed={onClosed}>
        {({ close }) => (
          <>
            {selected ? (
              <Header
                left={<TextButton onClick={() => setSelected(null)}>Abbrechen</TextButton>}
                title={selected.size === 0 ? "Karten auswählen" : `${selected.size} ausgewählt`}
                right={
                  <TextButton onClick={() => setSelected(toggleAll(selected, visible))}>
                    {visible.every(({ id }) => selected.has(id)) ? "Keine" : "Alle"}
                  </TextButton>
                }
              />
            ) : (
              <Header
                left={<BackButton label="Kamera" onClick={close} />}
                title={land ?? "Sammlung"}
                right={
                  <button
                    type="button"
                    aria-label="Einstellungen"
                    onClick={() => setSettings({})}
                    className="pressable flex size-11 items-center justify-center"
                  >
                    <Icon name="settings" />
                  </button>
                }
              />
            )}

            {!empty && items && (
              <div className="shrink-0 pb-3">
                <Segments
                  label="Ansicht"
                  value={view}
                  disabled={selected !== null}
                  options={[
                    ["grid", "Karten"],
                    ["map", "Weltkarte"],
                  ]}
                  onChange={setView}
                />
                <LandFilter items={items} value={land} onChange={filterBy} />
              </div>
            )}

            {failed && !items ? (
              <div className="px-8 pt-10">
                <Hint text="Deine Sammlung konnte nicht geöffnet werden." action="Noch einmal versuchen" onAction={() => void loadCollection()} />
              </div>
            ) : empty ? (
              <EmptyCollection onCamera={close} onRestore={(restore) => setSettings({ restore })} />
            ) : view === "map" && items ? (
              <WorldMap
                items={visible}
                liftedId={viewerId}
                onOpen={tap}
                land={land}
                onOpenStack={(title, ids) => setStack({ title, ids })}
                onShowAll={() => setLand(null)}
                onOpenUnlocated={() => setStack({ title: "Ohne Standort", ids: "unlocated" })}
              />
            ) : (
              <div className="relative flex min-h-0 flex-1 flex-col">
                {/* Bleibt neben dem Monat stehen, auch wenn das Raster scrollt */}
                {!selected && visible.length > 0 && (
                  <div className="absolute top-0 right-4 z-20 flex h-11 items-center">
                    <Pill onClick={() => setSelected(new Set())}>Auswählen</Pill>
                  </div>
                )}
                <div data-scroll className="scroll-area min-h-0 flex-1 px-4 pb-[calc(var(--safe-bottom)+96px)]">
                  {items && visible.length === 0 && (
                    <Hint alert={false} text={`Keine ${land} in deiner Sammlung.`} action="Alle zeigen" onAction={() => setLand(null)} />
                  )}
                  {months.map(({ title, items: list }) => (
                    <section key={title} aria-label={title}>
                      <h2 className="sticky top-0 z-10 flex h-11 items-center bg-page text-[17px] font-semibold">{title}</h2>
                      <div className="pb-4">
                        <CardGrid items={list} liftedId={viewerId} selected={selected ?? undefined} onTap={tap} />
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            )}

            {selected && (
              <div className="fade-in absolute inset-x-0 bottom-0 z-10 flex gap-3 border-t border-line bg-page px-4 pt-3 pb-[calc(var(--safe-bottom)+12px)]">
                <Button danger className="flex-1" disabled={selected.size === 0} onClick={() => {
                  removeItems([...selected]);
                  setSelected(null);
                }}>
                  Löschen
                </Button>
                <Button primary className="flex-1" disabled={selected.size === 0} onClick={() => setExporting(selectedItems)}>
                  Exportieren
                </Button>
              </div>
            )}
          </>
        )}
      </Sheet>

      {stack && (
        <Sheet ref={stackSheet} label={stack.title} resting={Math.round(innerHeight * 0.45)} dim adaptive covered={viewer !== null || above} onClosed={() => setStack(null)}>
          {({ bottomPadding }) => (
            <>
              <div className="shrink-0 px-5 pb-3 text-center">
                <h2 className="truncate text-[17px] font-semibold">{stack.title}</h2>
                <p className="text-[13px] text-secondary">{countCards(stackItems.length)}</p>
              </div>
              <div
                data-scroll
                className="scroll-area min-h-0 flex-1 px-4"
                style={{ paddingBottom: `calc(${bottomPadding}px + var(--safe-bottom) + 16px)` }}
              >
                <CardGrid items={stackItems} liftedId={viewerId} onTap={(item) => setViewer({ id: item.id, ids: stackItems.map(({ id }) => id) })} />
              </div>
            </>
          )}
        </Sheet>
      )}

      {settings && <SettingsSheet items={items ?? []} restore={settings.restore} onClosed={() => setSettings(null)} />}

      {viewer && viewerItems.length > 0 && (
        <CardViewer
          items={viewerItems}
          id={viewer.id}
          covered={above}
          onChange={(id) => setViewer((current) => current && { ...current, id })}
          onClosed={() => setViewer(null)}
          onEditPlace={(item) => setEditingId(item.id)}
          onExport={(item) => setExporting([item])}
          onDelete={deleteFromViewer}
        />
      )}
      {exporting && (
        <ExportSheet
          items={exporting}
          // Erst nach dem Teilen ist die Auswahl erledigt. Vorher will man vielleicht noch etwas ändern.
          onShared={() => setSelected(null)}
          onClosed={() => setExporting(null)}
        />
      )}
      {editing && <PlaceEditor item={editing} near={items ?? []} onClosed={() => setEditingId(null)} />}

      {!above && (
        <UndoToast
          // Nie auf Knöpfen: in der Großansicht oben neben „Zurück“, im Auswahlmodus über der Leiste
          className={
            viewer
              ? "top-[calc(var(--safe-top)+2px)] pr-4 pl-14"
              : selected
                ? "bottom-[calc(var(--safe-bottom)+92px)] px-4"
                : "bottom-[calc(var(--safe-bottom)+16px)] px-4"
          }
          onUndone={(restored) => {
            // Nur zur Karte springen, wenn sie zu dem gehört, was gerade offen ist
            const { id, card } = restored.at(-1)!;
            const belongs = (ids: string[] | null) => (ids ? ids.includes(id) : !land || card.name === land);
            setViewer((current) => (current && belongs(current.ids) ? { ...current, id } : current));
          }}
        />
      )}
    </>
  );
}

/** Die Karten zu `ids`, in der Reihenfolge der Sammlung. */
function pick(items: Item[] | null, ids: string[] | undefined): Item[] {
  const wanted = new Set(ids);
  return (items ?? []).filter((item) => wanted.has(item.id));
}

/** Wählt alle sichtbaren Karten aus oder, wenn sie es schon sind, wieder ab. Andere bleiben, wie sie sind. */
function toggleAll(selected: Set<string>, visible: Item[]): Set<string> {
  const next = new Set(selected);
  const all = visible.every(({ id }) => selected.has(id));
  for (const { id } of visible) {
    if (all) next.delete(id);
    else next.add(id);
  }
  return next;
}

function groupByMonth(items: Item[]) {
  const months: { title: string; items: Item[] }[] = [];
  for (const item of items) {
    const title = formatMonth(item.createdAt);
    const last = months.at(-1);
    if (last?.title === title) last.items.push(item);
    else months.push({ title, items: [item] });
  }
  return months;
}

function LandFilter(props: { items: Item[]; value: Land | null; onChange: (land: Land | null) => void }) {
  const { items, value, onChange } = props;
  return (
    <div role="radiogroup" aria-label="Nach Land filtern" className="flex justify-between px-4 pt-3">
      {LANDS.map((land) => {
        const count = items.filter((item) => item.card.name === land).length;
        const active = value === land;
        return (
          <button
            key={land}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`Nur ${land}, ${countCards(count)}`}
            onClick={() => onChange(active ? null : land)}
            className={`pressable flex h-11 min-w-[54px] items-center justify-center gap-1.5 rounded-full px-2 text-[15px] tabular-nums ${active ? "bg-label font-semibold text-page" : count === 0 ? "bg-raised opacity-50" : "bg-raised"}`}
          >
            <span className="size-[18px] shrink-0 rounded-full ring-1 ring-black/15" style={{ backgroundColor: LAND_COLORS[land] }} />
            {count}
          </button>
        );
      })}
    </div>
  );
}

function EmptyCollection(props: { onCamera: () => void; onRestore: (file: File) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 pb-[calc(var(--safe-bottom)+60px)] text-center">
      <span className="card-corners w-24 border-2 border-dashed border-secondary opacity-50" />
      <h2 className="mt-3 text-[22px] font-bold">Noch keine Karten</h2>
      <p className="text-[17px] leading-snug text-secondary">
        Geh raus, such dir ein Land und fang es mit der Kamera ein. Hier landet deine Sammlung.
      </p>
      <Button primary className="mt-3 w-full" onClick={props.onCamera}>
        Zur Kamera
      </Button>
      <Button className="w-full" onClick={() => fileInput.current?.click()}>
        Sicherung einlesen
      </Button>
      <BackupFileInput ref={fileInput} onFile={props.onRestore} />
    </div>
  );
}
