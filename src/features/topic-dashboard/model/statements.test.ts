import { Prop_Type, Vote_Position, type Member, type PropSigned, type Question, type VoteSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { questionRows, statementRows } from "./statements";

const statement = (id: string, recorded: string, type = Prop_Type.Statement, extra: object = {}): PropSigned =>
  ({ id, authorId: "u1", recorded, content: { topicId: "t", type, description: `${id} text`, ...extra } }) as unknown as PropSigned;
const vote = (propId: string, userId: string, position: Vote_Position, recorded = "2026-06-01T00:00:00Z"): VoteSigned =>
  ({ recorded, content: { topicId: "t", propId, userId, position } }) as unknown as VoteSigned;
const member = (id: string, joined = "2026-01-01T00:00:00Z"): Member => ({ id, joined });

// The same assertions hold for a topic in any field: only the record kinds, enum values, times and ids decide the rows.
const topics = {
  "orchard pollination": ["u1", "u2", "u3", "u4"],
  "bridge fatigue": ["alpha", "beta", "gamma", "delta"],
};

describe.each(Object.entries(topics))("statementRows, %s", (_field, [a, b, c, d]) => {
  const members = [member(a), member(b), member(c), member(d, "2026-09-01T00:00:00Z")];

  it("counts each position and the members who have not voted, summing to the members who could vote", () => {
    const rows = statementRows(
      [statement("s1", "2026-05-01T00:00:00Z")],
      [vote("s1", a, Vote_Position.For), vote("s1", b, Vote_Position.Against), vote("s1", d, Vote_Position.For)],
      members
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ members: 3, for: 1, against: 1, abstain: 0, notVoted: 1, level: undefined });
    expect(rows[0].for + rows[0].against + rows[0].abstain + rows[0].notVoted).toBe(rows[0].members);
  });

  it("leaves out a member who joined after the statement was recorded, and counts them on one recorded later", () => {
    const [row] = statementRows([statement("s1", "2026-10-01T00:00:00Z")], [vote("s1", d, Vote_Position.Abstain)], members);
    expect(row).toMatchObject({ members: 4, abstain: 1, notVoted: 3 });
  });

  it("lists statements and guideline statements, newest first, and neither the question nor a removed statement", () => {
    const removed = { ...statement("gone", "2026-08-01T00:00:00Z"), removal: { userId: a, recorded: "2026-08-02T00:00:00Z" } } as PropSigned;
    const rows = statementRows(
      [
        statement("old", "2026-02-01T00:00:00Z"),
        statement("question", "2026-07-01T00:00:00Z", Prop_Type.TopicQuestion),
        statement("guide", "2026-04-01T00:00:00Z", Prop_Type.GuidelineStatement, { guideline: { level: "Moderate", strength: "Strong" } }),
        removed,
        statement("new", "2026-06-01T00:00:00Z"),
        statement("undated", ""),
      ],
      [],
      members
    );
    expect(rows.map((row) => row.statement.id)).toEqual(["new", "guide", "old", "undated"]);
    expect(rows.find((row) => row.statement.id === "guide")?.level).toBe("Moderate");
  });

  it("has no rows for a topic with no statements, and every member not voted when nobody has", () => {
    expect(statementRows([], [], members)).toEqual([]);
    expect(statementRows([statement("s1", "2026-05-01T00:00:00Z")], [], members)[0]).toMatchObject({ members: 3, notVoted: 3 });
  });
});

describe("questionRows", () => {
  const question = (id: string, category: string, paperIds: string[], holders: Question["holders"]): Question =>
    ({ id, topicId: "t", text: `${id} text`, category, paperIds, holders }) as Question;

  it.each([
    ["a cardiology review", "Outcome A"],
    ["a soil survey", "Moisture"],
  ])("gives each question its paper count and the members holding it, %s", (_field, category) => {
    const rows = questionRows([
      question("q1", category, ["p1", "p2"], [
        { userId: "a", held: true, submitted: "2026-06-01T00:00:00Z" },
        { userId: "b", held: false },
        { userId: "c", held: true },
      ] as Question["holders"]),
      question("q2", category, [], []),
    ]);
    expect(rows).toEqual([
      { id: "q1", text: "q1 text", category, papers: 2, holders: [{ userId: "a", submitted: true }, { userId: "c", submitted: false }] },
      { id: "q2", text: "q2 text", category, papers: 0, holders: [] },
    ]);
  });
});
