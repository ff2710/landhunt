import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createBackup, restoreBackup } from "./backup";
import { ConfirmDiscard } from "./ConfirmDiscard";
import { Header, TextButton } from "./SheetHeader";
import { loadCollection, type Item } from "./collection";
import { countCards, formatDay } from "./format";
import { Icon } from "./Icon";
import { locationDenied } from "./location";
import { changeSettings, useSettings } from "./settings";
import { shareFiles, type ShareFile } from "./share";
import { Sheet } from "./Sheet";

type Work = { kind: "create" | "restore"; share: number };

type Props = {
  items: Item[];
  /** Schon ausgewählte Sicherung, die gleich eingelesen wird */
  restore?: File;
  onClosed: () => void;
};

export function SettingsSheet({ items, restore: chosen, onClosed }: Props) {
  const { rememberLocation, lastBackup } = useSettings();
  const blocked = useLocationBlocked();
  const size = useStorageSize();
  const [work, setWork] = useState<Work | null>(null);
  const [backup, setBackup] = useState<ShareFile | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  const discarded = useRef(false);

  async function create() {
    setMessage(null);
    setWork({ kind: "create", share: 0 });
    try {
      const blob = await createBackup((share) => setWork({ kind: "create", share }));
      const date = new Date().toLocaleDateString("sv-SE"); // 2026-12-24
      setBackup({ blob, name: `landhunt-sicherung-${date}.zip` });
      setMessage("Die Sicherung ist fertig. Tippe jetzt auf „Sicherung ablegen“ und wähl einen Platz dafür.");
    } catch {
      setMessage("Die Sicherung konnte nicht erstellt werden. Versuch es noch einmal.");
    } finally {
      setWork(null);
    }
  }

  async function share(file: ShareFile) {
    setMessage(null);
    try {
      if (!(await shareFiles([file]))) return;
      changeSettings({ lastBackup: Date.now() });
      setBackup(null);
    } catch {
      setMessage("Teilen hat nicht geklappt. Versuch es noch einmal.");
    }
  }

  async function restore(file: File) {
    setMessage(null);
    setWork({ kind: "restore", share: 0 });
    try {
      const { added, known, broken } = await restoreBackup(file, (share) => setWork({ kind: "restore", share }));
      const parts = [added ? `${countCards(added)} eingelesen.` : "Nichts Neues eingelesen."];
      if (known) parts.push(`${countCards(known)} ${known === 1 ? "war" : "waren"} schon da.`);
      if (broken) parts.push(`${countCards(broken)} ${broken === 1 ? "ließ" : "ließen"} sich nicht lesen.`);
      setMessage(parts.join(" "));
    } catch (error) {
      const full = error instanceof DOMException && error.name === "QuotaExceededError";
      setMessage(
        full
          ? "Auf dem iPhone ist kein Platz mehr. Was schon eingelesen wurde, bleibt erhalten."
          : error instanceof Error && !(error instanceof DOMException)
            ? error.message
            : "Die Datei konnte nicht gelesen werden.",
      );
    } finally {
      await loadCollection();
      setWork(null);
    }
  }

  const started = useRef(false);
  useEffect(() => {
    if (!chosen || started.current) return;
    started.current = true;
    void restore(chosen);
  });

  const percent = work && `${Math.round(work.share * 100)} %`;
  return (
    <Sheet label="Einstellungen" resting="full" stacked dim adaptive onClosed={onClosed} mayClose={() => {
      if (!backup || discarded.current) return true;
      setAsking(true);
      return false;
    }}>
      {({ close }) => (
        <>
          <Header title="Einstellungen" right={<TextButton strong onClick={close}>Fertig</TextButton>} />
          <div data-scroll className="scroll-area flex min-h-0 flex-1 flex-col gap-6 px-4 pt-2 pb-[calc(var(--safe-bottom)+32px)]">
            <Group
              title="Standort"
              note={
                rememberLocation && blocked
                  ? "Dein iPhone sperrt den Standort für Landhunt. Erlaube ihn in den iPhone-Einstellungen unter „Datenschutz & Sicherheit“ → „Ortungsdienste“ → „Safari-Websites“."
                  : "Beim Behalten merkt sich Landhunt, wo du die Karte gefangen hast. Der Standort bleibt auf deinem iPhone und steht nie in geteilten Bildern. Ausschalten löscht keine gespeicherten Orte."
              }
            >
              <label className="flex min-h-[52px] items-center justify-between gap-4 px-4 text-[17px]">
                Standort merken
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  checked={rememberLocation}
                  onChange={(event) => changeSettings({ rememberLocation: event.target.checked })}
                />
              </label>
            </Group>

            <Group
              title="Sicherung"
              note={
                <>
                  Eine Datei mit allen Karten, Fotos und Orten. Leg sie zum Beispiel in „Dateien“ ab. Beim Einlesen kommt nur
                  dazu, was fehlt.
                  <br />
                  {lastBackup ? `Letzte Sicherung: ${formatDay(lastBackup)}` : "Noch keine Sicherung"}
                </>
              }
            >
              {backup ? (
                <Row onClick={() => void share(backup)}>
                  <span className="font-semibold">Sicherung ablegen</span>
                  <Icon name="share" />
                </Row>
              ) : (
                <Row disabled={work !== null || items.length === 0} onClick={() => void create()}>
                  Sicherung erstellen
                  {work?.kind === "create" ? <Percent>{percent}</Percent> : <Icon name="save" />}
                </Row>
              )}
              <Row disabled={work !== null} onClick={() => fileInput.current?.click()}>
                Sicherung einlesen
                {work?.kind === "restore" ? <Percent>{percent}</Percent> : <Icon name="import" />}
              </Row>
            </Group>
            <BackupFileInput ref={fileInput} onFile={(file) => void restore(file)} />
            {message && (
              <p role="alert" className="fade-in -mt-3 px-4 text-[15px] leading-snug">
                {message}
              </p>
            )}

            <Group
              title="Über Landhunt"
              note="Kartenbilder und Kartendaten kommen von Scryfall, die Weltkarte von OpenFreeMap mit Daten von OpenMapTiles und OpenStreetMap. Landhunt ist ein privates Fanprojekt und nicht von Wizards of the Coast geprüft oder unterstützt. Magic: The Gathering, die Karten und ihre Bilder gehören Wizards of the Coast."
            >
              <Fact name="Sammlung" value={countCards(items.length)} />
              {size && <Fact name="Belegter Speicher" value={size} />}
              <Fact name="Version" value={__APP_VERSION__} />
            </Group>
          </div>
          {asking && (
            <ConfirmDiscard
              question="Die Sicherung ist noch nicht abgelegt."
              discard="Ohne Ablegen schließen"
              keep="Weiter"
              onKeep={() => setAsking(false)}
              onDiscard={() => {
                discarded.current = true;
                close();
              }}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

export function BackupFileInput({ ref, onFile }: { ref: Ref<HTMLInputElement>; onFile: (file: File) => void }) {
  return (
    <input
      ref={ref}
      type="file"
      hidden
      aria-label="Sicherungsdatei"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = ""; // dieselbe Datei soll sich noch einmal wählen lassen
        if (file) onFile(file);
      }}
    />
  );
}

/** Sperrt iOS den Standort? Nur nachsehen, nicht fragen. */
function useLocationBlocked(): boolean {
  const [blocked, setBlocked] = useState(locationDenied);
  useEffect(() => {
    navigator.permissions?.query({ name: "geolocation" }).then(
      ({ state }) => setBlocked(state === "denied" || locationDenied()),
      () => {},
    );
  }, []);
  return blocked;
}

function useStorageSize(): string | null {
  const [size, setSize] = useState<string | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then(
      ({ usage }) => usage && setSize(`${Math.max(1, Math.round(usage / 1e6)).toLocaleString("de-DE")} MB`),
      () => {},
    );
  }, []);
  return size;
}

function Group({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h2 className="px-4 pb-1.5 text-[13px] text-secondary">{title}</h2>
      <div className="overflow-hidden rounded-[14px] bg-raised *:border-b *:border-line *:last:border-0">{children}</div>
      <p className="px-4 pt-2 text-[13px] leading-snug text-secondary">{note}</p>
    </section>
  );
}

function Row(props: { disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className="flex min-h-[52px] w-full items-center justify-between gap-4 px-4 text-left text-[17px] active:opacity-60 disabled:opacity-40"
    >
      {props.children}
    </button>
  );
}

const Percent = ({ children }: { children: ReactNode }) => (
  <span role="status" className="text-secondary tabular-nums">
    {children}
  </span>
);

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-4 px-4 text-[17px]">
      {name}
      <span className="text-secondary">{value}</span>
    </div>
  );
}
