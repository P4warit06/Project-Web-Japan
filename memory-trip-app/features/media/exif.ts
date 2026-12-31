// Finds the moment a photo was taken inside the file, in the browser, before the photo is made smaller. Nothing
// else is read: the place where it was taken stands in the same block, and this code never looks at it.
// Any file can be broken or made to do harm, so every step stays inside the bytes and the number of steps is fixed.
// The format (a small TIFF file inside the photo): https://en.wikipedia.org/wiki/Exif

/** In a JPEG the block stands at the beginning. Other formats (HEIC) can have it anywhere. */
const JPEG_START = 256 * 1024;
const MOST_BYTES = 32 * 1024 * 1024;
/** "Exif", two zeros, then the TIFF file itself. */
const MARK = [0x45, 0x78, 0x69, 0x66, 0, 0];
/** Some files carry the word without a block behind it. */
const MOST_MARKS = 16;
const MOST_ENTRIES = 512;

const EXIF_BLOCK = 0x8769;
const DATE_TIME_ORIGINAL = 0x9003;
/** "2026:04:05 08:30:15" */
const DATE = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)$/;

/** "YYYY-MM-DDTHH:mm:ss" as the camera wrote it, or null. It may still be nonsense: see `readTakenAt`. */
export async function takenAtOfFile(file: Blob): Promise<string | null> {
  try {
    const start = new Uint8Array(await file.slice(0, JPEG_START).arrayBuffer());
    const isJpeg = start[0] === 0xff && start[1] === 0xd8;
    return takenAtIn(isJpeg || file.size > MOST_BYTES ? start : new Uint8Array(await file.arrayBuffer()));
  } catch {
    return null; // a file that cannot be read has no date either; the upload itself says what is wrong
  }
}

export function takenAtIn(bytes: Uint8Array): string | null {
  let at = -1;
  for (let i = 0; i < MOST_MARKS; i++) {
    at = findMark(bytes, at + 1);
    if (at < 0) return null;
    const date = dateInTiff(new DataView(bytes.buffer, bytes.byteOffset + at + MARK.length, bytes.length - at - MARK.length));
    if (date) return date;
  }
  return null;
}

function findMark(bytes: Uint8Array, from: number): number {
  for (let at = bytes.indexOf(MARK[0], from); at >= 0; at = bytes.indexOf(MARK[0], at + 1)) {
    if (MARK.every((byte, i) => bytes[at + i] === byte)) return at;
  }
  return -1;
}

function dateInTiff(tiff: DataView): string | null {
  try {
    const order = tiff.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return null; // "II" or "MM": which end of a number comes first
    const little = order === 0x4949;
    if (tiff.getUint16(2, little) !== 42) return null;
    const block = findEntry(tiff, tiff.getUint32(4, little), EXIF_BLOCK, little);
    const entry = block === null ? null : findEntry(tiff, tiff.getUint32(block + 8, little), DATE_TIME_ORIGINAL, little);
    if (entry === null) return null;
    const text = tiff.getUint32(entry + 8, little);
    const letters = Array.from({ length: 19 }, (_, i) => String.fromCharCode(tiff.getUint8(text + i))).join("");
    const [, year, month, day, time] = DATE.exec(letters) ?? [];
    return year ? `${year}-${month}-${day}T${time}` : null;
  } catch {
    return null; // an address outside the file
  }
}

/** Where the entry with this number begins in the list that begins at `list`. */
function findEntry(tiff: DataView, list: number, tag: number, little: boolean): number | null {
  const count = Math.min(tiff.getUint16(list, little), MOST_ENTRIES);
  for (let i = 0; i < count; i++) {
    const entry = list + 2 + i * 12;
    if (tiff.getUint16(entry, little) === tag) return entry;
  }
  return null;
}
