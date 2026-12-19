import { Prop_Type, type PropSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { failed, loaded, pending } from "../queryFixtures";
import Statements from "./Statements";

vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());
const seededVotesOn: Record<string, string[]> = {
  s1: [...Array(5).fill("For"), "Against", "Abstain"],
  s2: [...Array(3).fill("For"), ...Array(4).fill("Against")],
  s3: Array(7).fill("For"),
  s4: Array(5).fill("Against"),
  s5: Array(5).fill("Abstain"),
};
vi.mock("@/hooks/useProps", async () => {
  const { loaded } = await import("../queryFixtures");
  return { useVotes: (_: string, propId: string) => loaded(seededVotesOn[propId].map((position) => ({ content: { propId, position } }))) };
});

const statementAt = (n: number): PropSigned => ({
  id: `s${n}`,
  authorId: "u1",
  recorded: `2026-01-0${n}T00:00:00Z`,
  content: { topicId: "t1", type: Prop_Type.Statement, description: n === 1 ? "Dose matters" : `Statement ${n}` },
});
const statement = statementAt(1);
const render = (query = loaded([statement])) => renderToStaticMarkup(<Statements topicId="t1" propsQuery={query} />);

describe("Statements", () => {
  it("is loading while the props are pending", () => {
    expect(render(pending())).toContain("Loading the statements");
  });

  it("offers a retry when the props fail", () => {
    const html = render(failed());
    expect(html).toContain("Could not load the consensus statements.");
    expect(html).toContain("Try again");
  });

  it("says when there are no statements", () => {
    expect(render(loaded([]))).toContain("No consensus statements have been made");
  });

  it("shows the first three of the seeded five statements, each with a meter per position out of its votes, and no outcome", () => {
    const html = render(loaded([1, 2, 3, 4, 5].map(statementAt)));
    expect(html).toContain("Dose matters");
    expect(html).not.toContain("Statement 4");
    expect(html.match(/role="meter"/g)).toHaveLength(9);
    for (const text of ["5 of 7 votes", "1 of 7 votes", "4 of 7 votes", "7 of 7 votes", "0 of 7 votes"]) expect(html).toContain(text);
    expect(html).not.toMatch(/passed|failed/i);
    expect(html).toContain('href="/topics/t1/topic-consensus-statements"');
  });
});
