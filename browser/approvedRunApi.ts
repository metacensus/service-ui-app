import { apiPrefix as api, Provenance_Act, type Provenance, type ApprovedRun, type ApprovedRun_Removal, type FailureCode, type Paper, type Publication, type RunChatMessage } from "@metacensus/library-api";
import type { Page } from "@playwright/test";

/** A synthetic run and its approved version, served as the API does, for the specs and for looking at the app. */

export const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

/** A refusal body whose code the contract declares. */
const refusal = (status: number, code: FailureCode, error: string) => json({ error, code }, status);

export const act = (userId: string, kind: keyof typeof Provenance_Act, time: string): Provenance => ({
  producer: { userId, runId: "", role: "", tool: "" },
  act: Provenance_Act[kind],
  method: "read",
  note: "",
  time,
});

export type Removal = ApprovedRun_Removal;

export type Served = {
  /** The approved version as the API holds it; a spec reads and sets it. */
  approved: { revision: number; removed: Removal[]; userId: string };
  /** The conversation, as the API holds it. */
  messages: RunChatMessage[];
  /** The posted bodies of `approved-run` and `message`, in order. */
  posted: { approvedRun: unknown[]; message: unknown[] };
};

export type Options = {
  papers?: number;
  /** Review items per paper, of which `selectedPerPaper` are listed. */
  itemsPerPaper?: number;
  selectedPerPaper?: number | ((paper: number) => number);
  /** Every paper is by this surname, so their names read alike and are lettered. */
  surname?: string;
  revision?: number;
  removed?: Removal[];
  /** The run has no seal yet, as before it is complete. */
  unsealed?: boolean;
  /** Answers every send with this status and code. */
  sendRefusal?: { status: number; code: FailureCode; headers?: Record<string, string> };
  /** Answers the next update with a 409 once. */
  staleOnce?: { revision: number; removed: Removal[]; userId: string };
};

const paperIdOf = (i: number) => `p${i + 1}`;

export async function serveApprovedRun(page: Page, options: Options = {}): Promise<Served> {
  const { papers = 4, itemsPerPaper = 2, selectedPerPaper = 1 } = options;
  const selectedOf = (i: number) => (typeof selectedPerPaper === "number" ? selectedPerPaper : selectedPerPaper(i));
  const publication = (i: number): Publication => ({
    id: `pub${i + 1}`,
    recorded: "2026-01-01T00:00:00Z",
    identifiers: [],
    title: `Synthetic study ${i + 1}`,
    journal: "Journal of Examples",
    published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
    abstract: "",
    authors: options.surname ? [{ family: options.surname, given: "A", literal: "", orcid: "" }] : [],
  });
  const paper = (i: number): Paper & { publication: Publication } => ({
    id: paperIdOf(i),
    recorded: "2026-01-01T00:00:00Z",
    topicId: "t1", publicationId: `pub${i + 1}`, authorId: "u1",
    publication: publication(i),
  });
  const ids = Array.from({ length: papers }, (_, i) => i);
  const served: Served = {
    approved: { revision: options.revision ?? 0, removed: options.removed ?? [], userId: "u1" },
    messages: [],
    posted: { approvedRun: [], message: [] },
  };
  let stale = options.staleOnce;

  await page.route(`**${api}/topic/t1/run`, (route) =>
    route.fulfill(json({ items: [{ id: "r1", recorded: "2026-12-01T00:00:00Z", topicId: "t1", name: "run-1", papers: [], frames: [], ...(options.unsealed ? {} : { seal: {} }) }] })),
  );
  await page.route(`**${api}/topic/t1/run/r1/result*`, (route) =>
    route.fulfill(json({ items: ids.map((i) => ({ id: `res${i + 1}`, paperId: paperIdOf(i), schemaVersion: "s1", rows: 1 })) })),
  );
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result/res(\\d+)$`), (route) => {
    const n = Number(route.request().url().match(/res(\d+)$/)![1]);
    return route.fulfill(
      json({
        id: `res${n}`,
        paperId: paperIdOf(n - 1),
        evidence: [{ key: "a1", kind: "Quote", ref: "", at: "Methods", text: "We enrolled 120 adults." }],
        rows: [{ entity: "Study", key: `s${n}`, parentKey: "", cells: [{ field: "Sample size", values: [{ kind: "Number", number: "120" }], evidenceKeys: ["a1"] }] }],
      }),
    );
  });
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: ids.map(paper) })));
  await page.route(new RegExp(`${api}/publication/pub\\d+/file$`), (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }, { id: "u2" }] })));
  await page.route(new RegExp(`${api}/user/u\\d$`), (route) => {
    const id = route.request().url().split("/").pop()!;
    const name = id === "u2" ? "Dana Ortiz" : "Test User";
    return route.fulfill(json({ id, recorded: "2026-01-01T00:00:00Z", content: { name, email: `${id}@example.com`, country: "US" } }));
  });
  await page.route(new RegExp(`${api}/topic/t1/run/r1/review-set(\\?.*)?$`), (route) =>
    route.fulfill(
      json({
        items: ids.map((i) => ({
          id: `rs${i + 1}`,
          topicId: "t1",
          runId: "r1",
          paperId: paperIdOf(i),
          reviewItems: Array.from({ length: itemsPerPaper }, (_, k) => ({
            key: `k${k}`,
            kind: "value",
            selected: k < selectedOf(i),
            mandatory: k < selectedOf(i),
            seconds: 0,
            summary: `Sample size ${k} of study ${i + 1}`,
            evidenceKeys: ["a1"],
            covers: [],
          })),
        })),
      }),
    ),
  );

  const run = (): ApprovedRun => ({ topicId: "t1", runId: "r1", revision: served.approved.revision, userId: served.approved.userId, removed: served.approved.removed });
  await page.route(new RegExp(`${api}/topic/t1/run/r1/approved-run(\\?.*)?$`), async (route) => {
    if (route.request().method() === "GET") return route.fulfill(json(run()));
    const body = route.request().postDataJSON() as { expectedRevision: number; removed: Removal[] };
    served.posted.approvedRun.push(body);
    if (stale) {
      served.approved = { ...served.approved, ...stale };
      stale = undefined;
      return route.fulfill(refusal(409, "stale_revision", "stale"));
    }
    if (body.expectedRevision !== served.approved.revision) return route.fulfill(refusal(409, "stale_revision", "stale"));
    served.approved = { ...served.approved, revision: served.approved.revision + 1, removed: body.removed };
    return route.fulfill(json(run()));
  });
  await page.route(new RegExp(`${api}/topic/t1/run/r1/message(\\?.*)?$`), async (route) => {
    if (route.request().method() === "GET") {
      const after = Number(new URL(route.request().url()).searchParams.get("after") ?? 0);
      return route.fulfill(json({ items: served.messages.filter((m) => m.seq > after) }));
    }
    served.posted.message.push(route.request().postDataJSON());
    if (options.sendRefusal) {
      const { status, code, headers } = options.sendRefusal;
      return route.fulfill({ ...refusal(status, code, "no"), headers: { "Content-Type": "application/json", ...headers } });
    }
    const text = (route.request().postDataJSON() as { text: string }).text;
    const sent: RunChatMessage = { topicId: "t1", runId: "r1", userId: "u1", seq: served.messages.length + 1, role: "Member" as never, text, cites: [], inReplyTo: 0 };
    served.messages.push(sent);
    return route.fulfill(json(sent));
  });
  return served;
}

/** Waits out the animations running on the page, so a check reads settled colours; one driven by a scroll position has no end of its own, and one that repeats forever, a loading view's refresh bar, never ends; neither is waited on. */
export const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ).then(() => undefined),
  );
