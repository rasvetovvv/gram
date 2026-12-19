type Row = { id: string; pending?: boolean };

/** Walk backwards without changing the displayed window until the original is found. */
export async function locateHistory<T extends Row>(
  initial: T[],
  target: string,
  read: (before: string | undefined) => Promise<T[]>,
  signal: AbortSignal,
  pageSize: number
): Promise<T[] | undefined> {
  if (initial.some((row) => row.id === target)) return [];
  let before = initial.find((row) => !row.pending)?.id;
  const seen = new Set<string>();
  const pages: T[][] = [];
  while (!signal.aborted) {
    if (before) {
      if (seen.has(before)) return;
      seen.add(before);
    }
    const page = await read(before);
    if (signal.aborted || !page.length) return;
    pages.push(page);
    if (page.some((row) => row.id === target)) return pages.reverse().flat();
    if (page.length < pageSize) return;
    before = page[0].id;
  }
}

/** Live edits and arrivals that landed during the lookup take precedence. */
export function prependHistory<T extends Row>(page: T[], current: T[]): T[] {
  const known = new Set(current.map((item) => item.id));
  const earlier = page.filter(({ id }) => {
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });
  return earlier.length ? [...earlier, ...current] : current;
}
