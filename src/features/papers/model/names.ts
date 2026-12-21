import type { PaperRefPaper } from "@metacensus/library-ui";
import type { Publication } from "@metacensus/library-api";
import type { PaperRow } from "../data/papers";
import { publishedText } from "./publication";

/** A publication as library-ui's PaperRef reads it: that element takes the date as one string, so this is the one place the app adapts to it. */
export const paperRefOf = (publication: Publication): PaperRefPaper => ({
  ...publication,
  published: publishedText(publication.published),
});

export const publicationsOf = (rows: readonly PaperRow[]): PaperRefPaper[] =>
  [...rows]
    .sort((a, b) => (a.recorded ?? "").localeCompare(b.recorded ?? "") || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((row) => paperRefOf(row.publication));

/** The paper a run's paper id names: its publication, or a stand-in titled by the id, so two unknown papers never read alike. */
export const paperOf = (rows: readonly PaperRow[], paperId: string): PaperRefPaper => {
  const publication = rows.find((row) => row.id === paperId)?.publication;
  return publication ? paperRefOf(publication) : { id: paperId, published: "", authors: [], title: paperId };
};

/** Papers by name, numbers in order (`p2` before `p10`), then by id: the order every list of papers keeps. */
export const byPaperName = (a: { id: string; name: string }, b: { id: string; name: string }): number =>
  a.name.localeCompare(b.name, undefined, { numeric: true }) || a.id.localeCompare(b.id, undefined, { numeric: true });
