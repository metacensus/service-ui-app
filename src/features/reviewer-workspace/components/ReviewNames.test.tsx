import { PaperNames } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/routerLink", async () => (await import("@/features/topic-dashboard/queryFixtures")).routerLinkStub());

import { papersQuery, publicationsOf, type PaperRow } from "@/features/papers";
import { fixtureIndex, judgment, TOPIC } from "../model/__fixtures__/reviewTaskFixtures";
import { decidedTaskHistory, REVIEW_TASK_DEFAULT_FILTERS, reviewTaskRows, reviewTasksFromIndex } from "../model/reviewTasks";
import ReviewDecidedHistory from "./ReviewDecidedHistory";
import ReviewLandingFilters from "./ReviewLandingFilters";
import ReviewTaskRow from "./ReviewTaskRow";

const row = (id: string, recorded: string): PaperRow =>
  ({
    id,
    recorded,
    publicationId: `pub:${id}`,
    publication: {
      id: `pub:${id}`,
      title: `Trial ${id}`,
      published: { year: "2023", month: "", day: "", season: "", medlineDate: "" },
      authors: [{ family: "Smith", given: "A", literal: "" }],
      identifiers: [],
    },
  }) as unknown as PaperRow;

// P1 and P2 read alike, so they are lettered; P3 is another surname's.
const rows = [row("P1", "2024-01-01"), row("P2", "2024-02-01"), { ...row("P3", "2024-03-01"), publication: { ...row("P3", "").publication, authors: [{ family: "Jones", given: "B", literal: "" }] } } as PaperRow];

function render(children: ReactNode) {
  const client = new QueryClient();
  client.setQueryData(papersQuery(TOPIC).queryKey, rows);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <PaperNames papers={publicationsOf(rows)}>{children}</PaperNames>
    </QueryClientProvider>,
  );
}

const tasks = reviewTasksFromIndex(fixtureIndex());
const scope = { paperIds: ["P1", "P2", "P3"], emptyApproved: false };
const taskRows = reviewTaskRows(tasks, scope, []);
const onP = (paperId: string) => taskRows.find((r) => r.task.paperId === paperId)!;

describe("Review names each paper as its readers do", () => {
  it("names a task row's paper", () => {
    expect(render(<ReviewTaskRow topicId={TOPIC} row={onP("P1")} href="/t" />)).toMatch(/2023a\sSmith/);
    expect(render(<ReviewTaskRow topicId={TOPIC} row={onP("P2")} href="/t" />)).toMatch(/2023b\sSmith/);
  });

  it("names the filter's options by name, in order", () => {
    const html = render(
      <ReviewLandingFilters
        topicId={TOPIC}
        filters={REVIEW_TASK_DEFAULT_FILTERS}
        paperIds={["P3", "P2", "P1"]}
        visibleCount={1}
        totalCount={1}
        onChange={() => {}}
        approvedOnly={null}
        onApprovedOnly={() => {}}
        showCandidates={false}
        onShowCandidates={() => {}}
      />,
    );
    expect(html).toMatch(/2023a\sSmith.*2023b\sSmith.*2023\sJones|2023\sJones.*2023a\sSmith.*2023b\sSmith/);
    expect(html).not.toContain("P1<");
  });

  it("names a decided task's paper in the history", () => {
    const judgments = tasks.filter((task) => task.paperId === "P2").map((task) => judgment(task.itemKey));
    const decided = reviewTaskRows(tasks, scope, judgments).filter((r) => r.task.paperId === "P2");
    const entries = decidedTaskHistory(decided, judgments);
    const html = render(<ReviewDecidedHistory topicId={TOPIC} entries={entries} taskHref={() => "/t"} nameOf={(id) => id} />);
    expect(html).toMatch(/2023b\sSmith · /);
  });
});
