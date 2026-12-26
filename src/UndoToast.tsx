import { undoRemoval, useCollection, type Item } from "./collection";
import { countCards } from "./format";

/** „1 Karte gelöscht“ mit Ausweg. Verschwindet, wenn die Zeit um ist. */
export function UndoToast({ className, onUndone }: { className: string; onUndone?: (restored: Item[]) => void }) {
  const { removed } = useCollection();
  if (removed.length === 0) return null;
  return (
    <div className={`pointer-events-none fixed inset-x-0 z-30 flex justify-center ${className}`}>
      <div
        role="status"
        data-theme="dark"
        className="toast pointer-events-auto flex min-h-[50px] w-full max-w-sm items-center justify-between gap-2 rounded-[14px] bg-raised pr-2 pl-5 text-[15px] text-label shadow-lg ring-1 ring-white/10"
      >
        {countCards(removed.length)} gelöscht
        <button
          type="button"
          onClick={() => {
            undoRemoval();
            onUndone?.(removed);
            // Der Knopf verschwindet, der Fokus geht zurück ins oberste Fenster
            requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>("[role=dialog]:not([inert], [inert] *)")].at(-1)?.focus({ preventScroll: true }));
          }}
          className="pressable min-h-11 px-3 font-semibold underline underline-offset-4"
        >
          Rückgängig
        </button>
      </div>
    </div>
  );
}
