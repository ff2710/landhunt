import { useEffect, useState } from "react";
import { thumbUrl, type Item } from "./collection";
import { describe } from "./format";
import { Icon } from "./Icon";

/** Adresse des Vorschaubilds, `undefined` solange es fehlt. */
export function useThumb(id: string | undefined): string | undefined {
  const [thumb, setThumb] = useState<{ id: string; url: string }>();
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    thumbUrl(id).then(
      (url) => !cancelled && setThumb({ id, url }),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [id]);
  return thumb && thumb.id === id ? thumb.url : undefined;
}

type Props = {
  items: Item[];
  /** Diese Karte ist gerade groß zu sehen und fehlt so lange an ihrem Platz */
  liftedId?: string;
  /** Gesetzt im Auswahlmodus */
  selected?: Set<string>;
  onTap: (item: Item) => void;
};

export function CardGrid({ items, liftedId, selected, onTap }: Props) {
  return (
    <ul className="grid grid-cols-3 gap-2.5">
      {items.map((item) => (
        <li key={item.id}>
          <Cell item={item} lifted={item.id === liftedId} selected={selected?.has(item.id)} onTap={onTap} />
        </li>
      ))}
    </ul>
  );
}

function Cell(props: { item: Item; lifted: boolean; selected: boolean | undefined; onTap: (item: Item) => void }) {
  const { item, lifted, selected, onTap } = props;
  const url = useThumb(item.id);
  return (
    <button
      type="button"
      data-card={item.id}
      aria-label={describe(item)}
      aria-pressed={selected}
      onClick={() => onTap(item)}
      className={`pressable card-corners relative block w-full overflow-hidden bg-raised ${lifted ? "invisible" : ""}`}
    >
      {url && <img src={url} alt="" draggable={false} decoding="async" className="fade-in size-full" />}
      {selected !== undefined && (
        <>
          <span className={`absolute inset-0 transition-colors ${selected ? "bg-black/35" : ""}`} />
          <span
            className={`absolute right-1.5 bottom-1.5 flex size-6 items-center justify-center rounded-full border-2 border-white ${selected ? "bg-white text-black" : "bg-black/30"}`}
          >
            {selected && <Icon name="check" className="size-4" />}
          </span>
        </>
      )}
    </button>
  );
}

/** Wo eine Karte gerade klein zu sehen ist. Ausgeblendete Ansichten und Karten außerhalb zählen nicht. */
export function findSmallCard(id: string): DOMRect | null {
  const boxes = [...document.querySelectorAll(`[data-card="${CSS.escape(id)}"]`)]
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth);
  return boxes.at(-1) ?? null;
}

export function focusSmallCard(id: string) {
  const cards = document.querySelectorAll<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
  [...cards].at(-1)?.focus({ preventScroll: true });
}
