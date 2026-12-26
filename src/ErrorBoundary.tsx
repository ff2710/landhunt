import { Component, type ReactNode } from "react";
import { Button } from "./Button";

/** Letztes Netz: Statt eines schwarzen Bildschirms ein klarer Satz und ein Ausweg. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="fixed inset-0 flex flex-col items-center justify-center gap-5 bg-black px-8 text-center text-[17px] leading-snug">
        <p>Da ist etwas schiefgegangen. Deine Sammlung ist sicher auf dem iPhone gespeichert.</p>
        <Button primary onClick={() => location.reload()}>
          Landhunt neu laden
        </Button>
      </main>
    );
  }
}
