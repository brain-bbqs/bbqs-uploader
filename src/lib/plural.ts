/** The form of an English noun that goes with `count`: "file" for one, "files" for any other number. */
export function plural(count: number, noun: string): string {
  return count === 1 ? noun : `${noun}s`;
}
