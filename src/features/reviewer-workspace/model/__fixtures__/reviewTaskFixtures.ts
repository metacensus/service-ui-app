// Small review-index and review-tasks fixtures for the landing and decision
// tests. Three papers: P1 has every kind and both levels, P2 one ambiguous and
// one clean task, P3 only a clean task (no ambiguous task).

import type {
  ReviewIndex,
  ReviewIndexTask,
  ReviewTaskDetail,
  ReviewTasksDocument,
} from "../../data/reviewIndex";
import { Provenance_Act, type Judgment } from "@metacensus/library-api";
import { reviewTaskId } from "../../data/api-units";
import type { Removal } from "@/features/extraction";

export const RUN = "run-fixture";
export const TOPIC = "topc:fixture";


function task(
  paper: string,
  kind: ReviewIndexTask["kind"],
  certainty: ReviewIndexTask["certainty"],
  n: number,
  question_count: number,
  members: [number, number][]
): ReviewIndexTask {
  const item_key = `["${kind}",${n}]`;
  return {
    id: reviewTaskId(paper, item_key),
    item_key,
    kind,
    certainty,
    title: `${paper} ${kind} ${certainty} ${n}`,
    source_line: "Table 1 · page 3",
    question_count,
    members,
  };
}

export const T1 = task("P1", "inferred", "ambiguous", 1, 2, [[0, 0], [1, 0], [2, 1]]);
export const T2 = task("P1", "inferred", "clean", 2, 1, [[0, 1]]);
export const T3 = task("P1", "derived", "ambiguous", 3, 1, [[3, 2]]);
export const T4 = task("P1", "verbatim", "clean", 4, 1, [[4, 0]]);
export const U1 = task("P2", "derived", "ambiguous", 1, 1, [[0, 0]]);
export const U2 = task("P2", "derived", "clean", 2, 2, [[1, 0], [2, 0]]);
export const V1 = task("P3", "verbatim", "clean", 1, 1, [[0, 0]]);

/** Display order across papers. */
export const DISPLAY_ORDER = [T1, T2, T3, U1, U2, T4, V1].map((t) => t.id);

export function fixtureIndex(): ReviewIndex {
  const p1 = [T1, T2, T3, T4];
  const p2 = [U1, U2];
  const p3 = [V1];
  return JSON.parse(
    JSON.stringify({
      run_id: RUN,
      papers: [
        { paper_id: "P1", fields: ["a", "b", "c"], task_list: p1 },
        { paper_id: "P2", fields: ["a"], task_list: p2 },
        { paper_id: "P3", fields: ["x"], task_list: p3 },
      ],
    })
  ) as ReviewIndex;
}

/** P1's review-tasks file. T1's question "a" holds two values whose rows
 *  ([1], [0]) merge to [0, 1]; row 4 has no recorded identity. */
export function fixtureP1Tasks(): ReviewTasksDocument {
  const value = (field: string, rows: number[]) => ({
    field,
    value: 1,
    extraction_certainty: "ambiguous",
    sources: [0],
    rows,
  });
  const detail = (
    t: ReviewIndexTask,
    questions: ReviewTaskDetail["questions"]
  ): ReviewTaskDetail => ({
    id: t.id,
    kind: t.kind,
    certainty: t.certainty,
    title: t.title,
    source_line: t.source_line,
    headers: [[0, 1]],
    questions,
    citations: [
      {
        location: "tables/table_1.md",
        label: "Table 1",
        quote: "q",
        pages: [3],
        resolutions: { exact: 1 },
        source: 0,
      },
    ],
  });
  return {
    paper_id: "P1",
    study_wide: { context: [], full: [] },
    headers: [{ text: "Row context", detail: "", full: "", state: "row" }],
    rows: {
      "0": { key: "row-0" },
      "1": { key: "row-1" },
      "2": { key: "row-2" },
      "3": { key: "row-3" },
      "4": null,
    },
    evidence: {
      sources: [{ quote: "q", location: "tables/table_1.md", page: 3 }],
    },
    tasks: [
      detail(T1, [
        { field: "a", value_text: "1", header: 0, values: [value("a", [1]), value("a", [0])] },
        { field: "b", value_text: "1", header: 0, values: [value("b", [2])] },
      ]),
      detail(T2, [{ field: "b", value_text: "1", header: 0, values: [value("b", [0])] }]),
      detail(T3, [{ field: "c", value_text: "1", header: 0, values: [value("c", [3])] }]),
      detail(T4, [{ field: "a", value_text: "1", header: 0, values: [value("a", [4])] }]),
    ],
  };
}

/** The papers a version removes, by id, each with a reason. */
export const removedOf = (...papers: string[]): ReadonlyMap<string, Removal> =>
  new Map(papers.map((paperId) => [paperId, { paperId, why: "Out of scope", acts: [] }]));

/** A member's judgment on an item, as the API lists it. */
export function judgment(
  itemKey: string,
  act: Provenance_Act.Confirmed | Provenance_Act.Corrected | Provenance_Act.Rejected = Provenance_Act.Confirmed,
  userId = "u1",
  time = "2026-07-13T00:00:00Z"
): Judgment {
  return {
    id: `${itemKey} ${userId} ${time}`,
    topicId: TOPIC,
    runId: RUN,
    userId,
    itemKey,
    contentSha256: "",
    acts: [{ producer: { userId, runId: "", role: "", tool: "" }, act, method: "read", note: "", time }],
    corrected: [],
  };
}
