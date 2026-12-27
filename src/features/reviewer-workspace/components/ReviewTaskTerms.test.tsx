import { Provenance_Act, Value_Kind } from "@metacensus/library-api";
import type { Vocabulary } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ terms: undefined as unknown }));
vi.mock("@/features/extraction", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/extraction")>();
  return {
    ...original,
    useRunTerms: () => ({ terms: held.terms, isPending: false }),
    useRunParam: () => undefined,
    useSelectedRun: () => ({ data: undefined }),
  };
});
vi.mock("@/lib/routerLink", () => ({ useRouterLink: () => (to: string) => ({ href: to, linkProps: {} }) }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => undefined }));
vi.mock("@/features/papers", () => ({
  useTopicPapers: () => ({ name: (id: string) => id }),
  PaperLink: ({ paperId }: { paperId: string }) => paperId,
}));
vi.mock("../model/reviewEvidence", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../model/reviewEvidence")>()),
  useReviewEvidence: () => ({ evidence: { sources: [], places: [], subjects: [], links: [] }, paper: "missing", fromPublication: false }),
}));

import { termsOf } from "@/features/extraction";
import { fixtureP1Tasks, judgment, RUN, T1, TOPIC } from "../model/__fixtures__/reviewTaskFixtures";
import { reviewTaskRows, reviewTasksFromIndex } from "../model/reviewTasks";
import { fixtureIndex } from "../model/__fixtures__/reviewTaskFixtures";
import ReviewTaskRow from "./ReviewTaskRow";
import ReviewTaskView from "./ReviewTaskView";

// A vocabulary whose entry `crimson` was retired for `scarlet`; the kind is a fixed engine word the library words.
const terms = termsOf(undefined, [
  {
    name: "colour",
    entries: [{ id: "scarlet", label: "Scarlet" }],
    retired: [{ oldId: "crimson", reason: "merged", replacedBy: "scarlet" }],
  },
] as unknown as Vocabulary[]);

const KIND = "low_confidence";

const index = fixtureIndex();
const sourceTask = index.papers[0]!.task_list[0]!;
const flagged = { ...index, papers: [{ ...index.papers[0]!, task_list: [{ ...sourceTask, kind: KIND }] }] };
const [task] = reviewTasksFromIndex(flagged);
const rows = reviewTaskRows([task!], { paperIds: ["P1"], emptyApproved: false }, []);

const crimson = { kind: Value_Kind.Term, text: "", number: "", flag: false, missing: "", term: { vocabulary: "colour", id: "crimson", printed: "crimson" } };
const corrected = { ...judgment(T1.item_key, Provenance_Act.Corrected), corrected: [crimson] } as unknown as ReturnType<typeof judgment>;

const textOf = (markup: string) => markup.replace(/<[^>]*>/g, " ");
const words = (text: string) => {
  expect(text).toContain("Low-confidence reading");
  expect(text).toContain("Scarlet");
  for (const raw of ["crimson", KIND]) expect(text.toLowerCase()).not.toContain(raw);
  expect(text).not.toContain("_");
};

describe("Review reads a run's terms", () => {
  it("a task row names its kind in words, with no raw word or underscore", () => {
    held.terms = terms;
    const client = new QueryClient();
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ReviewTaskRow topicId={TOPIC} row={rows[0]!} href="/t" nameOf={(id) => id} terms={terms} />
      </QueryClientProvider>,
    );
    const text = textOf(markup);
    expect(text).toContain("Low-confidence reading");
    expect(text).not.toContain(KIND);
    expect(text).not.toContain("_");
  });

  it("a task page names its kind and a retired entry in words, with no raw id or underscore", () => {
    held.terms = terms;
    const doc = fixtureP1Tasks();
    const detail = { ...doc.tasks[0]!, kind: KIND };
    const client = new QueryClient();
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <ReviewTaskView
          topicId={TOPIC}
          runId={RUN}
          base="/review"
          origin={null}
          backHref="/review"
          backLabel="Review"
          doc={doc}
          detail={detail}
          task={task!}
          queue={rows}
          judgments={[corrected]}
          userId="u1"
          readOnly={null}
          decide={async () => undefined}
          nameOf={(id) => id}
          comments={[]}
          reviewerName={null}
          addComment={async () => undefined}
          storageMode="persistent"
          terms={terms}
        />
      </QueryClientProvider>,
    );
    words(textOf(markup.replace(/data-[a-z-]+="[^"]*"|aria-[a-z-]+="[^"]*"/g, "")));
  });
});
