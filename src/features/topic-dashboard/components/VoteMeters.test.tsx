import { Prop_Type, Vote_Position, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import VoteMeters from "./VoteMeters";

const prop = {
  id: "s1",
  authorId: "u1",
  recorded: "2026-01-01T00:00:00.000Z",
  content: { topicId: "t1", type: Prop_Type.Statement, description: "A statement" },
} as PropSigned;
const members = [{ id: "u1" }, { id: "u2" }] as never;
const vote = (userId: string) =>
  ({ content: { topicId: "t1", propId: "s1", userId, position: Vote_Position.For } }) as VoteSigned;
const render = (votes: VoteSigned[]) => renderToStaticMarkup(<VoteMeters prop={prop} votes={votes} members={members} />);

describe("VoteMeters", () => {
  it("says no votes were cast when there are none", () => {
    expect(render([])).toContain("No votes cast yet.");
  });

  it("does not say so when only non-members have voted", () => {
    const html = render([vote("stranger")]);
    expect(html).toContain("No member has voted yet.");
    expect(html).not.toContain("No votes cast yet.");
  });
});
