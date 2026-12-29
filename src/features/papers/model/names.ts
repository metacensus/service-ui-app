import type { PaperRefPaper } from "@metacensus/library-ui";
import type { PaperRow } from "../data/queries";

export const publicationsOf = (rows: readonly PaperRow[]): PaperRefPaper[] =>
  [...rows]
    .sort((a, b) => (a.recorded ?? "").localeCompare(b.recorded ?? "") || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((row) => row.publication);

/** The paper a run's paper id names: its publication, or a stand-in titled by the id, so two unknown papers never read alike. */
export const paperOf = (rows: readonly PaperRow[], paperId: string): PaperRefPaper => {
  const publication = rows.find((row) => row.id === paperId)?.publication;
  return publication ?? { id: paperId, authors: [], title: paperId };
};

/** Papers by name, numbers in order (`p2` before `p10`), then by id: the order every list of papers keeps. */
export const byPaperName = (a: { id: string; name: string }, b: { id: string; name: string }): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true }) || a.id.localeCompare(b.id, undefined, { numeric: true });
