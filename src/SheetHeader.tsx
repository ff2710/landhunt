import type { ReactNode } from "react";
import { Icon } from "./Icon";

/** Kopfzeile eines Sheets wie in iOS: links zurück, Mitte Titel, rechts Aktion. */
export function Header(props: { left?: ReactNode; title: string; right?: ReactNode }) {
  return (
    <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-2 pb-2">
      <div className="flex">{props.left}</div>
      <h1 className="text-[17px] font-semibold">{props.title}</h1>
      <div className="flex justify-end">{props.right}</div>
    </div>
  );
}

export function TextButton(props: { children: ReactNode; disabled?: boolean; strong?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={`pressable min-h-11 px-2 text-[17px] whitespace-nowrap disabled:opacity-40 ${props.strong ? "font-semibold" : ""}`}
    >
      {props.children}
    </button>
  );
}

/** Umschalter wie in iOS. */
export function Segments<T extends string>(props: {
  label: string;
  disabled?: boolean;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  const { label, value, options, onChange } = props;
  const index = options.findIndex(([id]) => id === value);
  return (
    <div role="radiogroup" aria-label={label} inert={props.disabled} className={`relative mx-4 flex rounded-[10px] bg-raised p-0.5 transition-opacity ${props.disabled ? "opacity-40" : ""}`}>
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 rounded-[8px] bg-active shadow-sm ring-1 ring-line transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          onClick={() => onChange(id)}
          className={`relative h-9 flex-1 text-[15px] after:absolute after:-inset-y-1 after:inset-x-0 ${id === value ? "font-semibold" : ""}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Kleine graue Kapsel für Aktionen, die man als Knopf erkennen soll. Die Tippfläche ist 44 px hoch. */
export function Pill(props: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className="pressable relative h-8 rounded-full bg-fill px-3 text-[15px] font-semibold whitespace-nowrap after:absolute after:-inset-y-1.5 after:inset-x-0"
    >
      {props.children}
    </button>
  );
}

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="pressable flex size-11 items-center justify-center">
      <Icon name="back" />
    </button>
  );
}
