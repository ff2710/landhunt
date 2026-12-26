import { useEffect, useRef } from "react";
import { Button } from "./Button";

type Props = {
  question?: string;
  discard?: string;
  keep?: string;
  onDiscard: () => void;
  onKeep: () => void;
};

/** Nachfrage wie in iOS, bevor Ungesichertes verloren geht. */
export function ConfirmDiscard({
  question = "Änderungen verwerfen?",
  discard = "Verwerfen",
  keep = "Weiter bearbeiten",
  onDiscard,
  onKeep,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className="fade-in absolute inset-0 z-20 flex flex-col justify-end rounded-t-[20px] bg-black/40 px-4 pb-[calc(var(--safe-bottom)+12px)]" onClick={onKeep}>
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-label={question}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          onKeep();
        }}
        className="toast flex flex-col gap-3 rounded-[20px] bg-raised p-4 outline-none"
      >
        <p className="pt-1 pb-1 text-center text-[17px]">{question}</p>
        <Button danger onClick={onDiscard}>
          {discard}
        </Button>
        <Button primary onClick={onKeep}>
          {keep}
        </Button>
      </div>
    </div>
  );
}
