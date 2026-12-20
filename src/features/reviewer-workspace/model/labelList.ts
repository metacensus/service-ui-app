/** Entries a vocabulary may hold before its list is split by use and searchable. */
export const LONG_LIST = 12;

/** Matches a search lists at most, per vocabulary. */
export const MATCH_CAP = 50;

type Listable = { key: string; label: string; id: string; aliases?: string[] };

export type LabelList<T> = {
  /** Shown at first, in the order given for a short list and by use for a long one. */
  lead: T[];
  /** Entries no paper uses, or whose use is not known: a long list holds them behind a disclosure. */
  rest: T[];
  /** Entries the query matches, when it narrowed the list. */
  matched: number;
  /** Matches left out of `lead` by the cap. */
  hidden: number;
  /** Whether the query narrowed the list. */
  searching: boolean;
};

const matches = (item: Listable, query: string) =>
  [item.label, item.id, ...(item.aliases ?? [])].some((text) => text.toLowerCase().includes(query));

/**
 * What a list of entries shows. `uses` is the papers using an entry: more than
 * zero is used, zero is unused, undefined is not yet known. A list of at most
 * `LONG_LIST` entries shows all of them in order. A longer one leads with the
 * used entries, most papers first, and holds the rest back; a query lists
 * its matches instead, used first and at most `MATCH_CAP`. Entries whose keys
 * are `pinned` are never held back.
 */
export function listLabels<T extends Listable>(
  items: T[],
  uses: (item: T) => number | undefined,
  { query = "", pinned = [] }: { query?: string; pinned?: string[] } = {}
): LabelList<T> {
  if (items.length <= LONG_LIST) return { lead: items, rest: [], matched: 0, hidden: 0, searching: false };
  const byUse = (a: T, b: T) => (uses(b) ?? 0) - (uses(a) ?? 0);
  const needle = query.trim().toLowerCase();
  if (needle === "") {
    const lead = items.filter((item) => (uses(item) ?? 0) > 0 || pinned.includes(item.key));
    const rest = items.filter((item) => !lead.includes(item));
    return { lead: [...lead].sort(byUse), rest, matched: 0, hidden: 0, searching: false };
  }
  const found = items.filter((item) => matches(item, needle)).sort(byUse);
  const lead = found.slice(0, MATCH_CAP);
  const kept = items.filter((item) => pinned.includes(item.key) && !lead.includes(item));
  return { lead: [...lead, ...kept], rest: [], matched: found.length, hidden: found.length - lead.length, searching: true };
}
