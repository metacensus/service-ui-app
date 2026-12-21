import type { PaperRow } from "@/features/papers";
import { Prop_Type, Vote_Position, type Member, type PropSigned, type UserRecord, type VoteSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { failed, loaded, pending } from "../queryFixtures";
import ActionItems from "./ActionItems";

vi.mock("@/features/papers", async (importOriginal) => (await import("../queryFixtures")).paperNamesStub(await importOriginal<object>()));
vi.mock("@/lib/routerLink", async () => (await import("../queryFixtures")).routerLinkStub());

const statement: PropSigned = {
  id: "s1",
  authorId: "u1",
  recorded: "",
  content: { topicId: "t1", type: Prop_Type.Statement, description: "Dose matters" },
};
const screen: PropSigned = {
  id: "ta1",
  authorId: "u1",
  recorded: "",
  content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "", subject: { paperId: "p1" } },
};
const paper = { id: "p1", topicId: "t1", publicationId: "pub1", recorded: "", publication: { id: "pub1", title: "A trial of creatine" } } as PaperRow;
const voteOn = (propId: string) => ({ content: { propId, topicId: "t1", userId: "7", position: Vote_Position.For } }) as VoteSigned;

const self = { id: "7" } as UserRecord;
type Review = Parameters<typeof ActionItems>[0]["extraction"];
const read: Review = { summary: null, isPending: false, isError: false, refetch: async () => {} };

const render = (
  props = loaded([statement]),
  myVotes = loaded<VoteSigned[]>([]),
  papers = loaded<PaperRow[]>([]),
  screening = loaded<PropSigned[]>([]),
  selfQuery = loaded(self),
  membersQuery = loaded([{ id: "7" } as Member]),
  extraction: Review = read
) =>
  renderToStaticMarkup(
    <ActionItems topicId="t1" selfQuery={selfQuery} membersQuery={membersQuery} propsQuery={props} myVotesQuery={myVotes} papersQuery={papers} screeningQuery={screening} extraction={extraction} />
  );

describe("ActionItems", () => {
  it("is loading while a read is pending", () => {
    expect(render(loaded([statement]), pending())).toContain("Loading your action items");
    expect(render(loaded([statement]), loaded([]), loaded([]), pending())).toContain("Loading your action items");
  });

  it("is loading while the user's own read is pending", () => {
    expect(render(loaded([statement]), loaded([]), loaded([]), loaded([]), pending())).toContain("Loading your action items");
  });

  it("offers a retry when the user's own read fails", () => {
    const selfQuery = failed<UserRecord>();
    const html = render(loaded([statement]), loaded([]), loaded([]), loaded([]), selfQuery);
    expect(html).toContain("Could not load your action items.");
    expect(html).toContain("Try again");
  });

  it("offers a retry when a read fails", () => {
    for (const html of [render(failed()), render(loaded([statement]), loaded([]), failed())]) {
      expect(html).toContain("Could not load your action items.");
      expect(html).toContain("Try again");
    }
  });

  it("asks a non-member for no vote, saying only members vote", () => {
    const html = render(loaded([statement]), loaded([]), loaded([paper]), loaded([screen]), loaded(self), loaded([{ id: "8" } as Member]));
    expect(html).toContain("Only the topic&#x27;s members vote on its statements and papers.");
    expect(html).not.toContain("Dose matters");
    expect(html).not.toContain("Screen papers");
  });

  it("is loading while the members read is pending", () => {
    expect(render(loaded([statement]), loaded([]), loaded([]), loaded([]), loaded(self), pending<Member[]>())).toContain("Loading your action items");
  });

  it("offers a retry when the members read fails", () => {
    expect(render(loaded([statement]), loaded([]), loaded([]), loaded([]), loaded(self), failed<Member[]>())).toContain("Try again");
  });

  it("is caught up with nothing to act on", () => {
    expect(render(loaded([statement]), loaded([voteOn("s1")]))).toContain("You&#x27;re all caught up");
  });

  it("is loading, not caught up, while the review counts are read", () => {
    const html = render(loaded([statement]), loaded([voteOn("s1")]), undefined, undefined, undefined, undefined, { ...read, isPending: true });
    expect(html).not.toContain("all caught up");
    expect(html).toContain("Loading your action items");
  });

  it("offers a retry when the review counts fail, beside the items it has", () => {
    const html = render(loaded([statement]), loaded([]), undefined, undefined, undefined, undefined, { ...read, isError: true });
    expect(html).toContain("Vote on consensus statements (1)");
    expect(html).toContain("Could not check the extraction for items to review.");
    expect(html).not.toContain("all caught up");
  });

  it("links each item under its category", () => {
    const html = render(loaded([statement]), loaded([]), loaded([paper]), loaded([screen]));
    expect(html).toContain("<h3");
    expect(html).toContain("Vote on consensus statements (1)");
    expect(html).toContain('href="/topics/t1/topic-consensus-statements"');
    expect(html).toContain("Dose matters");
    expect(html).toContain("Screen papers (1)");
    expect(html).toContain('href="/topics/t1/topic-papers/p1"');
    expect(html).toContain("Title and abstract:");
    expect(html).toContain("Name of p1");
  });
});
