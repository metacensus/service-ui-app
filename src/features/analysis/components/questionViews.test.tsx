import type { Hold, Question } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children }: { to: string; params: Record<string, string>; children: ReactNode }) => (
    <a href={to.replace(/\$(\w+)/g, (_, key: string) => params[key]!)}>{children}</a>
  ),
}));

vi.mock("@/features/papers", () => ({ PaperLink: ({ paperId }: { paperId: string }) => <a>{paperId}</a> }));

import { CATEGORY_HUES, categoryHues } from "../model/colour";
import { QUESTION_STATES, stateLabel, stateOf } from "../model/evidenceQuestion";
import { INITIAL_TABLE, shownQuestions, type QuestionTableState } from "../model/questionTable";
import type { useClaimAll } from "../hooks/useEvidenceQuestions";
import ClaimAllShown from "./ClaimAllShown";
import AllQuestions from "./AllQuestions";
import { CategoryHue, StateChip } from "./shared";
import MyQueue from "./MyQueue";
import QuestionsByCategory from "./QuestionsByCategory";
import QuestionsByPerson from "./QuestionsByPerson";
import QuestionsByStatus from "./QuestionsByStatus";

const markupOf = (node: ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

const hold = (userId: string, submitted?: string): Hold => ({
  topicId: "t1",
  questionId: "",
  userId,
  held: true,
  submitted,
});
const question = (q: Pick<Question, "id" | "text" | "category" | "paperIds" | "holders">): Question => ({
  topicId: "t1",
  methodologyId: "m1",
  ...q,
});

const people = [
  { id: "u1", name: "Ada" },
  { id: "u2", name: "Bo" },
];
const questions: Question[] = [
  question({ id: "q1", text: "Is the first measure stated?", category: "Alpha", paperIds: ["a", "b"], holders: [] }),
  question({ id: "q2", text: "Is the second measure stated?", category: "Alpha", paperIds: ["a"], holders: [hold("u1")] }),
  question({
    id: "q3",
    text: "Is the third measure stated?",
    category: "Beta",
    paperIds: ["a", "b", "c"],
    holders: [hold("u1", "2026-01-01T00:00:00Z"), hold("u2", "2026-01-02T00:00:00Z")],
  }),
];

describe("state and colour", () => {
  it("derives a question's state from its holders' `submitted`", () => {
    expect(questions.map(stateOf)).toEqual(["unclaimed", "held", "answered"]);
  });

  it("reads a hold that is no longer held as no hold", () => {
    const left = question({ id: "q4", text: "Left?", category: "Alpha", paperIds: [], holders: [{ ...hold("u1"), held: false }] });
    expect(stateOf(left)).toBe("unclaimed");
  });

  it("offers no hold controls before the member is known", () => {
    const markup = markupOf(category(undefined));
    expect(markup).not.toContain("Claim:");
    expect(markup).not.toContain("Claim all");
  });

  it("draws every state as a neutral chip with no hue", () => {
    for (const state of QUESTION_STATES) {
      const markup = markupOf(<StateChip state={state} />);
      expect(markup).toContain("mc-status-chip-neutral");
      expect(markup).toContain(stateLabel[state]);
      expect(markup).not.toMatch(/mc-status-chip-(positive|progress|caution|problem)|--mc-series/);
    }
  });

  it("gives each category a series hue, repeating past the scale", () => {
    const four = [...questions, { ...questions[0]!, category: "Gamma" }, { ...questions[0]!, category: "Delta" }];
    const hues = categoryHues(four);
    expect(hues.get("Alpha")).toBe(CATEGORY_HUES[0]);
    expect(hues.get("Beta")).toBe(CATEGORY_HUES[1]);
    expect(hues.get("Delta")).toBe(CATEGORY_HUES[0]);
  });
});

const category = (userId: string | undefined, table: QuestionTableState = INITIAL_TABLE, failed = new Map<string, unknown>()) => (
  <QuestionsByCategory
    topicId="t1"
    questions={questions}
    shown={shownQuestions(questions, people, table)}
    people={people}
    userId={userId}
    table={table}
    onTableChange={() => {}}
    failed={failed}
  />
);

describe("QuestionsByCategory", () => {
  it("is one table with a faceted category and status, and no section per category", () => {
    const markup = markupOf(category("u1"));
    expect(markup.match(/aria-label="Questions"/g)).toHaveLength(1);
    expect(markup).not.toContain("Alpha questions");
    expect(markup).not.toContain("Claim all Alpha");
    expect(markup).toContain("Is the second measure stated?");
    expect(markup).toMatch(/Category[\s\S]*aria-haspopup="dialog"|aria-haspopup="dialog"[\s\S]*Category/);
    expect(markup.match(/aria-haspopup="dialog"/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it("opens a band with the papers and the holders", () => {
    const markup = markupOf(category("u1", { ...INITIAL_TABLE, open: ["q3"] }));
    expect(markup).toContain("<a>a</a> · <a>b</a> · <a>c</a>");
    expect(markup).toContain("Held by Ada (answered), Bo (answered)");
  });

  it("shows a bulk claim's refusal on that row alone, and not once the member holds it", () => {
    const failed = new Map<string, unknown>([["q1", new Error("no")], ["q2", new Error("no")]]);
    const markup = markupOf(category("u1", INITIAL_TABLE, failed));
    expect(markup.match(/We couldn&#x27;t save that\. Try again\./g)).toHaveLength(1);
  });
});

describe("ClaimAllShown", () => {
  const idle = { isPending: false, data: undefined, mutate: () => {} } as unknown as ReturnType<typeof useClaimAll>;

  it("counts the shown questions the member does not hold", () => {
    expect(markupOf(<ClaimAllShown shown={questions} userId="u1" claim={idle} />)).toContain("Claim all shown · 1");
    expect(markupOf(<ClaimAllShown shown={[questions[0]!]} userId="u2" claim={idle} />)).toContain("Claim all shown · 1");
  });

  it("offers nothing without a member or with nothing to claim", () => {
    expect(markupOf(<ClaimAllShown shown={questions} userId={undefined} claim={idle} />)).toBe("");
    expect(markupOf(<ClaimAllShown shown={[questions[1]!, questions[2]!]} userId="u1" claim={idle} />)).toBe("");
  });

  it("counts a question another member holds, and ignores a failure the member has since cleared", () => {
    const another = markupOf(<ClaimAllShown shown={[questions[1]!]} userId="u2" claim={idle} />);
    expect(another).toContain("Claim all shown · 1");
    const stale = { ...idle, data: new Map([["q2", new Error("no")]]) } as unknown as ReturnType<typeof useClaimAll>;
    expect(markupOf(<ClaimAllShown shown={questions} userId="u1" claim={stale} />)).not.toContain("could not be claimed");
  });

  it("says how many could not be claimed", () => {
    const claim = { ...idle, data: new Map([["q1", new Error("no")]]) } as unknown as ReturnType<typeof useClaimAll>;
    expect(markupOf(<ClaimAllShown shown={questions} userId="u1" claim={claim} />)).toContain(
      "1 question could not be claimed; each says why on its row.",
    );
  });
});

describe("CategoryHue", () => {
  it("draws the swatch alone, with the category's name read aloud", () => {
    const markup = markupOf(<CategoryHue category="Beta" hue={CATEGORY_HUES[1]} />);
    expect(markup).toContain(`background:${CATEGORY_HUES[1]}`);
    expect(markup).toContain('<span class="sr-only">Beta</span>');
    expect(markup.replace('<span class="sr-only">Beta</span>', "")).not.toContain("Beta");
  });
});

describe("claiming", () => {
  it("offers Claim, Join and Leave, and nothing to a member who has submitted", () => {
    const table = markupOf(category("u1"));
    expect(table).toContain('aria-label="Claim: Is the first measure stated?"');
    expect(table).toContain('aria-label="Leave: Is the second measure stated?"');
    expect(table).not.toContain("Leave: Is the third measure stated?");
    expect(markupOf(<AllQuestions topicId="t1" questions={questions} people={people} userId="u1" />)).toContain("Claim all shown · 1");
    const other = markupOf(<QuestionsByStatus topicId="t1" questions={questions} people={people} userId="u2" />);
    expect(other).toContain('aria-label="Join: Is the second measure stated?"');
  });

  it("offers Leave in the queue to a member whose review is open", () => {
    const markup = markupOf(<MyQueue topicId="t1" questions={questions} userId="u1" />);
    expect(markup).toContain('aria-label="Leave: Is the second measure stated?"');
  });
});

describe("QuestionsByStatus", () => {
  it("lists a question in the band of its state", () => {
    const markup = markupOf(<QuestionsByStatus topicId="t1" questions={questions} people={people} userId="u1" />);
    for (const band of ["Unclaimed", "Held", "Answered"]) expect(markup).toContain(`aria-label="${band}"`);
    expect(markup).toContain("Is the first measure stated?");
    expect(markup).toContain("Ada, Bo");
  });
});

describe("QuestionsByPerson", () => {
  it("gives each member a column, open and answered apart, and keeps every holder's tile", () => {
    const markup = markupOf(<QuestionsByPerson topicId="t1" questions={questions} people={people} />);
    expect(markup).toContain('aria-label="Ada, open"');
    expect(markup).toContain('aria-label="Ada, answered"');
    expect(markup).toContain('aria-label="Bo, answered"');
    expect(markup.match(/Is the third measure stated\?/g)).toHaveLength(2);
    expect(markup).toContain("3 references");
    expect(markup).toContain("Beta");
  });
});

describe("AllQuestions", () => {
  it("opens on by category and offers the three views", () => {
    const markup = markupOf(<AllQuestions topicId="t1" questions={questions} people={people} userId="u1" />);
    for (const label of ["By category", "By status", "By person"]) expect(markup).toContain(label);
    expect(markup).toContain('aria-label="Questions"');
  });

  it("says there are none when the list is empty", () => {
    const markup = markupOf(<AllQuestions topicId="t1" questions={[]} people={people} userId="u1" />);
    expect(markup).toContain("you claim one to answer it paper by paper.");
  });
});

describe("MyQueue", () => {
  it("is one line per held question, with its glyph, hue, link, references and hold control", () => {
    const markup = markupOf(<MyQueue topicId="t1" questions={questions} userId="u1" />);
    expect(markup.match(/<li /g)).toHaveLength(2);
    expect(markup).toContain('<span class="sr-only">Held</span>');
    expect(markup).toContain("1 reference<");
    expect(markup).toContain("3 references");
    expect(markup).not.toContain("mc-card");
  });

  it("lists the member's questions, open first", () => {
    const markup = markupOf(<MyQueue topicId="t1" questions={questions} userId="u1" />);
    expect(markup).not.toContain("Is the first measure stated?");
    expect(markup.indexOf("Is the second measure stated?")).toBeLessThan(markup.indexOf("Is the third measure stated?"));
  });

  it("says the queue is empty when the member holds none", () => {
    const markup = markupOf(<MyQueue topicId="t1" questions={questions} userId="nobody" />);
    expect(markup).toContain('Claim a question in <a href="#analysis-all">All questions</a> to answer it paper by paper.');
  });
});

describe("a question's link", () => {
  it("leads from the queue and every view to the question's root", () => {
    const root = (id: string) => `href="/topics/t1/topic-analysis/questions/${id}"`;
    const queue = markupOf(<MyQueue topicId="t1" questions={questions} userId="u1" />);
    expect(queue).toContain(root("q2"));
    expect(queue).toContain(root("q3"));
    for (const initialView of ["category", "status", "person"] as const) {
      const markup = markupOf(
        <AllQuestions topicId="t1" questions={questions} people={people} userId="u1" initialView={initialView} />,
      );
      expect(markup).toContain(root("q2"));
      expect(markup).toContain(root("q3"));
    }
  });
});
