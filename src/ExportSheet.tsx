import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { Header, TextButton } from "./SheetHeader";
import type { Item } from "./collection";
import { countCards, fileName } from "./format";
import { Icon } from "./Icon";
import { cardPng, printServicePng, sheetPdf } from "./print";
import { CARDS_PER_SHEET } from "./geometry";
import { changeSettings, useSettings } from "./settings";
import { shareFiles, type ShareFile } from "./share";
import { Sheet } from "./Sheet";

type Format = "image" | "sheet" | "service";

const FORMATS: { id: Format; title: string; text: string }[] = [
  { id: "sheet", title: "Druckbogen", text: "PDF in A4, neun Karten je Seite, mit Schnittmarken" },
  { id: "image", title: "Kartenbild", text: "PNG mit runden Ecken, zum Teilen und Behalten" },
  { id: "service", title: "Für den Druckdienst", text: "PNG mit 600 dpi, eckig, mit Rand zum Beschneiden" },
];

export function ExportSheet({ items, onClosed }: { items: Item[]; onClosed: () => void }) {
  const { bleedMm } = useSettings();
  const [format, setFormat] = useState<Format>("sheet");
  const [done, setDone] = useState<number | null>(null);
  const [files, setFiles] = useState<ShareFile[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** Zählt hoch, sobald ein laufender Export nicht mehr gebraucht wird */
  const job = useRef(0);
  useEffect(() => () => void job.current++, []);

  function reset() {
    job.current++;
    setDone(null);
    setFiles(null);
    setMessage(null);
  }

  async function create() {
    const mine = ++job.current;
    const current = () => mine === job.current;
    setMessage(null);
    setDone(0);
    try {
      const result: ShareFile[] = [];
      if (format === "sheet") {
        const blob = await sheetPdf(items, (count) => {
          if (!current()) throw new Error("abgebrochen");
          setDone(count);
        });
        result.push({ blob, name: "landhunt-druckbogen.pdf" });
      } else {
        for (const [index, item] of items.entries()) {
          const blob = await (format === "image" ? cardPng(item) : printServicePng(item, bleedMm));
          if (!current()) return;
          const number = items.length > 1 ? `-${index + 1}` : "";
          result.push({ blob, name: `${fileName(item, number)}${format === "service" ? "-druck" : ""}.png` });
          setDone(index + 1);
        }
      }
      if (current()) setFiles(result);
    } catch {
      if (current()) setMessage("Der Export hat nicht geklappt. Versuch es mit weniger Karten.");
    } finally {
      if (current()) setDone(null);
    }
  }

  const pages = Math.ceil(items.length / CARDS_PER_SHEET);
  return (
    <Sheet label="Export" resting="full" dim adaptive onClosed={onClosed}>
      {({ close }) => (
        <>
          <Header left={<TextButton onClick={close}>Schließen</TextButton>} title="Export" />
          <div data-scroll className="scroll-area min-h-0 flex-1 px-4">
            <p className="pb-3 text-center text-[15px] text-secondary">{countCards(items.length)}</p>
            <div role="radiogroup" aria-label="Format" className="overflow-hidden rounded-[14px] bg-raised">
              {FORMATS.map(({ id, title, text }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={id === format}
                  onClick={() => {
                    if (id === format) return;
                    reset();
                    setFormat(id);
                  }}
                  className="flex min-h-[64px] w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-0 active:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px]">{title}</span>
                    <span className="block text-[13px] leading-snug text-secondary">{text}</span>
                  </span>
                  <Icon name="check" className={`size-6 ${id === format ? "" : "invisible"}`} />
                </button>
              ))}
            </div>

            {format === "service" && (
              <div className="fade-in mt-4 flex items-center justify-between rounded-[14px] bg-raised py-1 pr-1 pl-4">
                <span className="text-[17px]">Beschnitt</span>
                <span className="flex items-center">
                  <Step icon="minus" label="Weniger Beschnitt" disabled={bleedMm <= 0} onClick={() => { reset(); changeSettings({ bleedMm: bleedMm - 0.5 }); }} />
                  <span aria-live="polite" className="w-16 text-center text-[17px] tabular-nums">
                    {bleedMm.toLocaleString("de-DE")} mm
                  </span>
                  <Step icon="plus" label="Mehr Beschnitt" disabled={bleedMm >= 5} onClick={() => { reset(); changeSettings({ bleedMm: bleedMm + 0.5 }); }} />
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2 px-4 py-4 text-[13px] leading-snug text-secondary">
              {format === "sheet" && (
                <p>
                  Ergibt {pages === 1 ? "eine Seite" : `${pages} Seiten`}. Wähl beim Drucken „100 %“ oder „Tatsächliche Größe“,
                  sonst passen die Karten nicht in Hüllen.
                </p>
              )}
              {format === "service" && <p>Schau vor der ersten Bestellung nach, wie viel Beschnitt dein Druckdienst verlangt.</p>}
              {format === "image" && <p>Mit „Bild sichern“ landet die Karte in deinen Fotos.</p>}
              {format !== "image" && <p>Für private Spielrunden. Auf offiziellen Turnieren sind solche Karten nicht erlaubt.</p>}
            </div>
          </div>

          <div className="shrink-0 px-5 pt-3 pb-[calc(var(--safe-bottom)+12px)]">
            {message && (
              <p role="alert" className="pb-3 text-center text-[15px]">
                {message}
              </p>
            )}
            {files ? (
              <Button
                primary
                className="w-full"
                onClick={() => {
                  setMessage(null);
                  shareFiles(files).catch(() => setMessage("Teilen hat nicht geklappt. Versuch es noch einmal."));
                }}
              >
                {files.length > 1 ? `${files.length} Bilder teilen` : format === "sheet" ? "PDF teilen oder drucken" : "Bild teilen"}
              </Button>
            ) : (
              <Button primary className="w-full" disabled={done !== null} onClick={() => void create()}>
                <span role="status">{done === null ? "Erstellen" : `Karte ${Math.min(done + 1, items.length)} von ${items.length} …`}</span>
              </Button>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

function Step(props: { icon: "plus" | "minus"; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="pressable flex size-11 items-center justify-center rounded-[10px] bg-fill disabled:opacity-40"
    >
      <Icon name={props.icon} />
    </button>
  );
}
