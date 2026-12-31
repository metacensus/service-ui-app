/** Papers' two views: the topic's papers, and the PubMed search that adds to them. */
export type PapersView = "papers" | "search";

/** The view an address names, if it names one. */
export const viewOf = (value: unknown): PapersView | undefined =>
  value === "papers" || value === "search" ? value : undefined;

/** The papers route's search: the view, held in the address so other pages can link to it. */
export const papersSearch = (search: Record<string, unknown>): { view: PapersView | undefined } => ({
  view: viewOf(search.view),
});

/**
 * The view on show. A non-member has the papers alone. A member has the
 * address's view, else the search when the topic holds no papers and the papers
 * when it holds some; `undefined` until that is known. `count` is the topic's
 * papers once read, and `failed` is a failed read of them.
 */
export const viewShown = (
  view: PapersView | undefined,
  member: boolean | undefined,
  count: number | undefined,
  failed: boolean,
): PapersView | undefined => {
  if (member === undefined) return undefined;
  if (!member) return "papers";
  if (view) return view;
  if (failed) return "papers";
  if (count === undefined) return undefined;
  return count === 0 ? "search" : "papers";
};
