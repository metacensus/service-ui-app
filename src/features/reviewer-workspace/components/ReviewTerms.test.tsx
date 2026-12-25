import { Value_Kind, type Result, type ReviewItem, type ReviewSet } from "@metacensus/library-api";
import { runTerms } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

import { papersQuery } from "@/features/papers";
import { reviewIndexFromSets } from "../data/api-units";
import { buildReviewLanding, REVIEW_TASK_DEFAULT_FILTERS, reviewTasksFromIndex } from "../model/reviewTasks";
import ReviewKindSection from "./ReviewKindSection";
import ReviewProgressHeader from "./ReviewProgressHeader";

const TOPIC = "topc:colours";

const batch: Result = {
  id: "result-P1",
  topicId: TOPIC,
  runId: "R",
  paperId: "P1",
  schemaVersion: "1",
  evidence: [],
  rows: [
    {
      entity: "colour_batch",
      key: "b1",
      parentKey: "",
      cells: [{ field: "colour_batch.shade", values: [{ kind: Value_Kind.Text, text: "red", number: "", flag: false, missing: "" }], evidenceKeys: [], derivations: [] }],
    },
  ],
};

const item = (key: string, kind: string): ReviewItem => ({
  key,
  kind,
  selected: true,
  contentSha256: "",
  mandatory: false,
  tier: "",
  seconds: 0,
  summary: "",
  evidenceKeys: [],
  covers: [{ rowKey: "b1", field: "colour_batch.shade" }],
});

const sets: ReviewSet[] = [
  { id: "set-P1", topicId: TOPIC, runId: "R", paperId: "P1", reviewItems: [item('["colour","crimson"]', "low_confidence"), item("pair", "conflict")] },
];

describe("the review landing", () => {
  it("heads each kind and titles each task in a member's words, never a raw kind, key or field", () => {
    const terms = runTerms({});
    const index = reviewIndexFromSets("R", sets, new Map([["P1", batch]]), terms);
    const landing = buildReviewLanding({
      tasks: reviewTasksFromIndex(index),
      scope: { paperIds: ["P1"], emptyApproved: false },
      judgments: [],
      filters: REVIEW_TASK_DEFAULT_FILTERS,
      terms,
    });
    const client = new QueryClient();
    client.setQueryData(papersQuery(TOPIC).queryKey, []);
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ReviewProgressHeader panel={landing.panel} whole={landing.whole} toCheck={landing.toCheck} terms={terms} />
        {landing.sections.map((section) => (
          <ReviewKindSection key={section.kind} topicId={TOPIC} section={section} taskHref={() => "/t"} open onOpen={() => {}} />
        ))}
      </QueryClientProvider>
    );
    const text = markup.replace(/<[^>]*>/g, " ");
    expect(text).toContain("Low-confidence reading");
    expect(text).toContain("Conflict");
    expect(text).toMatch(/\bshade\b/);
    for (const raw of ["crimson", "low_confidence", "colour_batch"]) expect(text.toLowerCase()).not.toContain(raw);
  });
});
