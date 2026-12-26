export type ShareFile = { blob: Blob; name: string };

/**
 * Öffnet das Teilen-Menü. Wo es keines für Dateien gibt, werden die Dateien heruntergeladen.
 * Antwort: `false`, wenn das Menü ohne Auswahl geschlossen wurde.
 *
 * iOS öffnet das Menü nur direkt beim Antippen. Die Dateien müssen vorher fertig sein.
 */
export async function shareFiles(items: ShareFile[]): Promise<boolean> {
  const files = items.map(({ blob, name }) => new File([blob], name, { type: blob.type }));
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return false;
      throw error;
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return true;
}
