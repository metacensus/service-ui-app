/** Entries a vocabulary may hold before its list is split by use. */
const LONG_LIST = 12;

/** Matches a search lists at most, per vocabulary. */
export const MATCH_CAP = 50;

type Listable = { key: string; label: string; id: string; aliases: string[] };

export type LabelList<T> = {
  lead: T[];
  /** What a long list holds behind a disclosure: entries no paper uses, or whose use is not known. */
  rest: T[];
  /** Whether the list is long enough to be split and searched. */
  long: boolean;
  /** Entries the query matches, when it narrowed the list. */
  matched: number;
  /** Matches left out of `lead` by the cap. */
  hidden: number;
  searching: boolean;
};

const matches = (item: Listable, query: string) =>
  [item.label, item.id, ...item.aliases].some((text) => text.toLowerCase().includes(query));

/**
 * What a list of entries shows. `uses` is the papers using an entry: more than
 * zero is used, zero is unused, undefined is not yet known. A short list shows
 * every entry in order. A long one leads with the used entries, most papers
 * first, and holds the rest back. A query lists its matches instead, used
 * first. Entries whose keys are `pinned` are never held back.
 */
export function listLabels<T extends Listable>(
  items: T[],
  uses: (item: T) => number | undefined,
  { query = "", pinned = [] }: { query?: string; pinned?: string[] } = {}
): LabelList<T> {
  const long = items.length > LONG_LIST;
  const byUse = (a: T, b: T) => (uses(b) ?? 0) - (uses(a) ?? 0);
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    if (!long) return { lead: items, rest: [], long, matched: 0, hidden: 0, searching: false };
    const lead = new Set(items.filter((item) => (uses(item) ?? 0) > 0 || pinned.includes(item.key)));
    return {
      lead: [...lead].sort(byUse),
      rest: items.filter((item) => !lead.has(item)),
      long,
      matched: 0,
      hidden: 0,
      searching: false,
    };
  }
  const found = items.filter((item) => matches(item, needle)).sort(byUse);
  const shown = new Set(found.slice(0, MATCH_CAP));
  const kept = items.filter((item) => pinned.includes(item.key) && !shown.has(item));
  return { lead: [...shown, ...kept], rest: [], long, matched: found.length, hidden: found.length - shown.size, searching: true };
}
