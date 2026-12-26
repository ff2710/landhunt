import { Button } from "./Button";
import { Icon } from "./Icon";

const steps = [
  <>
    Tippe in Safari auf <Icon name="share" className="-mt-1 inline size-6" /> „Teilen“.
  </>,
  "Wähle „Zum Home-Bildschirm“.",
  "Öffne Landhunt ab jetzt über das neue Symbol.",
];

export function InstallHint({ onContinue }: { onContinue: () => void }) {
  return (
    <main className="fixed inset-0 flex flex-col items-center justify-between bg-black px-6 pt-[calc(var(--safe-top)+3rem)] pb-[calc(var(--safe-bottom)+1.5rem)]">
      <div className="w-full max-w-sm">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="size-20 rounded-[18px]" />
        <h1 className="mt-6 text-[28px] leading-tight font-bold">Hol dir Landhunt auf den Home-Bildschirm</h1>
        <p className="mt-3 text-[17px] leading-snug text-neutral-400">
          Nur dort bleiben deine Karten dauerhaft gespeichert. Safari löscht sie nach einer Weile.
        </p>
        <ol className="mt-8 flex flex-col gap-4">
          {steps.map((step, index) => (
            <li key={index} className="flex items-center gap-4 text-[17px] leading-snug">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-[15px] font-semibold">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
      <Button className="w-full max-w-sm" onClick={onContinue}>
        Im Browser ausprobieren
      </Button>
    </main>
  );
}
