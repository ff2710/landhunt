import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";
import { Header, TextButton } from "./SheetHeader";
import type { Item } from "./collection";
import { fileName } from "./format";
import { ExportPreview } from "./ExportPreview";
import { Icon } from "./Icon";
import { cardPng, printServicePng, sheetPdf } from "./print";
import { changeSettings, useSettings } from "./settings";
import { shareFiles, type ShareFile } from "./share";
import { Sheet } from "./Sheet";

export type Format = "image" | "sheet" | "service";

const FORMATS: { id: Format; title: string; text: string }[] = [
  { id: "sheet", title: "Druckbogen", text: "PDF in A4 mit neun Karten je Seite, zum Drucken und Ausschneiden" },
  { id: "image", title: "Kartenbild", text: "Bild mit runden Ecken, zum Teilen und Behalten" },
  { id: "service", title: "Für die Druckerei", text: "Bild in Druckqualität mit Rand zum Abschneiden" },
];

export function ExportSheet({ items, onShared, onClosed }: { items: Item[]; onShared: () => void; onClosed: () => void }) {
  const { bleedMm } = useSettings();
  const [format, setFormat] = useState<Format>("sheet");
  const [done, setDone] = useState<number | null>(null);
  /** Fertige Dateien je Format. Hin- und Herwechseln verwirft sie nicht. */
  const [ready, setReady] = useState<Partial<Record<Format, ShareFile[]>>>({});
  const files = ready[format];
  const [message, setMessage] = useState<string | null>(null);
  /** Zählt hoch, sobald ein laufender Export nicht mehr gebraucht wird */
  const job = useRef(0);
  useEffect(() => () => void job.current++, []);

  function stop() {
    job.current++;
    setDone(null);
    setMessage(null);
  }

  function changeBleed(step: number) {
    stop();
    setReady((current) => ({ ...current, service: undefined }));
    changeSettings({ bleedMm: bleedMm + step });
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
      if (current()) setReady((all) => ({ ...all, [format]: result }));
    } catch {
      if (current()) setMessage("Der Export hat nicht geklappt. Versuch es mit weniger Karten.");
    } finally {
      if (current()) setDone(null);
    }
  }

  return (
    <Sheet label="Exportieren" resting="full" stacked dim adaptive onClosed={onClosed}>
      {({ close }) => (
        <>
          <Header left={<TextButton onClick={close}>Schließen</TextButton>} title="Exportieren" />
          <div data-scroll className="scroll-area min-h-0 flex-1 px-4">
            <ExportPreview items={items} format={format} bleedMm={bleedMm} />
            <div role="radiogroup" aria-label="Format" className="overflow-hidden rounded-[14px] bg-raised">
              {FORMATS.map(({ id, title, text }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={id === format}
                  onClick={() => {
                    if (id === format) return;
                    stop();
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
                <span className="text-[17px]">Rand ringsum</span>
                <span className="flex items-center">
                  <Step icon="minus" label="Schmalerer Rand" disabled={bleedMm <= 0} onClick={() => changeBleed(-0.5)} />
                  <span aria-live="polite" className="w-16 text-center text-[17px] tabular-nums">
                    {bleedMm.toLocaleString("de-DE")} mm
                  </span>
                  <Step icon="plus" label="Breiterer Rand" disabled={bleedMm >= 5} onClick={() => changeBleed(0.5)} />
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2 px-4 py-4 text-[13px] leading-snug text-secondary">
              {format === "sheet" && (
                <p>
                  Wähl beim Drucken „100 %“ oder „Tatsächliche Größe“, sonst passen die Karten nicht in Hüllen.
                </p>
              )}
              {format === "service" && <p>Druckereien nennen den Rand „Beschnitt“. Schau vor der ersten Bestellung nach, wie viel deine verlangt.</p>}
              {format === "image" && <p>Mit „Bild sichern“ landet die Karte in deinen Fotos.</p>}
              {format !== "image" && <p>Für private Spielrunden. Auf offiziellen Turnieren sind solche Karten nicht erlaubt.</p>}
            </div>
          </div>

          <div className="shrink-0 border-t border-line px-4 pt-3 pb-[calc(var(--safe-bottom)+12px)]">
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
                  shareFiles(files).then(
                    (shared) => shared && onShared(),
                    () => setMessage("Teilen hat nicht geklappt. Versuch es noch einmal."),
                  );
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
