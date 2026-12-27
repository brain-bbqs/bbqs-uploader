import { SLOW_TRANSFER } from "./slow-transfer";

interface BatchItem {
  file: File;
}

const isLarge = ({ file }: BatchItem): boolean => file.size >= SLOW_TRANSFER.largeFileBytes;

/**
 * Puts a batch in the order in which its files are scanned, one after another. A file can only be sent
 * once it is scanned, so a huge one must not hold up all the others while it is read: the small files go
 * first, as they are listed, and then the large ones by size, where similar ones stay as they are listed.
 */
export function sortForHashing<T extends BatchItem>(batch: T[]): T[] {
  return batch.sort((a, b) => sizeClass(a) - sizeClass(b));
}

/** Large files are similar between two powers of two: 1 to 2 GiB, 2 to 4 GiB, and so on. */
function sizeClass(item: BatchItem): number {
  return isLarge(item) ? Math.floor(Math.log2(item.file.size)) : 0;
}

/**
 * Calls `upload` for every file of a sorted batch, for up to `limit` of them at a time. Small files spend
 * their time on requests and leave the connection almost idle, so one of the uploads takes the large
 * files, next to the small ones in the others. Each helps out with the rest once its own kind is through.
 */
export async function runUploads<T extends BatchItem>(
  batch: T[],
  limit: number,
  upload: (item: T) => Promise<void>,
): Promise<void> {
  // Turned around, as the last one of a long list is quicker to take than the first.
  const large = batch.filter(isLarge).reverse();
  const small = batch.filter((item) => !isLarge(item)).reverse();
  async function run(first: T[], then: T[]): Promise<void> {
    for (let next = first.pop() ?? then.pop(); next; next = first.pop() ?? then.pop()) await upload(next);
  }
  // The second one, so that a single one starts with the small files.
  await Promise.all(Array.from({ length: limit }, (_, i) => (i === 1 ? run(large, small) : run(small, large))));
}
