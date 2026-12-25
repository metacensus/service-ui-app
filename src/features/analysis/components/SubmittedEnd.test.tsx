import type { Hold, Question } from "@metacensus/library-api";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { questions } = vi.hoisted(() => ({ questions: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, search }: { children: ReactNode; to: string; params: Record<string, string>; search?: Record<string, string> }) => (
    <a href={to.replace(/\$(\w+)/g, (_, key: string) => params[key]!)} data-search={search ? JSON.stringify(search) : undefined}>
      {children}
    </a>
  ),
}));
vi.mock("@/features/members", () => ({
  useTopicMembers: () => ({ members: [{ id: "u1" }] }),
  memberName: (m: { id: string }) => m.id,
  isMember: () => true,
}));
vi.mock("@/hooks/useGetUserId", () => ({ useGetUserId: () => ({ userId: "u1" }) }));
vi.mock("../hooks/useEvidenceQuestions", () => ({ useEvidenceQuestions: questions }));
vi.mock("./GuidelineStatements", () => ({ RestingGrades: () => <p>Holder grades</p> }));

import { methodology } from "../model/fixtures";
import { SubmittedEnd } from "./SubmittedEnd";

const hold = (userId: string, submitted?: string): Hold => ({ topicId: "t1", questionId: "", userId, held: true, submitted });
const question = (id: string, holders: Hold[]): Question => ({
  id,
  topicId: "t1",
  methodologyId: "m1",
  text: `Question ${id}?`,
  category: "A",
  paperIds: [],
  holders,
});
const done = "2026-01-01T00:00:00Z";
const end = (list: Question[]) => {
  questions.mockReturnValue({ isSuccess: true, data: list });
  return renderToStaticMarkup(<SubmittedEnd topicId="t1" question={{ id: "q1" }} methodology={methodology} />);
};

describe("SubmittedEnd", () => {
  beforeEach(() => vi.clearAllMocks());

  it("names the next question in the queue", () => {
    const html = end([question("q1", [hold("u1", done)]), question("q2", [hold("u1")])]);
    expect(html).toContain("Next in your queue:");
    expect(html).toContain('href="/topics/t1/topic-analysis/questions/q2"');
    expect(html).toContain("Question q2?");
  });

  it("says the queue is clear when nothing else is held open", () => {
    expect(end([question("q1", [hold("u1", done)])])).toContain("Your queue is clear.");
  });

  it("waits on the holders yet to submit, and shows no grades or proposal yet", () => {
    const html = end([question("q1", [hold("u1", done), hold("u2"), hold("u3")])]);
    expect(html).toContain("Waiting on 2 holders.");
    expect(html).not.toContain("grade");
    expect(html).not.toContain("Propose");
  });

  it("shows each holder's grade and a way to propose a guideline once every holder has submitted", () => {
    const html = end([question("q1", [hold("u1", done), hold("u2", done)])]);
    expect(html).not.toContain("Waiting on");
    expect(html).toContain("Holder grades");
    expect(html).toContain("Propose a guideline statement from this question");
    expect(html).toContain('data-search="{&quot;propose&quot;:&quot;q1&quot;}"');
  });
});
