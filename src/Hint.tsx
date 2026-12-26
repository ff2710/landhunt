import { Button } from "./Button";

/** Ein klarer Satz und eine Aktion, für leere Zustände und Fehler. */
export function Hint(props: { text: string; action?: string; onAction?: () => void; alert?: boolean }) {
  return (
    <div
      role={props.alert === false ? undefined : "alert"}
      className="fade-in flex flex-col items-center gap-3 py-5 text-center text-[17px] leading-snug"
    >
      <p>{props.text}</p>
      {props.action && <Button onClick={props.onAction}>{props.action}</Button>}
    </div>
  );
}
