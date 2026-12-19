import { isChoice, saveFailure } from "@/components/shared/SignedWrite";
import { recheckSigning } from "@/hooks/useCanSign";
import { apiClient } from "@/lib/apiClient";
import { nextWrite } from "@/lib/signingActivity";
import {
  ApiError,
  type Client,
  type Hit,
  type Publication,
} from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";
import { formatDateTime } from "@/lib/date";
import { identifierOf, resolveError } from "../../model/publication";

/** A hit with the publication it found; the contract leaves it optional. */
export type HitRow = Hit & { publication: Publication };

/** A hit's key: the identifier its work is resolved by. */
export const hitKey = (hit: HitRow): string => {
  const identifier = identifierOf(hit.publication);
  return identifier ? `${identifier.scheme} ${identifier.value}` : "";
};

/** What a search found: its hits with a publication, and when PubMed was searched, when the answer says. */
export type Hits = { rows: HitRow[]; searched?: string };

/** What PubMed finds for a term, each hit marked with the topic's paper when it holds one. */
export const hitsQuery = (topicId: string, term: string) =>
  queryOptions({
    queryKey: ["hits", topicId, term],
    queryFn: async (): Promise<Hits> => {
      const { items, searched } = await apiClient.unsigned.listHits({ topicId, term });
      return {
        rows: items.filter((hit): hit is HitRow => hit.publication !== undefined),
        searched,
      };
    },
    enabled: term !== "",
    staleTime: Infinity,
  });

/** The done search's status line: its hit count, how many the topic holds, and when PubMed was searched when known. */
export const hitsSummary = (hits: number, inTopic: number, searched?: string): string =>
  `${hits} ${hits === 1 ? "hit" : "hits"}${inTopic ? `, ${inTopic} already in the topic` : ""}.${searched ? ` PubMed searched ${formatDateTime(searched)}.` : ""}`;

export type Outcome = "added" | "already";

type Writes = Pick<Client, "createPaper" | "unsigned">;

/** The hit's publication: the stored one, else the one its identifier resolves to. */
async function publicationOf(hit: HitRow, client: Writes): Promise<string> {
  if (hit.publication.id) return hit.publication.id;
  try {
    const identifier = identifierOf(hit.publication);
    return (await client.unsigned.createPublication({ identifier })).id;
  } catch (error) {
    const reason = resolveError(error);
    throw reason ? new Error(reason) : error;
  }
}

/**
 * The topic takes up one hit: its publication resolved first when the hit has
 * none, then the paper, one signed write. A 409 on the paper means the topic
 * already holds it.
 */
export async function importHit(
  topicId: string,
  hit: HitRow,
  client: Writes = apiClient,
): Promise<Outcome> {
  const publicationId = await publicationOf(hit, client);
  try {
    await client.createPaper({ topicId, content: { topicId, publicationId } });
    return "added";
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return "already";
    throw error;
  }
}

/** `added` and `already` are the papers the topic took or held; `error` is the first failure's words, and `choice` the dismissed prompt that ended the run. */
export type ImportProgress = {
  done: number;
  of: number;
  added: number;
  already: number;
  failed: number;
  error?: string;
  choice?: unknown;
};

/** The prompts importing asks: one for each paper, which the button shows as one badge and its line counts. */
export const importAsks = (chosen: number) => (chosen > 1 ? { count: chosen, each: "paper" } : undefined);

/**
 * Each chosen hit in order, one signed write apiece, reporting its progress after every one.
 * `left` holds the keys of the hits to try again: the ones that failed, and, when the member dismisses a prompt, that one and the rest, since a dismissal ends the run.
 */
export async function importRun(
  topicId: string,
  chosen: HitRow[],
  report: (progress: ImportProgress) => void,
  client: Writes = apiClient,
): Promise<{ progress: ImportProgress; left: string[] }> {
  let progress: ImportProgress = { done: 0, of: chosen.length, added: 0, already: 0, failed: 0 };
  const left: string[] = [];
  report(progress);
  for (const [index, hit] of chosen.entries()) {
    // This paper's prompt is next, so the line goes back to waiting for it.
    nextWrite();
    try {
      const outcome = await importHit(topicId, hit, client);
      progress = {
        ...progress,
        done: progress.done + 1,
        added: progress.added + (outcome === "added" ? 1 : 0),
        already: progress.already + (outcome === "already" ? 1 : 0),
      };
    } catch (error) {
      recheckSigning(error);
      if (isChoice(error)) {
        left.push(...chosen.slice(index).map(hitKey));
        progress = { ...progress, choice: error };
        report(progress);
        break;
      }
      left.push(hitKey(hit));
      progress = {
        ...progress,
        done: progress.done + 1,
        failed: progress.failed + 1,
        error: progress.error ?? saveFailure(error, "the paper"),
      };
    }
    report(progress);
  }
  return { progress, left };
}
