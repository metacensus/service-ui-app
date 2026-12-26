import { Prop_Type, Vote_Position, type Member, type PropSigned, type VoteSigned } from "@metacensus/library-api";
import type { UseQueryResult } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { failed, loaded, pending } from "../queryFixtures";
import Question from "./Question";

const question: PropSigned = {
  id: "q",
  authorId: "u1",
  recorded: "",
  content: { topicId: "t1", type: Prop_Type.TopicQuestion, description: "Does it work?" },
};
const members = loaded<Member[]>([{ id: "u1" }, { id: "u2" }] as Member[]);
const render = (props = loaded([question]), votes = loaded<VoteSigned[]>([]), member = false, membersQuery = members) =>
  renderToStaticMarkup(
    <Question
      topicId="t1"
      userId="u1"
      member={member}
      propsQuery={props}
      votesQuery={votes}
      membersQuery={membersQuery}
      onPropose={() => {}}
    />
  );

describe("Question", () => {
  it("says when no votes are cast", () => {
    expect(render()).toContain("No votes cast yet.");
  });

  it("is loading while the props are pending", () => {
    expect(render(pending())).toContain("Loading the question");
  });

  it("offers a retry when the props fail", () => {
    const html = render(failed());
    expect(html).toContain("Could not load the scientific question.");
    expect(html).toContain("Try again");
  });

  it("offers a member, and only a member, to propose a question when there is none", () => {
    expect(render(loaded([]), undefined, true)).toContain("Propose a scientific question");
    const html = render(loaded([]));
    expect(html).toContain("No scientific question has been set for this topic.");
    expect(html).not.toContain("Propose a scientific question");
  });

  it("shows the question and its tally, and no outcome", () => {
    const html = render(loaded([question]), loaded([{ content: { propId: "q", userId: "u1", position: Vote_Position.For } } as VoteSigned]));
    expect(html).toContain("Does it work?");
    expect(html).toContain('role="meter"');
    expect(html).toContain("1 of 2 members");
    expect(html).not.toMatch(/passed|failed|locked/i);
  });

  it("waits for the members the split is counted out of, and offers a retry when they fail", () => {
    expect(render(undefined, undefined, false, pending())).toContain("Loading the tally");
    expect(render(undefined, undefined, false, { ...failed<Member[]>(), error: new Error("boom") } as UseQueryResult<Member[], Error>)).toContain(
      "Could not load the members the votes are counted out of: boom"
    );
  });

  it("offers a member a vote, and a change once cast", () => {
    expect(render(undefined, undefined, false)).not.toContain(">Vote<");
    expect(render(undefined, undefined, true)).toContain(">Vote<");
    const cast = loaded([{ content: { position: Vote_Position.For, userId: "u1" } } as VoteSigned]);
    expect(render(undefined, cast, true)).toContain("Change your vote");
  });
});
