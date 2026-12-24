import { useState } from "react";
import { CameraScreen } from "./CameraScreen";
import { InstallHint } from "./InstallHint";

const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches ||
  // Ältere iOS-Versionen kennen nur diese Eigenschaft
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function App() {
  // Safari und Homescreen-App haben getrennte Speicher. Darum führt der Weg zuerst auf den Homescreen.
  const [started, setStarted] = useState(isInstalled);
  return started ? <CameraScreen /> : <InstallHint onContinue={() => setStarted(true)} />;
}
