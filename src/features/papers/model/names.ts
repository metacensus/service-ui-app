import type { PaperRefPaper } from "@metacensus/library-ui";
import type { PaperRow } from "../data/papers";

export const publicationsOf = (rows: readonly PaperRow[]): PaperRefPaper[] =>
  [...rows]
    .sort((a, b) => (a.recorded ?? "").localeCompare(b.recorded ?? "") || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((row) => row.publication);

/** The paper a run's paper id names: its publication, or a stand-in titled by the id, so two unknown papers never read alike. */
export const paperOf = (rows: readonly PaperRow[], paperId: string): PaperRefPaper =>
  rows.find((row) => row.id === paperId)?.publication ?? {
    id: paperId,
    published: "",
    authors: [],
    title: paperId,
  };
