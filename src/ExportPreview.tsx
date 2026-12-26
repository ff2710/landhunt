import { useThumb } from "./CardGrid";
import type { Item } from "./collection";
import type { Format } from "./ExportSheet";
import { countCards } from "./format";
import { A4_MM, CARD_MM, CARDS_PER_SHEET, percentOf, sheetSlot } from "./geometry";

const PAGE = { x: 0, y: 0, ...A4_MM };

/** Zeigt klein, was beim Export herauskommt. Bei jedem Format gleich hoch, damit nichts springt, auf niedrigen Bildschirmen kleiner. */
export function ExportPreview({ items, format, bleedMm }: { items: Item[]; format: Format; bleedMm: number }) {
  const pages = Math.ceil(items.length / CARDS_PER_SHEET);
  return (
    <div className="flex flex-col items-center pt-1 pb-4">
      <div key={format} aria-hidden className="fade-in flex h-[clamp(110px,38dvh-135px,190px)] items-center justify-center">
        {format === "sheet" ? (
          <div className="relative h-full bg-white shadow-md ring-1 ring-line" style={{ aspectRatio: `${A4_MM.w} / ${A4_MM.h}` }}>
            {items.slice(0, CARDS_PER_SHEET).map((item, index) => (
              <div key={item.id} className="absolute" style={percentOf(sheetSlot(index), PAGE)}>
                <Thumb id={item.id} />
              </div>
            ))}
          </div>
        ) : format === "image" ? (
          <Fan items={items} />
        ) : (
          <Bleed id={items[0].id} bleedMm={bleedMm} />
        )}
      </div>
      <p className="pt-3 text-[15px] text-secondary">
        {countCards(items.length)}
        {format === "sheet" && ` auf ${pages === 1 ? "einer Seite" : `${pages} Seiten`}`}
      </p>
    </div>
  );
}

function Thumb({ id, className = "" }: { id: string; className?: string }) {
  const url = useThumb(id);
  return url ? <img src={url} alt="" draggable={false} className={`size-full ${className}`} /> : <div className="size-full bg-raised" />;
}

/** Bis zu drei Karten, leicht gefächert. */
function Fan({ items }: { items: Item[] }) {
  const shown = items.slice(0, 3);
  const middle = (shown.length - 1) / 2;
  return (
    <div className="relative h-[84%]" style={{ aspectRatio: "744 / 1040" }}>
      {shown.map((item, index) => (
        <div
          key={item.id}
          className="card-corners absolute inset-0 overflow-hidden shadow-md"
          style={{ transform: `translateX(${(index - middle) * 46}%) rotate(${(index - middle) * 7}deg)` }}
        >
          <Thumb id={item.id} />
        </div>
      ))}
    </div>
  );
}

/** Eine Karte mit Beschnittrand. Die gestrichelte Linie zeigt, wo geschnitten wird. */
function Bleed({ id, bleedMm }: { id: string; bleedMm: number }) {
  const outer = { x: -bleedMm, y: -bleedMm, w: CARD_MM.w + 2 * bleedMm, h: CARD_MM.h + 2 * bleedMm };
  return (
    <div className="relative h-full overflow-hidden shadow-md ring-1 ring-white/25" style={{ aspectRatio: `${outer.w} / ${outer.h}` }}>
      {/* Der Rand der vergrößerten Karte hat genau die Rahmenfarbe */}
      <Thumb id={id} />
      <div className="absolute" style={percentOf({ x: 0, y: 0, ...CARD_MM }, outer)}>
        <Thumb id={id} />
        <span className="absolute inset-0 outline-1 outline-white/80 outline-dashed" />
      </div>
    </div>
  );
}
