import {
  ApiError,
  type Author,
  type Identifier,
  Identifier_Scheme,
  type Publication,
  type PublicationCreateRequest,
} from "@metacensus/library-api";

import { failureText } from "@/lib/failure";

const authorName = ({ literal, given, family }: Author): string =>
  literal || [given, family].filter(Boolean).join(" ");

export function authorsLine(authors: Author[], max = 3): string {
  const names = authors.map(authorName).filter(Boolean);
  return names.length > max ? `${names.slice(0, max).join(", ")}, et al.` : names.join(", ");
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
 * The request a "DOI or PMID" entry makes: the trimmed entry as an identifier
 * of no scheme, which the server reads. Null when empty.
 */
export function requestOf(entry: string): PublicationCreateRequest | null {
  const text = entry.trim();
  if (!text) return null;
  return { identifier: { scheme: Identifier_Scheme.Unspecified, value: text } };
}

/** Why `CreatePublication` resolved nothing: the server's words for a refused identifier, else its status's. */
export function resolveError(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const refused = error.status === 400 ? error.failure?.error : undefined;
  return (
    failureText(
      error,
      { 400: refused, 404: "No paper with that identifier.", 503: "The resolver can't be reached. Try again." },
      "",
    ) || undefined
  );
}
