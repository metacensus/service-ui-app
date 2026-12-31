import {
  Analysis_Status,
  AnalysisChatMessage_Role,
  AnalysisMeasure_Kind,
  AnalysisSandbox_Kind,
  AnalysisSession_State,
  apiPrefix,
  type Analysis,
  type AnalysisCreateRequest,
  type AnalysisChatMessage,
  type AnalysisChatMessageSendRequest,
  type AnalysisSession,
  type AnalysisSpec,
  type AnalysisSpecCreateRequest,
  type AnalysisSpecUpdateRequest,
  type FailureCode,
  type PaperFilterPreviewRequest,
} from "@metacensus/library-api";
import { changesOf } from "../spec/changes";
import { contentOf } from "../spec/model";
import { CALLS, latestSpecs, outcome, sampleFixture, TOPIC, type AnalysisOptions, type AnalysisState, type Fixture } from "./fixtures";
import { previewPaperFilter } from "./paperFilter";
import { previewOf, studiesOf } from "./preview";

export type FakeResponse = { status: number; body: unknown };

export type Fake = {
  /** The response for a request to the API, or undefined for a URL it holds
   *  no route for. The URL's path carries the API prefix. */
  handle(method: string, url: string, body?: unknown): FakeResponse | undefined;
  /** What the fake holds, and each body posted to the paper filter preview, in order. */
  state(): Fixture & { previews: PaperFilterPreviewRequest[] };
  /** Ends an analysis still `Running` in `state`, as its worker would post it:
   *  the one `id` names, else the latest. A `Complete` one pools the studies
   *  its revision's preview counts, unless `options` names them. */
  finish(state: Exclude<AnalysisState, "Running">, options?: AnalysisOptions & { id?: string }): Analysis;
};

/** What an agent's message holds beyond what the server sets. */
export type AgentMessage = Pick<AnalysisChatMessage, "text" | "about" | "proposal">;

export type FakeOptions = {
  fixture?: Fixture;
  /** The agent's messages after each send, the nth send's at `replies[n]`. */
  replies?: readonly (readonly AgentMessage[])[];
  /** Every route answers 501 `unimplemented`, as staging does until the routes are served. */
  unavailable?: boolean;
  /** The state every spec's session is served in, in place of the one its messages give: `Idle` once every member message has its reply, else `Reading`. */
  session?: Exclude<AnalysisSession_State, AnalysisSession_State.Unspecified>;
  /** Every spec is served without its `preview`, as the standard API serves them. */
  uncounted?: boolean;
  /** The paper filter preview answers 501 `unimplemented`, as staging does until the route is served; no other route changes. */
  unpreviewed?: boolean;
};

const ok = (body: unknown): FakeResponse => ({ status: 200, body });
const fail = (status: number, code: FailureCode, error: string = code): FakeResponse => ({ status, body: { error, code } });
const stale = () => fail(409, "stale_revision", "The spec has a newer revision.");

const ROUTE = new RegExp(
  `^${apiPrefix}/topic/([^/]+)/(analysis-spec|analysis)(?:/([^/]+))?(/confirmation)?$`,
);
const MESSAGE_ROUTE = new RegExp(`^${apiPrefix}/topic/([^/]+)/analysis-spec/([^/]+)/message$`);
const SESSION_ROUTE = new RegExp(`^${apiPrefix}/topic/([^/]+)/analysis-spec/([^/]+)/session$`);
const CALLS_ROUTE = new RegExp(`^${apiPrefix}/analysis-call$`);
const PREVIEW_ROUTE = new RegExp(`^${apiPrefix}/topic/([^/]+)/paper-filter-preview$`);
const RUN_ROUTE = new RegExp(
  `^${apiPrefix}/topic/([^/]+)/run(?:/([^/]+)(?:/(result|vocabulary)(?:/([^/]+))?)?)?$`,
);

/** A fake of the Analysis and Run routes, holding what its fixture says and
 *  keeping the rules the contract states: a write at a stale revision is a 409
 *  `stale_revision`, an analysis from an unconfirmed revision a 409
 *  `unconfirmed`, and an update replaces the spec whole as a new revision,
 *  whose `changes` are what it changes from the one before, and whose
 *  `fromProposal` must name an agent proposal of the spec, else 422 `invalid_content`.
 *  The run routes are reads. A send lists the member's message at once, and
 *  its `replies` on the read after it, as the agent's worker replies later. */
export function createFake({ fixture = sampleFixture(), replies = [], session, unavailable = false, uncounted = false, unpreviewed = false }: FakeOptions = {}): Fake {
  const specs = [...fixture.specs];
  const analyses = [...fixture.analyses];
  const previews: PaperFilterPreviewRequest[] = [];
  const messages: AnalysisChatMessage[] = [];
  const waiting: AnalysisChatMessage[] = [];
  let sends = 0;
  let minted = 0;

  const served = (spec: AnalysisSpec): AnalysisSpec => (uncounted ? { ...spec, preview: undefined } : spec);
  const revisions = (id: string) => specs.filter((s) => s.id === id);
  const latest = (id: string): AnalysisSpec | undefined => revisions(id).at(-1);

  const writeSpec = (id: string, revision: number, user: string, content: Omit<AnalysisSpecCreateRequest, "topicId">, fromProposal = 0) => {
    const previous = latest(id);
    const spec: AnalysisSpec = {
      id,
      recorded: new Date().toISOString(),
      topicId: TOPIC,
      revision,
      userId: user,
      question: content.question,
      selection: content.selection,
      comparability: content.comparability,
      plan: content.plan,
      sandbox: content.sandbox,
      fromProposal,
      changes: previous ? changesOf(contentOf(previous), content) : [],
      preview: previewOf(content, fixture.results, fixture.effects),
    };
    specs.push(spec);
    return spec;
  };

  const handleRun = (method: string, url: URL, match: RegExpExecArray): FakeResponse => {
    const [, topicId, runId, part, resultId] = match;
    if (decodeURIComponent(topicId!) !== TOPIC) return fail(404, "not_found");
    if (method !== "GET") return fail(404, "not_found");
    if (!runId) return ok({ items: fixture.runs });
    const id = decodeURIComponent(runId);
    const run = fixture.runs.find((r) => r.id === id);
    if (!run) return fail(404, "not_found");
    if (!part) return ok(run);
    if (part === "vocabulary") {
      const name = url.searchParams.get("name");
      return ok({ items: fixture.vocabularies.filter((v) => v.runId === id && (!name || v.name === name)) });
    }
    const results = fixture.results.filter((r) => r.runId === id);
    if (resultId) {
      const result = results.find((r) => r.id === decodeURIComponent(resultId));
      return result ? ok(result) : fail(404, "not_found");
    }
    const paperId = url.searchParams.get("paperId");
    return ok({
      items: results
        .filter((r) => !paperId || r.paperId === paperId)
        .map(({ id, recorded, paperId, schemaVersion, rows }) => ({ id, recorded, paperId, schemaVersion, rows: rows.length })),
    });
  };

  const handleMessage = (method: string, url: URL, [, topicId, specId]: RegExpExecArray, body: unknown): FakeResponse => {
    const analysisSpecId = decodeURIComponent(specId!);
    if (decodeURIComponent(topicId!) !== TOPIC || !latest(analysisSpecId)) return fail(404, "not_found");
    messages.push(...waiting.splice(0));
    if (method !== "POST") {
      const after = Number(url.searchParams.get("after") ?? 0);
      return ok({ items: messages.filter((m) => m.analysisSpecId === analysisSpecId && m.seq > after) });
    }
    if (latest(analysisSpecId)!.sandbox === AnalysisSandbox_Kind.Unspecified) return fail(409, "sandbox_required", "The spec names no sandbox.");
    const { text, about } = body as AnalysisChatMessageSendRequest;
    const said = (role: AnalysisChatMessage_Role, content: AgentMessage, userId = ""): AnalysisChatMessage => ({
      recorded: new Date().toISOString(),
      topicId: TOPIC,
      analysisSpecId,
      seq: [...messages, ...waiting].filter((m) => m.analysisSpecId === analysisSpecId).length + 1,
      role,
      userId,
      inReplyTo: 0,
      ...content,
    });
    const sent = said(AnalysisChatMessage_Role.Member, { text, about }, "u1");
    messages.push(sent);
    for (const reply of replies[sends++] ?? []) waiting.push(said(AnalysisChatMessage_Role.Agent, reply));
    return ok(sent);
  };

  const handleSession = (method: string, [, topicId, specId]: RegExpExecArray): FakeResponse => {
    const analysisSpecId = decodeURIComponent(specId!);
    if (decodeURIComponent(topicId!) !== TOPIC || !latest(analysisSpecId)) return fail(404, "not_found");
    if (method !== "GET") return fail(404, "not_found");
    const last = messages.filter((m) => m.analysisSpecId === analysisSpecId).at(-1);
    const state = session ?? (last?.role === AnalysisChatMessage_Role.Member ? AnalysisSession_State.Reading : AnalysisSession_State.Idle);
    const found: AnalysisSession = { topicId: TOPIC, analysisSpecId, state, since: last?.recorded };
    return ok(found);
  };

  const handlePreview = (method: string, [, topicId]: RegExpExecArray, body: unknown): FakeResponse => {
    if (decodeURIComponent(topicId!) !== TOPIC) return fail(404, "not_found");
    if (method !== "POST") return fail(404, "not_found");
    if (unpreviewed) return fail(501, "unimplemented", "Not served yet.");
    const request = body as PaperFilterPreviewRequest;
    previews.push(request);
    const answer = previewPaperFilter(fixture, request);
    return "status" in answer ? fail(answer.status, answer.code, answer.error) : ok(answer);
  };

  const handle: Fake["handle"] = (method, address, body) => {
    const url = new URL(address, "http://fake");
    if (CALLS_ROUTE.test(url.pathname)) return unavailable ? fail(501, "unimplemented", "Not served yet.") : ok({ items: CALLS });
    const preview = PREVIEW_ROUTE.exec(url.pathname);
    if (preview) return unavailable ? fail(501, "unimplemented", "Not served yet.") : handlePreview(method, preview, body);
    const run = RUN_ROUTE.exec(url.pathname);
    const sessionRoute = run ? null : SESSION_ROUTE.exec(url.pathname);
    const message = run || sessionRoute ? null : MESSAGE_ROUTE.exec(url.pathname);
    const match = run || sessionRoute || message ? null : ROUTE.exec(url.pathname);
    if (!run && !sessionRoute && !message && !match) return undefined;
    if (unavailable) return fail(501, "unimplemented", "Not served yet.");
    if (run) return handleRun(method, url, run);
    if (sessionRoute) return handleSession(method, sessionRoute);
    if (message) return handleMessage(method, url, message, body);
    if (!match) return undefined;
    const [, topicId, kind, rawId, confirmation] = match;
    const id = rawId && decodeURIComponent(rawId);
    if (decodeURIComponent(topicId!) !== TOPIC) return fail(404, "not_found");

    if (kind === "analysis-spec") {
      if (!id) {
        if (method === "GET") return ok({ items: latestSpecs({ specs }).map(served) });
        const req = body as AnalysisSpecCreateRequest;
        const created = writeSpec(`as-new-${++minted}`, 1, "u1", req);
        return ok(served(created));
      }
      const spec = latest(id);
      if (!spec) return fail(404, "not_found");
      if (confirmation) {
        const req = body as { revision: number };
        if (req.revision !== spec.revision) return stale();
        // The contract's rule, written out: all four parts of the question are set.
        const { selection: s } = spec;
        if (!s?.outcome || !s.exposure || !s.comparator || !s.measure || s.measure === AnalysisMeasure_Kind.Unspecified) return fail(422, "incomplete", "The revision's question is not complete.");
        const confirmed = { recorded: new Date().toISOString(), topicId: TOPIC, analysisSpecId: id, revision: req.revision, userId: "u1" };
        specs[specs.lastIndexOf(spec)] = { ...spec, confirmation: confirmed };
        return ok(confirmed);
      }
      if (method === "GET") {
        const wanted = Number(url.searchParams.get("revision") ?? 0);
        const found = wanted ? revisions(id).find((s) => s.revision === wanted) : spec;
        return found ? ok(served(found)) : fail(404, "not_found");
      }
      const req = body as AnalysisSpecUpdateRequest;
      if (req.expectedRevision !== spec.revision) return stale();
      if (messages.some((m) => m.analysisSpecId === id) && req.sandbox !== spec.sandbox)
        return fail(409, "sandbox_changed", "The session runs in another sandbox.");
      const proposed = req.fromProposal ?? 0;
      if (proposed !== 0 && !messages.some((m) => m.analysisSpecId === id && m.seq === proposed && m.role === AnalysisChatMessage_Role.Agent && m.proposal))
        return fail(422, "invalid_content", "from_proposal names no proposal of this spec.");
      return ok(served(writeSpec(id, spec.revision + 1, "u1", req, proposed)));
    }

    if (!id) {
      if (method === "GET") return ok({ items: analyses });
      const req = body as AnalysisCreateRequest;
      const spec = revisions(req.analysisSpecId).find((s) => s.revision === req.specRevision);
      if (!spec) return fail(404, "not_found");
      if (!spec.confirmation) return fail(409, "unconfirmed", "No member has confirmed this revision.");
      const now = new Date().toISOString();
      const created: Analysis = {
        id: `an-new-${++minted}`,
        recorded: now,
        started: now,
        topicId: TOPIC,
        analysisSpecId: spec.id,
        specRevision: spec.revision,
        userId: "u1",
        sandbox: req.sandbox,
        status: Analysis_Status.Running,
        error: "",
        findings: [],
      };
      analyses.push(created);
      return ok(created);
    }
    if (method !== "GET") return fail(403, "not_runner");
    const analysis = analyses.find((a) => a.id === id);
    return analysis ? ok(analysis) : fail(404, "not_found");
  };

  const finish: Fake["finish"] = (state, { id, ...options } = {}) => {
    const running = analyses.filter((a) => a.status === Analysis_Status.Running && (!id || a.id === id)).at(-1);
    if (!running) throw new Error(`no analysis${id ? ` ${id}` : ""} is running`);
    const spec = revisions(running.analysisSpecId).find((s) => s.revision === running.specRevision);
    const studies = options.studies ?? (spec && studiesOf(spec, fixture.results, fixture.effects));
    const finished: Analysis = {
      ...running,
      recorded: new Date().toISOString(),
      ...outcome(state, { ...options, studies, specRevision: running.specRevision }),
    };
    analyses[analyses.indexOf(running)] = finished;
    return finished;
  };

  return { handle, finish, state: () => ({ ...fixture, specs: [...specs], analyses: [...analyses], previews: [...previews] }) };
}
