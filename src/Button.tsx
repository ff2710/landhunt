import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean };

/** Knopf in iOS-Größe: 50 px hoch, 17 px Schrift. */
export function Button({ primary = false, className = "", ...rest }: Props) {
  const color = primary ? "bg-white text-black" : "bg-white/15 text-white";
  return (
    <button
      type="button"
      className={`pressable min-h-[50px] rounded-[14px] px-5 text-[17px] font-semibold whitespace-nowrap disabled:opacity-40 ${color} ${className}`}
      {...rest}
    />
  );
}
