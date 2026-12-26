import { Prop_Type, Vote_Position, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { membersAt, standingStatements, standingVotes, tally } from "./tally";

const prop = { id: "p", recorded: "2026-03-01T00:00:00Z", content: { topicId: "t", type: Prop_Type.Statement, description: "" } } as unknown as PropSigned;
const vote = (userId: string, position: Vote_Position, recorded = "2026-03-02T00:00:00Z", removal = false, propId = "p"): VoteSigned =>
  ({ recorded, removal: removal ? { recorded } : undefined, content: { topicId: "t", propId, userId, position } }) as unknown as VoteSigned;
const early = (id: string) => ({ id, joined: "2026-01-01T00:00:00Z" });

describe("tally", () => {
  const members = [early("a"), early("b"), early("c"), { id: "late", joined: "2026-04-01T00:00:00Z" }];

  it("counts standing votes by position and names a majority of those counted", () => {
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.For), vote("c", Vote_Position.Against)], members)).toEqual({ for: 2, against: 1, abstain: 0, majority: "for", eligible: 3 });
    expect(tally(prop, [vote("a", Vote_Position.Against), vote("b", Vote_Position.Against), vote("c", Vote_Position.Abstain)], members).majority).toBe("against");
  });

  it("is open without more than half on one side", () => {
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.Against)], members).majority).toBe("open");
    expect(tally(prop, [], members)).toEqual({ for: 0, against: 0, abstain: 0, majority: "open", eligible: 3 });
  });

  it("leaves out withdrawn votes, votes on other props, and people who joined after the prop or are not members", () => {
    const votes = [
      vote("a", Vote_Position.For, "2026-03-02T00:00:00Z", true),
      vote("b", Vote_Position.For, "2026-03-02T00:00:00Z", false, "other"),
      vote("late", Vote_Position.For),
      vote("stranger", Vote_Position.For),
    ];
    expect(tally(prop, votes, members)).toEqual({ for: 0, against: 0, abstain: 0, majority: "open", eligible: 3 });
  });

  it("counts abstentions in the denominator, so a majority needs more than half of everyone counted", () => {
    const four = [...members, early("d")];
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.For), vote("c", Vote_Position.Abstain), vote("d", Vote_Position.Abstain)], four)).toEqual({ for: 2, against: 0, abstain: 2, majority: "open", eligible: 4 });
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.Abstain), vote("c", Vote_Position.Abstain)], members)).toMatchObject({ for: 1, abstain: 2, majority: "open" });
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.For), vote("c", Vote_Position.Abstain)], members).majority).toBe("for");
  });

  it("counts a person's newest standing vote once", () => {
    const votes = [vote("a", Vote_Position.For, "2026-03-02T00:00:00Z"), vote("a", Vote_Position.Against, "2026-03-05T00:00:00Z")];
    expect(tally(prop, votes, members)).toMatchObject({ for: 0, against: 1, majority: "against" });
  });
});

describe("standingVotes", () => {
  it("keeps each person's newest standing vote on each prop, and a withdrawn one steps back to the one before", () => {
    const votes = [
      vote("a", Vote_Position.For, "2026-03-02T00:00:00Z"),
      vote("a", Vote_Position.Against, "2026-03-05T00:00:00Z"),
      vote("a", Vote_Position.Abstain, "2026-03-06T00:00:00Z", true),
      vote("a", Vote_Position.For, "2026-03-03T00:00:00Z", false, "other"),
      vote("b", Vote_Position.For),
    ];
    expect(standingVotes(votes).map((held) => [held.content?.userId, held.content?.propId, held.content?.position])).toEqual([
      ["a", "p", Vote_Position.Against],
      ["a", "other", Vote_Position.For],
      ["b", "p", Vote_Position.For],
    ]);
  });
});

describe("membersAt", () => {
  it("keeps the members who had joined by the time the prop was recorded, and one whose joined is unknown", () => {
    const members = [early("a"), { id: "late", joined: "2026-04-01T00:00:00Z" }, { id: "unknown" }];
    expect(membersAt(prop, members).map((member) => member.id)).toEqual(["a", "unknown"]);
    expect(membersAt({ ...prop, recorded: "2026-05-01T00:00:00Z" }, members).map((member) => member.id)).toEqual(["a", "late", "unknown"]);
  });
});

describe("standingStatements", () => {
  const of = (id: string, type: Prop_Type, removal = false) =>
    ({ id, recorded: "2026-03-01T00:00:00Z", removal: removal ? { recorded: "2026-03-02T00:00:00Z" } : undefined, content: { topicId: "t", type, description: id } }) as unknown as PropSigned;

  it("keeps statements and guideline statements that are not withdrawn, and no other kind of prop", () => {
    const props = [
      of("s", Prop_Type.Statement),
      of("g", Prop_Type.GuidelineStatement),
      of("gone", Prop_Type.Statement, true),
      of("q", Prop_Type.TopicQuestion),
      of("a", Prop_Type.UserAdmit),
    ];
    expect(standingStatements(props).map((statement) => statement.id)).toEqual(["s", "g"]);
  });
});
