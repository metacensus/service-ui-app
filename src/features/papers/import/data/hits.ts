import { saveFailure } from "@/components/shared/SignedWrite";
import { apiClient } from "@/lib/apiClient";
import {
  ApiError,
  type Hit,
  type Publication,
  type UnsignedClient,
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

type Writes = Pick<UnsignedClient, "createPaper" | "createPublication">;

/** The hit's publication: the stored one, else the one its identifier resolves to. */
async function publicationOf(hit: HitRow, client: Writes): Promise<string> {
  if (hit.publication.id) return hit.publication.id;
  try {
    const identifier = identifierOf(hit.publication);
    return (await client.createPublication({ identifier })).id;
  } catch (error) {
    const reason = resolveError(error);
    throw reason ? new Error(reason) : error;
  }
}

/**
 * The topic takes up one hit: its publication resolved first when the hit has
 * none, then the paper. A 409 on the paper means the topic
 * already holds it.
 */
export async function importHit(
  topicId: string,
  hit: HitRow,
  client: Writes = apiClient.unsigned,
): Promise<Outcome> {
  const publicationId = await publicationOf(hit, client);
  try {
    await client.createPaper({ topicId, publicationId });
    return "added";
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return "already";
    throw error;
  }
}

/** `added` and `already` are the papers the topic took or held, and `error` is the first failure's words. */
export type ImportProgress = {
  done: number;
  of: number;
  added: number;
  already: number;
  failed: number;
  error?: string;
};

/**
 * Each chosen hit in order, one write apiece, reporting its progress after every one.
 * `left` holds the keys of the hits to try again: the ones that failed.
 */
export async function importRun(
  topicId: string,
  chosen: HitRow[],
  report: (progress: ImportProgress) => void,
  client: Writes = apiClient.unsigned,
): Promise<{ progress: ImportProgress; left: string[] }> {
  let progress: ImportProgress = { done: 0, of: chosen.length, added: 0, already: 0, failed: 0 };
  const left: string[] = [];
  report(progress);
  for (const hit of chosen) {
    try {
      const outcome = await importHit(topicId, hit, client);
      progress = {
        ...progress,
        done: progress.done + 1,
        added: progress.added + (outcome === "added" ? 1 : 0),
        already: progress.already + (outcome === "already" ? 1 : 0),
      };
    } catch (error) {
      left.push(hitKey(hit));
      progress = {
        ...progress,
        done: progress.done + 1,
        failed: progress.failed + 1,
        error: progress.error ?? saveFailure(error, "the paper", { signed: false }),
      };
    }
    report(progress);
  }
  return { progress, left };
}
