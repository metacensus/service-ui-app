import { describe, expect, it } from "vitest";
import { ApiError, Provenance_Act, Value_Kind } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { codedFailure } from "@/test/codedFailure";
import type { ReviewTaskDetail, ReviewTasksDocument } from "../data/reviewIndex";
import type { ProvSource } from "../types";
import { fixtureP1Tasks, judgment, T1, T3 } from "./__fixtures__/reviewTaskFixtures";
import {
  decisionRefusal,
  NOT_MEMBER,
  questionDetail,
  questionLabel,
  questionRowCount,
  questionRowHeaders,
  readOnlyReason,
  taskHistory,
  taskQuestionSections,
} from "./reviewTaskPage";

const source = (quote: string, page: number, location = "sections/a.md"): ProvSource => ({
  quote,
  location,
  resolution: "exact",
  highlight: [{ page, rects: [{ x: 1, y: 2, w: 3, h: 4 }] }],
});

/** A task with a study-wide question, a question in several rows and two row
 *  headers; `task.headers` lists the paper headers out of order on purpose. */
function sectionedDoc(): { doc: ReviewTasksDocument; task: ReviewTaskDetail } {
  const task: ReviewTaskDetail = {
    id: "src:P9:derived:sections/a.md:0000000001",
    kind: "derived",
    title: "t",
    source_line: "Section · A · page 2",
    headers: [
      [2, 3],
      [0, 1],
      [1, 2],
      [3, 0],
    ],
    questions: [
      {
        field: "design",
        value_text: "cohort",
        header: 0,
        values: [{ field: "design", value: "cohort", sources: [0], rows: [0, 1, 2] }],
      },
      {
        field: "n_events",
        value_text: "2",
        spans: [[1, 1], [2, 2]],
        values: [
          { field: "n_events", value: 2, sources: [3, 4], rows: [0] },
          { field: "n_events", value: 2, sources: [3], rows: [1, 2] },
        ],
      },
      {
        field: "n_total",
        value_text: "111",
        header: 1,
        values: [{ field: "n_total", value: 111, sources: [1], rows: [0] }],
      },
      {
        field: "outcome",
        value_text: "grade 3",
        header: 1,
        values: [{ field: "outcome", value: "grade 3", sources: [1], rows: [0] }],
      },
      {
        field: "n_total",
        value_text: "40",
        header: 2,
        values: [{ field: "n_total", value: 40, sources: [], rows: [1, 2] }],
      },
    ],
    citations: [
      { location: "sections/a.md", label: "A", quote: "first quote", pages: [2], resolutions: { exact: 1 }, source: 1 },
      { location: "sections/b.md", label: "B", quote: "second", pages: [5], resolutions: { page_only: 1 }, source: 2 },
    ],
  };
  const doc: ReviewTasksDocument = {
    paper_id: "P9",
    study_wide: { context: ["Design: cohort"], full: ["Design: cohort"] },
    headers: [
      { text: "Whole cohort · 111 patients", detail: "", full: "", state: "row" },
      { text: "DPYD*2A · carriers", detail: "Measure: OR", full: "Variant: DPYD*2A", state: "row" },
      { text: "Study-wide", detail: "", full: "", state: "study_wide" },
      { text: "In several rows", detail: "", full: "", state: "several" },
    ],
    rows: { "0": { key: "r0" }, "1": { key: "r1" }, "2": { key: "r2" } },
    evidence: {
      sources: [
        source("design quote", 1),
        source("first quote", 2),
        source("second", 5, "sections/b.md"),
        source("first  quote", 3),
        source("other quote", 4),
      ],
    },
    tasks: [],
  };
  doc.tasks.push(task);
  return { doc, task };
}

describe("questions under their row headers", () => {
  it("each question sits under its row's header, or under 'In several rows', in file order", () => {
    const { doc, task } = sectionedDoc();
    const sections = taskQuestionSections(doc, task);
    expect(sections.map((s) => [s.header?.text, s.header?.rows, s.questionIndexes])).toEqual([
      ["Study-wide", 3, [0]],
      ["In several rows", 0, [1]],
      ["Whole cohort · 111 patients", 1, [2, 3]],
      ["DPYD*2A · carriers", 2, [4]],
    ]);
  });

  it("a question in several rows lists each row's header with its rows", () => {
    const { doc, task } = sectionedDoc();
    expect(questionRowHeaders(doc, task, task.questions[1])?.map((h) => [h.header?.text, h.rows])).toEqual([
      ["Whole cohort · 111 patients", 1],
      ["DPYD*2A · carriers", 2],
    ]);
    expect(questionRowHeaders(doc, task, task.questions[2])).toBeNull();
    expect(questionRowCount(task, 1)).toBe(3);
    expect(questionRowCount(task, 4)).toBe(2);
  });

  it("each row in the list reads 'field = value', the field's underscores as spaces", () => {
    const { task } = sectionedDoc();
    const labels = task.questions.map(questionLabel);
    expect(labels[1]).toBe("n events = 2");
    expect(labels.some((l) => l.includes("_"))).toBe(false);
    expect(labels.some((l) => l.startsWith("Should "))).toBe(false);
    expect(questionLabel({ field: "n_total", value_text: "shortened…", values: [] })).toBe("n total = shortened…");
  });

  it("a task without headers keeps its questions in one unheaded section", () => {
    const doc = fixtureP1Tasks();
    const t3 = doc.tasks.find((t) => t.id === T3.id)!;
    const bare = { ...t3, headers: [] as [number, number][], questions: t3.questions.map((q) => ({ ...q, header: undefined })) };
    expect(taskQuestionSections(doc, bare)).toEqual([{ header: null, questionIndexes: [0] }]);
  });
});

describe("a question's detail", () => {
  it("the detail is the first value's whole sources and rules", () => {
    const { doc, task } = sectionedDoc();
    const detail = questionDetail(doc, task, 1)!;
    expect(detail.value).toBe(2);
    expect(detail.sources).toEqual([doc.evidence.sources[3], doc.evidence.sources[4]]);
    expect(detail.rules).toBeUndefined();
    const rules = { groups: [{ rowIndexes: [0], rules: [{ rule: "r", version: "", fields: [], passages: [] }] }], withoutRules: [], columns: {} };
    const ruled = { ...task, questions: task.questions.map((q, i) => (i === 1 ? { ...q, values: [{ ...q.values[0], rules }, ...q.values.slice(1)] } : q)) };
    expect(questionDetail(doc, ruled, 1)!.rules).toBe(rules);
    expect(questionDetail(doc, task, 9)).toBeNull();
  });
});

describe("the task's decision history", () => {
  it("lists every member's judgment on the item, newest first, at the server's time where it has one", () => {
    const flag = { ...judgment(T1.item_key, Provenance_Act.Rejected, "u1", "2026-09-23T10:00:00Z") };
    flag.acts = [{ ...flag.acts[0], note: "check the table" }];
    const correct = judgment(T1.item_key, Provenance_Act.Corrected, "u2", "2026-09-23T11:00:00Z");
    correct.corrected = [{ kind: Value_Kind.Number, text: "", number: "2", flag: false, missing: "" }];
    correct.recorded = "2026-09-23T11:00:05Z";
    const other = judgment(T3.item_key, Provenance_Act.Confirmed, "u2", "2026-09-23T12:00:00Z");
    const itemKey = flag.itemKey;
    expect(taskHistory([flag, correct, other], itemKey, runTerms({}))).toEqual([
      { id: correct.id, state: "corrected", userId: "u2", at: "2026-09-23T11:00:05Z", corrected: "2", note: "" },
      { id: flag.id, state: "flagged", userId: "u1", at: "2026-09-23T10:00:00Z", corrected: "", note: "check the table" },
    ]);
    expect(taskHistory([], itemKey, runTerms({}))).toEqual([]);
  });
});

describe("what the review answers when it can't be decided", () => {
  const failure = (status: number, code: string, error = "") =>
    codedFailure("GET", "/api/topic/t1/run/r1/judgment", status, code, error);

  it("is read-only where judgments aren't served, or the caller isn't a member", () => {
    expect(readOnlyReason(failure(503, "unavailable"))).toMatch(/read-only/);
    expect(readOnlyReason(failure(501, "unimplemented"))).toMatch(/read-only/);
    expect(readOnlyReason(failure(403, "not_member"))).toBe(NOT_MEMBER);
    expect(readOnlyReason(failure(500, "internal"))).toBeNull();
    expect(readOnlyReason(null)).toBeNull();
  });

  it("words a refused decision by its code, else by the refusal's own words", () => {
    expect(decisionRefusal(failure(403, "not_member"))).toBe(NOT_MEMBER);
    expect(decisionRefusal(failure(422, "invalid_content"))).toBe(
      "This item is no longer in the run's review, or it can't be corrected."
    );
    expect(decisionRefusal(new ApiError("POST", "/api/topic/t1/run/r1/judgment", 404, ""))).toBe(
      "This item is no longer in the run's review."
    );
    expect(decisionRefusal(failure(400, "invalid_argument", "corrected must hold one value"))).toBe(
      "corrected must hold one value"
    );
    expect(decisionRefusal(new Error("offline"))).toBe("Could not record the decision. Try again.");
  });
});
