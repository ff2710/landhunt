import { describe, expect, it } from "vitest";
import { crc32, readZip, writeZip } from "./zip";

const text = (value: string) => new Blob([value]);

describe("zip", () => {
  it("rechnet die Prüfsumme wie im Standard", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("liest zurück, was es geschrieben hat, auch Umlaute und leere Dateien", async () => {
    const files = await readZip(await writeZip([{ name: "fotos/Höhle.txt", data: text("Moor") }, { name: "leer", data: text("") }]));
    expect([...files.keys()]).toEqual(["fotos/Höhle.txt", "leer"]);
    expect(await (await files.get("fotos/Höhle.txt")!("text/plain")).text()).toBe("Moor");
    expect((await files.get("leer")!()).size).toBe(0);
  });

  it("erkennt fremde und abgeschnittene Dateien", async () => {
    await expect(readZip(text("kein zip"))).rejects.toThrow("keine lesbare Sicherung");
    const zip = await writeZip([{ name: "a", data: text("Inhalt") }]);
    await expect(readZip(zip.slice(0, zip.size - 30))).rejects.toThrow();
  });

  it("erkennt beschädigte Inhalte", async () => {
    const bytes = new Uint8Array(await (await writeZip([{ name: "a", data: text("Inhalt") }])).arrayBuffer());
    bytes[31] ^= 1; // erstes Zeichen des Inhalts: 30 Bytes Kopf und 1 Byte Name davor
    const files = await readZip(new Blob([bytes]));
    await expect(files.get("a")!()).rejects.toThrow("beschädigt");
  });
});
