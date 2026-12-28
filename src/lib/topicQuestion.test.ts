import { Prop_Type, type PropSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { questionOf } from "./topicQuestion";

const prop = (id: string, type: Prop_Type, recorded = "2026-01-01"): PropSigned => ({
  id,
  authorId: "u1",
  recorded,
  content: { topicId: "t1", type, description: `${id} text` },
});

describe("questionOf", () => {
  it("finds the topic question among its props", () => {
    expect(questionOf([prop("s1", Prop_Type.Statement), prop("q", Prop_Type.TopicQuestion)])?.id).toBe("q");
  });

  it("takes the newest of several questions, in any order", () => {
    const old = prop("q1", Prop_Type.TopicQuestion, "2026-01-01");
    const latest = prop("q2", Prop_Type.TopicQuestion, "2026-02-01");
    expect(questionOf([old, latest])?.id).toBe("q2");
    expect(questionOf([latest, old])?.id).toBe("q2");
  });

  it("is null for a topic with no question", () => {
    expect(questionOf([prop("s1", Prop_Type.Statement)])).toBeNull();
  });
});
