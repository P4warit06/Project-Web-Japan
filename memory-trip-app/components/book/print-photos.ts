// Makes the photos of the book ready for paper. Browser code only.
//
// Our photos are WebP files, and Chrome puts those into a PDF without compressing them: 5.6 MB for each photo, measured
// with ours. JPEG files go in as they are. So every photo becomes a JPEG first, only as large as its place on the paper
// needs. That happens in this browser; no server is asked for anything but the photos themselves.
import { canvasOf, toJpeg } from "@/components/media/resize";

const AT_ONCE = 2;
const QUALITY = 0.85;

/** Whether nobody has unticked the part around it, nor the whole trip in the book of a year. */
const isInBook = (photo: HTMLElement) =>
  [["[data-part]", "[data-keep]"], ["[data-trip-part]", "[data-keep-trip]"]].every(
    ([part, box]) => photo.closest(part)?.querySelector<HTMLInputElement>(box)?.checked !== false,
  );

async function prepare(photo: HTMLImageElement): Promise<string> {
  const { paper = "", side } = photo.dataset;
  const original = new Image();
  original.src = paper;
  await original.decode();
  const canvas = canvasOf({ source: original, width: original.naturalWidth, height: original.naturalHeight }, Number(side));
  const blob = canvas && (await toJpeg(canvas, QUALITY));
  // Phones have little room for these, and iPhones are slow to take it back by themselves.
  if (canvas) canvas.width = canvas.height = 0;
  if (!blob) throw new Error("no JPEG");
  const url = URL.createObjectURL(blob);
  // React sets the address of a photo only when that changes, and here it never does.
  photo.src = url;
  photo.loading = "eager"; // after that, or the browser would still fetch the small file
  await photo.decode();
  delete photo.dataset.paper;
  return url;
}

/** Returns the addresses to give back later (`URL.revokeObjectURL`), and how many photos could not be loaded.
 *  Called again, it does only what is missing. */
export async function preparePhotos(
  book: HTMLElement,
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<{ urls: string[]; failed: number }> {
  const begun = new Set<HTMLImageElement>();
  /** Asked again for each photo: meanwhile somebody may tick a part again or choose other photos for the book. */
  const waiting = () => [...book.querySelectorAll<HTMLImageElement>("img[data-paper]")].filter((photo) => !begun.has(photo) && isInBook(photo));
  const urls: string[] = [];
  let [done, failed] = [0, 0];
  const report = () => onProgress(done, begun.size + waiting().length);
  report();
  const work = async () => {
    for (let [photo] = waiting(); photo && !signal.aborted; [photo] = waiting()) {
      begun.add(photo);
      try {
        urls.push(await prepare(photo));
        delete photo.dataset.failed;
      } catch {
        photo.dataset.failed = "";
        failed += 1;
      }
      done += 1;
      report();
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return { urls, failed };
}
