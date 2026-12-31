import { apiClient } from "@/lib/apiClient";
import type { Publication, UnsignedClient } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import { type Entries, notIdentifier } from "../model/identifiers";
import { requestOf, resolveError } from "../model/publication";

/** What one entry resolved to: its publication, or the reason it did not. */
type Resolved = { entry: string; publication: Publication; error?: never } | { entry: string; error: string; publication?: never };

/**
 * Each entry in order, one `createPublication` apiece, reporting how many are
 * done after each. A resolved identifier writes its publication whether or not
 * it is later chosen; a second entry for the same publication says so, since a
 * paper is listed once.
 */
export async function resolveAll(
  { entries, invalid }: Entries,
  report: (done: number) => void,
  client: Pick<UnsignedClient, "createPublication"> = apiClient.unsigned,
): Promise<Resolved[]> {
  const first = new Map<string, string>();
  const resolved: Resolved[] = [];
  for (const entry of entries) {
    resolved.push(await resolveEntry(entry, invalid.includes(entry), first, client));
    report(resolved.length);
  }
  return resolved;
}

async function resolveEntry(
  entry: string,
  invalid: boolean,
  first: Map<string, string>,
  client: Pick<UnsignedClient, "createPublication">,
): Promise<Resolved> {
  if (invalid) return { entry, error: notIdentifier(entry) };
  try {
    const publication = await client.createPublication(requestOf(entry)!);
    const earlier = first.get(publication.id);
    if (earlier) return { entry, error: `The same paper as ${earlier}.` };
    first.set(publication.id, entry);
    return { entry, publication };
  } catch (error) {
    return { entry, error: resolveError(error) ?? "The lookup failed. Try again." };
  }
}

/** The entries of a list resolved; they stay as read until the dialog's list changes. */
export const resolvedQuery = (parsed: Entries, report: (done: number) => void) =>
  queryOptions({
    queryKey: ["resolved", parsed.entries],
    queryFn: () => resolveAll(parsed, report),
    staleTime: Infinity,
    retry: false,
  });
