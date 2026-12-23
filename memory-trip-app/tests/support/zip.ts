// Opens a ZIP the way unzip programs do: from the table of contents at its end. Without that table
// the file counts as broken. Reads stored (not compressed) files only, which is what we write.
export function openZip(zip: Buffer): Map<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from("PK\x05\x06"));
  if (end < 0) throw new Error("not a complete ZIP");
  const files = new Map<string, Buffer>();
  let entry = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const [size, nameLength, extraLength] = [zip.readUInt32LE(entry + 24), zip.readUInt16LE(entry + 28), zip.readUInt16LE(entry + 30)];
    const name = zip.toString("utf8", entry + 46, entry + 46 + nameLength);
    const file = zip.readUInt32LE(entry + 42);
    const start = file + 30 + zip.readUInt16LE(file + 26) + zip.readUInt16LE(file + 28);
    if (files.has(name)) throw new Error(`two files are called ${name}`);
    files.set(name, zip.subarray(start, start + size));
    entry += 46 + nameLength + extraLength + zip.readUInt16LE(entry + 32);
  }
  return files;
}
