import { Prop_Type, Vote_Position, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { tally } from "./tally";

const prop = { id: "p", recorded: "2026-03-01T00:00:00Z", content: { topicId: "t", type: Prop_Type.Statement, description: "" } } as unknown as PropSigned;
const vote = (userId: string, position: Vote_Position, recorded = "2026-03-02T00:00:00Z", removal = false, propId = "p"): VoteSigned =>
  ({ recorded, removal: removal ? { recorded } : undefined, content: { topicId: "t", propId, userId, position } }) as unknown as VoteSigned;
const early = (id: string) => ({ id, joined: "2026-01-01T00:00:00Z" });

describe("tally", () => {
  const members = [early("a"), early("b"), early("c"), { id: "late", joined: "2026-04-01T00:00:00Z" }];

  it("counts standing votes by position and names a majority of those counted", () => {
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.For), vote("c", Vote_Position.Against)], members)).toEqual({ for: 2, against: 1, abstain: 0, majority: "for" });
    expect(tally(prop, [vote("a", Vote_Position.Against), vote("b", Vote_Position.Against), vote("c", Vote_Position.Abstain)], members).majority).toBe("against");
  });

  it("is open without more than half on one side", () => {
    expect(tally(prop, [vote("a", Vote_Position.For), vote("b", Vote_Position.Against)], members).majority).toBe("open");
    expect(tally(prop, [], members)).toEqual({ for: 0, against: 0, abstain: 0, majority: "open" });
  });

  it("leaves out withdrawn votes, votes on other props, and people who joined after the prop or are not members", () => {
    const votes = [
      vote("a", Vote_Position.For, "2026-03-02T00:00:00Z", true),
      vote("b", Vote_Position.For, "2026-03-02T00:00:00Z", false, "other"),
      vote("late", Vote_Position.For),
      vote("stranger", Vote_Position.For),
    ];
    expect(tally(prop, votes, members)).toEqual({ for: 0, against: 0, abstain: 0, majority: "open" });
  });

  it("counts a person's newest standing vote once", () => {
    const votes = [vote("a", Vote_Position.For, "2026-03-02T00:00:00Z"), vote("a", Vote_Position.Against, "2026-03-05T00:00:00Z")];
    expect(tally(prop, votes, members)).toMatchObject({ for: 0, against: 1, majority: "against" });
  });
});
