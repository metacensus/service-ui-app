import { Prop_Type, Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import VoteMeters, { voteMeters } from "./VoteMeters";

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

describe("voteMeters", () => {
  const statement = { id: "s1", recorded: "2026-01-10T00:00:00Z", content: { type: Prop_Type.Statement } } as PropSigned;
  const members = ["u1", "u2", "u3", "u4", "u5"].map((id) => ({ id, joined: "2026-01-01T00:00:00Z" }) as Member);
  const cast = (userId: string, position: Vote_Position, extra: Partial<VoteSigned> = {}) =>
    ({ recorded: "2026-01-11T00:00:00Z", content: { propId: "s1", userId, position }, ...extra }) as VoteSigned;

  it("gives each position out of the members who could vote, as the dashboard counts them", () => {
    const withdrawn = cast("u4", Vote_Position.For, { removal: { userId: "u4", recorded: "2026-01-12T00:00:00Z" } });
    const outsider = cast("u9", Vote_Position.For);
    const votes = [cast("u1", Vote_Position.For), cast("u2", Vote_Position.Against), cast("u3", Vote_Position.Abstain), withdrawn, outsider];
    expect(voteMeters(statement, votes, members)).toEqual({
      meters: [
        { label: "For", value: 1, max: 5, valueText: "1 of 5 members", tone: "positive" },
        { label: "Against", value: 1, max: 5, valueText: "1 of 5 members", tone: "problem" },
        { label: "Abstain", value: 1, max: 5, valueText: "1 of 5 members", tone: "neutral" },
      ],
    });
  });

  it("says why there is no meter when no member's vote stands", () => {
    expect(voteMeters(statement, [], members)).toEqual({ empty: "No votes cast yet." });
    expect(voteMeters(statement, [cast("u9", Vote_Position.For)], members)).toEqual({ empty: "No member has voted yet." });
    const elsewhere = { recorded: "2026-01-11T00:00:00Z", content: { propId: "s2", userId: "u1", position: Vote_Position.For } } as VoteSigned;
    expect(voteMeters(statement, [elsewhere], members)).toEqual({ empty: "No votes cast yet." });
  });
});
