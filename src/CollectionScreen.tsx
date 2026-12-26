import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./Button";
import { CardGrid } from "./CardGrid";
import { CardViewer } from "./CardViewer";
import { loadCollection, removeItems, undoRemoval, useCollection, type Item } from "./collection";
import { ExportSheet } from "./ExportSheet";
import { countCards, formatMonth } from "./format";
import { Hint } from "./Hint";
import { Icon } from "./Icon";
import { LAND_COLORS } from "./lands";
import { PlaceEditor } from "./PlaceEditor";
import { LANDS, type Land } from "./scryfall";
import { Header, Segments, TextButton } from "./SheetHeader";
import { SettingsSheet } from "./SettingsSheet";
import { Sheet, type SheetHandle } from "./Sheet";
import { WorldMap } from "./WorldMap";

/** Eine Auswahl von Karten, die als eigenes Raster aufgeht (Stapel der Weltkarte, „Ohne Ort“). */
type Stack = { title: string; ids: string[] };

export function CollectionScreen({ onClosed }: { onClosed: () => void }) {
  const { items, failed, removed } = useCollection();
  const sheet = useRef<SheetHandle>(null);
  const [view, setView] = useState<"grid" | "map">("grid");
  const [land, setLand] = useState<Land | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [stack, setStack] = useState<Stack | null>(null);
  const [viewer, setViewer] = useState<{ id: string; ids: string[] | null } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exporting, setExporting] = useState<Item[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = items?.find((item) => item.id === editingId);

  const visible = useMemo(() => (items ?? []).filter((item) => !land || item.card.name === land), [items, land]);
  const months = useMemo(() => groupByMonth(visible), [visible]);
  const stackItems = useMemo(() => pick(items, stack?.ids), [items, stack]);
  const viewerItems = useMemo(() => (viewer?.ids ? pick(items, viewer.ids) : visible), [items, visible, viewer?.ids]);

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

  function tap(item: Item, ids: string[] | null) {
    if (!selected) return setViewer({ id: item.id, ids });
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

  const empty = items !== null && items.length === 0;
  const selectedItems = pick(items, selected ? [...selected] : undefined);
  return (
    <>
      <Sheet ref={sheet} label="Sammlung" resting="full" dim adaptive onClosed={onClosed}>
        {({ close }) => (
          <>
            {selected ? (
              <Header
                left={<TextButton onClick={() => setSelected(null)}>Abbrechen</TextButton>}
                title={selected.size === 0 ? "Karten auswählen" : `${selected.size} ausgewählt`}
                right={
                  <TextButton
                    onClick={() => setSelected(selected.size === visible.length ? new Set() : new Set(visible.map(({ id }) => id)))}
                  >
                    {selected.size === visible.length ? "Keine" : "Alle"}
                  </TextButton>
                }
              />
            ) : (
              <Header
                left={<TextButton onClick={close}>Kamera</TextButton>}
                title="Sammlung"
                right={
                  <button
                    type="button"
                    aria-label="Einstellungen"
                    onClick={() => setSettingsOpen(true)}
                    className="pressable flex size-11 items-center justify-center"
                  >
                    <Icon name="settings" />
                  </button>
                }
              />
            )}

            {!empty && items && (
              <div className="shrink-0 pb-3">
                {!selected && (
                  <Segments
                    label="Ansicht"
                    value={view}
                    options={[
                      ["grid", "Karten"],
                      ["map", "Weltkarte"],
                    ]}
                    onChange={setView}
                  />
                )}
                <LandFilter items={items} value={land} disabled={selected !== null} onChange={setLand} />
              </div>
            )}

            {failed && !items ? (
              <div className="px-8 pt-10">
                <Hint text="Deine Sammlung konnte nicht geöffnet werden." action="Noch einmal versuchen" onAction={() => void loadCollection()} />
              </div>
            ) : empty ? (
              <EmptyCollection onCamera={close} onRestore={() => setSettingsOpen(true)} />
            ) : view === "map" && items ? (
              <WorldMap
                items={visible}
                liftedId={viewerId}
                onOpen={(item) => tap(item, null)}
                onOpenStack={(title, ids) => setStack({ title, ids })}
              />
            ) : (
              <div data-scroll className="scroll-area min-h-0 flex-1 px-4 pb-[calc(var(--safe-bottom)+96px)]">
                {items && visible.length === 0 && (
                  <Hint alert={false} text={`Noch kein ${land} in deiner Sammlung.`} action="Alle zeigen" onAction={() => setLand(null)} />
                )}
                {months.map(({ title, items: list }, index) => (
                  <section key={title} aria-label={title}>
                    <div className="sticky top-0 z-10 flex items-center justify-between bg-page pt-1 pb-2">
                      <h2 className="text-[17px] font-semibold">{title}</h2>
                      {index === 0 && !selected && <TextButton onClick={() => setSelected(new Set())}>Auswählen</TextButton>}
                    </div>
                    <div className="pb-4">
                      <CardGrid items={list} liftedId={viewerId} selected={selected ?? undefined} onTap={(item) => tap(item, null)} />
                    </div>
                  </section>
                ))}
              </div>
            )}

            {selected && (
              <div className="fade-in absolute inset-x-0 bottom-0 z-10 flex gap-3 border-t border-line bg-page px-5 pt-3 pb-[calc(var(--safe-bottom)+12px)]">
                <Button className="flex-1" disabled={selected.size === 0} onClick={() => {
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
        <Sheet ref={stackSheet} label={stack.title} resting={Math.round(innerHeight * 0.45)} dim adaptive onClosed={() => setStack(null)}>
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
                <CardGrid items={stackItems} liftedId={viewerId} onTap={(item) => setViewer({ id: item.id, ids: stack.ids })} />
              </div>
            </>
          )}
        </Sheet>
      )}

      {settingsOpen && <SettingsSheet items={items ?? []} onClosed={() => setSettingsOpen(false)} />}

      {viewer && viewerItems.length > 0 && (
        <CardViewer
          items={viewerItems}
          id={viewer.id}
          onChange={(id) => setViewer((current) => current && { ...current, id })}
          onClosed={() => setViewer(null)}
          onEditPlace={(item) => setEditingId(item.id)}
          onPrint={(item) => setExporting([item])}
          onDelete={deleteFromViewer}
        />
      )}
      {exporting && (
        <ExportSheet
          items={exporting}
          onClosed={() => {
            setExporting(null);
            setSelected(null);
          }}
        />
      )}
      {editing && <PlaceEditor item={editing} near={items ?? []} onClosed={() => setEditingId(null)} />}

      {removed.length > 0 && (
        <div // In der Großansicht liegt der Hinweis über den Knöpfen, nicht auf ihnen
          className={`pointer-events-none fixed inset-x-0 z-30 flex justify-center px-5 ${viewer ? "bottom-[calc(var(--safe-bottom)+68px)]" : "bottom-[calc(var(--safe-bottom)+16px)]"}`}
        >
          <div
            role="status"
            data-theme="dark"
            className="toast pointer-events-auto flex min-h-[50px] items-center gap-2 rounded-[14px] bg-raised pl-5 text-[15px] text-label shadow-lg ring-1 ring-white/10"
          >
            {countCards(removed.length)} gelöscht
            <TextButton onClick={undoRemoval}>Rückgängig</TextButton>
          </div>
        </div>
      )}
    </>
  );
}

/** Die Karten zu `ids`, in der Reihenfolge der Sammlung. */
function pick(items: Item[] | null, ids: string[] | undefined): Item[] {
  const wanted = new Set(ids);
  return (items ?? []).filter((item) => wanted.has(item.id));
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

function LandFilter(props: { items: Item[]; value: Land | null; disabled: boolean; onChange: (land: Land | null) => void }) {
  const { items, value, disabled, onChange } = props;
  return (
    <div role="radiogroup" aria-label="Nach Land filtern" className={`flex justify-between px-4 pt-3 ${disabled ? "opacity-40" : ""}`}>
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
            disabled={disabled}
            onClick={() => onChange(active ? null : land)}
            className={`pressable flex h-11 min-w-[60px] items-center justify-center gap-2 rounded-full px-3 text-[15px] tabular-nums ${active ? "bg-label font-semibold text-page" : "bg-raised"}`}
          >
            <span className="size-[18px] rounded-full ring-1 ring-black/15" style={{ backgroundColor: LAND_COLORS[land] }} />
            {count}
          </button>
        );
      })}
    </div>
  );
}

function EmptyCollection(props: { onCamera: () => void; onRestore: () => void }) {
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
      <Button className="w-full" onClick={props.onRestore}>
        Sicherung einlesen
      </Button>
    </div>
  );
}
