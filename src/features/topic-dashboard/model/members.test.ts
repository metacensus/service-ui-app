import type { PaperRow } from "@/features/papers";
import { Prop_Type, Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { askingToJoin, memberRows } from "./members";

const paper = (id: string, authorId: string, recorded: string) => ({ id, authorId, recorded }) as PaperRow;
const prop = (id: string, authorId: string, type: Prop_Type, recorded: string, text: string, userId?: string, removal = false): PropSigned =>
  ({
    id,
    authorId,
    recorded,
    ...(removal && { removal: { reason: "", recorded } }),
    content: { topicId: "t1", type, description: text, ...(userId && { target: { userId } }) },
  }) as PropSigned;
const vote = (propId: string, userId: string, position: Vote_Position, recorded: string, removal = false): VoteSigned =>
  ({ recorded, ...(removal && { removal: { reason: "", recorded } }), content: { topicId: "t1", propId, userId, position, explanation: "", citations: [] } }) as VoteSigned;

// The same shape of topic in two unrelated fields: only the text the API carries differs.
describe.each([
  { field: "a shoreline survey", text: "Tide pools hold more species at the low mark." },
  { field: "a cathedral restoration", text: "Lime mortar outlasts cement on old stone." },
])("members of $field", ({ text }) => {
  const members: Member[] = [
    { id: "quiet", joined: "2025-01-01T00:00:00Z" },
    { id: "voter", joined: "2025-02-01T00:00:00Z" },
    { id: "author", joined: "2025-03-01T00:00:00Z" },
    { id: "late", joined: "2025-06-01T00:00:00Z" },
  ];
  const papers = [paper("p1", "author", "2025-04-10T00:00:00Z")];
  const props = [
    prop("s1", "author", Prop_Type.Statement, "2025-04-01T00:00:00Z", text),
    prop("gone", "quiet", Prop_Type.Statement, "2026-01-01T00:00:00Z", text, undefined, true),
  ];
  const votes = [
    vote("s1", "voter", Vote_Position.For, "2025-05-01T00:00:00Z"),
    vote("s1", "voter", Vote_Position.Against, "2025-05-20T00:00:00Z"),
    vote("s1", "voter", Vote_Position.For, "2026-02-01T00:00:00Z", true),
  ];

  it("gives each member the newest standing act among papers added, props and votes, newest first, members with none last", () => {
    expect(memberRows(members, papers, props, votes)).toEqual([
      { id: "voter", joined: "2025-02-01T00:00:00Z", lastActed: "2025-05-20T00:00:00Z" },
      { id: "author", joined: "2025-03-01T00:00:00Z", lastActed: "2025-04-10T00:00:00Z" },
      { id: "quiet", joined: "2025-01-01T00:00:00Z", lastActed: undefined },
      { id: "late", joined: "2025-06-01T00:00:00Z", lastActed: undefined },
    ]);
  });

  it("counts a prop later than a paper as the latest act", () => {
    const later = [...props, prop("s2", "author", Prop_Type.Statement, "2025-09-01T00:00:00Z", text)];
    expect(memberRows(members, papers, later, votes)[0]).toMatchObject({ id: "author", lastActed: "2025-09-01T00:00:00Z" });
  });

  it("ignores acts without a timestamp and people who are not members", () => {
    const rows = memberRows(members, [paper("p2", "quiet", ""), paper("p3", "outsider", "2026-03-01T00:00:00Z")], [], []);
    expect(rows.map((row) => row.lastActed)).toEqual([undefined, undefined, undefined, undefined]);
    expect(rows.map((row) => row.id)).toEqual(["quiet", "voter", "author", "late"]);
  });

  it("has no rows for a topic with no members", () => {
    expect(memberRows([], papers, props, votes)).toEqual([]);
  });

  it("lists the people with an open ask to join, with the members' votes for it, newest ask first", () => {
    const asks = [
      prop("a1", "voter", Prop_Type.UserAdmit, "2025-07-01T00:00:00Z", "asks to join", "hopeful"),
      prop("a2", "voter", Prop_Type.UserAdmit, "2025-08-01T00:00:00Z", "asks to join", "eager"),
      prop("a3", "late", Prop_Type.UserAdmit, "2025-08-15T00:00:00Z", "asks to join", "late"),
      prop("a4", "voter", Prop_Type.UserAdmit, "2025-08-20T00:00:00Z", "asks to join", "withdrawn", true),
    ];
    const askVotes = [
      vote("a1", "quiet", Vote_Position.For, "2025-07-02T00:00:00Z"),
      vote("a1", "voter", Vote_Position.For, "2025-07-03T00:00:00Z"),
      vote("a1", "author", Vote_Position.Against, "2025-07-03T00:00:00Z"),
      vote("a1", "stranger", Vote_Position.For, "2025-07-03T00:00:00Z"),
    ];
    expect(askingToJoin([...props, ...asks], askVotes, members).map(({ userId, for: n }) => [userId, n])).toEqual([
      ["eager", 0],
      ["hopeful", 2],
    ]);
  });

  it("lists a person who asks twice once, led by their newest ask, with the votes on both asks counted", () => {
    const asks = [
      prop("a1", "voter", Prop_Type.UserAdmit, "2025-07-01T00:00:00Z", "asks", "hopeful"),
      prop("a2", "voter", Prop_Type.UserAdmit, "2025-08-01T00:00:00Z", "asks again", "hopeful"),
    ];
    const result = askingToJoin(
      asks,
      [
        vote("a1", "quiet", Vote_Position.For, "2025-07-02T00:00:00Z"),
        vote("a1", "voter", Vote_Position.For, "2025-07-02T00:00:00Z"),
        vote("a2", "voter", Vote_Position.For, "2025-08-02T00:00:00Z"),
        vote("a2", "author", Vote_Position.For, "2025-08-02T00:00:00Z"),
        vote("a2", "quiet", Vote_Position.Against, "2025-08-03T00:00:00Z"),
      ],
      members
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ userId: "hopeful", for: 3 });
    expect(result[0]!.asked.id).toBe("a2");
  });

  it("counts a member who voted for an ask once, and not one who joined after it", () => {
    const asks = [prop("a1", "voter", Prop_Type.UserAdmit, "2025-05-01T00:00:00Z", "asks", "hopeful")];
    const result = askingToJoin(asks, [vote("a1", "late", Vote_Position.For, "2025-07-02T00:00:00Z"), vote("a1", "quiet", Vote_Position.For, "2025-07-02T00:00:00Z")], members);
    expect(result[0]).toMatchObject({ for: 1 });
  });
});
