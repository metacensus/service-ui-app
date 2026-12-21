import {
  ApiError,
  type Author,
  type Identifier,
  Identifier_Scheme,
  type Publication,
  type PublicationDate,
  type PublicationCreateRequest,
} from "@metacensus/library-api";

const authorName = ({ literal, given, family }: Author): string =>
  literal || [given, family].filter(Boolean).join(" ");

export function authorsLine(authors: Author[], max = 3): string {
  const names = authors.map(authorName).filter(Boolean);
  return names.length > max ? `${names.slice(0, max).join(", ")}, et al.` : names.join(", ");
}

/** A publication's date as printed: its parts in order ("2021 Mar 4", "2020 Spring"), its free-text date when it holds no parts, else empty. */
export function publishedText(date: PublicationDate | undefined): string {
  if (!date) return "";
  const parts = [date.year, date.month, date.day, date.season].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : date.medlineDate;
}

/** Each scheme as a reader knows it. */
const SCHEME_LABELS: Record<Identifier_Scheme, string> = {
  [Identifier_Scheme.Unspecified]: "",
  [Identifier_Scheme.Doi]: "DOI",
  [Identifier_Scheme.Pmid]: "PMID",
  [Identifier_Scheme.Pmcid]: "PMCID",
  [Identifier_Scheme.Arxiv]: "arXiv",
  [Identifier_Scheme.Isbn]: "ISBN",
  [Identifier_Scheme.Handle]: "Handle",
};

/** A work's identifiers on one line: "DOI 10.1000/xyz123 · PMID 12345678". */
export const identifiersLine = (identifiers: Identifier[]): string =>
  identifiers.map(({ scheme, value }) => `${SCHEME_LABELS[scheme]} ${value}`.trim()).join(" · ");

/** A work's PMID, as its identifiers hold it. */
export const pmidOf = ({ identifiers }: Pick<Publication, "identifiers">): string | undefined =>
  identifiers.find(({ scheme }) => scheme === Identifier_Scheme.Pmid)?.value;

/** The identifier a work is resolved and keyed by: its PMID, else its DOI. */
export const identifierOf = ({ identifiers }: Publication): Identifier | undefined =>
  identifiers.find(({ scheme }) => scheme === Identifier_Scheme.Pmid) ??
  identifiers.find(({ scheme }) => scheme === Identifier_Scheme.Doi);

/**
 * The request a "DOI or PMID" entry makes: digits, or `PMID` and digits, are a
 * PMID; anything else is a DOI, as typed, which the server normalizes. Null
 * when empty.
 */
export function requestOf(entry: string): PublicationCreateRequest | null {
  const text = entry.trim();
  if (!text) return null;
  const pmid = /^(?:pmid:?\s*)?(\d+)$/i.exec(text);
  const identifier = pmid
    ? { scheme: Identifier_Scheme.Pmid, value: pmid[1] }
    : { scheme: Identifier_Scheme.Doi, value: text };
  return { identifier };
}

/** Why `CreatePublication` resolved nothing, as its status says. */
export function resolveError(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  switch (error.status) {
    case 400:
      return "That is not a DOI or PMID.";
    case 404:
      return "No paper with that identifier.";
    case 503:
      return "The resolver can't be reached. Try again.";
    default:
      return undefined;
  }
}
