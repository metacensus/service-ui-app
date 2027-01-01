import { saveFailure } from "@/components/shared/SignedWrite";
import { apiClient } from "@/lib/apiClient";
import { ApiError, type UnsignedClient } from "@metacensus/library-api";
import { formatDateTime } from "@/lib/date";
import { identifierOf, resolveError } from "../../model/publication";
import type { HitRow } from "./queries";

/** A hit's key: the identifier its work is resolved by. */
export const hitKey = (hit: HitRow): string => {
  const identifier = identifierOf(hit.publication);
  return identifier ? `${identifier.scheme} ${identifier.value}` : "";
};

/** The most hits PubMed answers; a search that reaches it has more behind it. */
export const HIT_CAP = 100;

/**
 * The done search's status line: how many hits it shows, whether PubMed's
 * `answered` count reached its cap, how many of the topic's `held` papers they include (left out
 * when the topic holds none), and when PubMed was searched when known.
 */
export const hitsSummary = ({ hits, answered, found, held, searched }: { hits: number; answered: number; found: number; held?: number; searched?: string }): string => {
  const capped = answered >= HIT_CAP;
  return [
    capped ? `${hits} hits, PubMed's cap: refine the term to see the rest` : `${hits} ${hits === 1 ? "hit" : "hits"}`,
    held ? `finds ${found} of the topic's ${held} ${held === 1 ? "paper" : "papers"}${capped ? " among them" : ""}` : undefined,
    searched ? `PubMed searched ${formatDateTime(searched)}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
};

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

/** What a finished run says: what the topic took, what it held, and what it did not, with the first failure. */
const runSummary = ({ of, added, already, error }: ImportProgress): string => {
  const notAdded = of - added - already;
  if (notAdded === 0) return `${of} of ${of} done.`;
  const held = already ? `, ${already} already in the topic` : "";
  return `${added} added${held}, ${notAdded} not added.${error ? ` ${error}` : ""}`;
};

/** A run's status line: the one it is adding while it runs, its summary once done. */
export const runLine = (progress: ImportProgress): string =>
  progress.done < progress.of ? `Adding ${progress.done + 1} of ${progress.of}…` : runSummary(progress);
