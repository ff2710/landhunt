// Kleines ZIP ohne Kompression. Fotos und PNGs sind schon komprimiert, und so bleiben alle Bilder
// als Blob liegen, statt gemeinsam in den Arbeitsspeicher zu müssen.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Blob };

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8 = 0x0800;
const DATE_1980 = 0x21; // ZIP verlangt ein Datum. Das echte steht in der Inhaltsdatei.
const MAX = 0xffffffff;

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

export async function writeZip(entries: ZipEntry[], onProgress: (done: number) => void = () => {}): Promise<Blob> {
  const parts: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let directorySize = 0;
  for (const [index, { name, data }] of entries.entries()) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32(await bytesOf(data));

    // Diese 26 Bytes stehen im lokalen Kopf und im Verzeichnis gleich.
    const shared = (view: DataView, at: number) => {
      view.setUint16(at, 20, true);
      view.setUint16(at + 2, UTF8, true);
      view.setUint16(at + 8, DATE_1980, true);
      view.setUint32(at + 10, crc, true);
      view.setUint32(at + 14, data.size, true);
      view.setUint32(at + 18, data.size, true);
      view.setUint16(at + 22, nameBytes.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, LOCAL, true);
    shared(local, 4);
    parts.push(local.buffer as ArrayBuffer, nameBytes, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, CENTRAL, true);
    central.setUint16(4, 20, true);
    shared(central, 6);
    central.setUint32(42, offset, true);
    directory.push(central.buffer as ArrayBuffer, nameBytes);

    offset += 30 + nameBytes.length + data.size;
    directorySize += 46 + nameBytes.length;
    if (offset + directorySize > MAX) throw new Error("Die Sicherung wäre größer als 4 GB.");
    onProgress(index + 1);
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer as ArrayBuffer], { type: "application/zip" });
}

/** Liest das Verzeichnis. Die Inhalte bleiben in der Datei, bis man sie braucht. */
export async function readZip(file: Blob): Promise<Map<string, (type?: string) => Promise<Blob>>> {
  const broken = () => new Error("Das ist keine lesbare Sicherung.");
  const tailStart = Math.max(0, file.size - 22 - 0xffff);
  const tail = new DataView(await file.slice(tailStart).arrayBuffer());
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== END) at--;
  if (at < 0) throw broken();
  const count = tail.getUint16(at + 10, true);
  const start = tail.getUint32(at + 16, true);
  const directory = new DataView(await file.slice(start, start + tail.getUint32(at + 12, true)).arrayBuffer());

  const entries = new Map<string, (type?: string) => Promise<Blob>>();
  let position = 0;
  for (let i = 0; i < count; i++) {
    if (position + 46 > directory.byteLength || directory.getUint32(position, true) !== CENTRAL) throw broken();
    const method = directory.getUint16(position + 10, true);
    const crc = directory.getUint32(position + 16, true);
    const size = directory.getUint32(position + 24, true);
    const nameLength = directory.getUint16(position + 28, true);
    const extra = directory.getUint16(position + 30, true) + directory.getUint16(position + 32, true);
    const offset = directory.getUint32(position + 42, true);
    if (position + 46 + nameLength > directory.byteLength) throw broken();
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, position + 46, nameLength));
    position += 46 + nameLength + extra;
    entries.set(name, async (type = "") => {
      const head = new DataView(await file.slice(offset, offset + 30).arrayBuffer());
      if (method !== 0 || head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) throw broken();
      const from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      const data = file.slice(from, from + size, type);
      const bytes = await bytesOf(data);
      if (bytes.length !== size || crc32(bytes) !== crc) throw new Error("Die Sicherung ist beschädigt.");
      return new Blob([bytes], { type }); // eigene Kopie, unabhängig von der ausgewählten Datei
    });
  }
  return entries;
}
