import { Prop_Type, Vote_Position, type Vote, type VoteSigned } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { memberListQuery } from "@/features/members/queries";
import { canSignQuery } from "@/hooks/useCanSign";
import queryClient from "@/lib/queryClient";
import type { Prop } from "../../../types/Prop";
import { VoteDialog } from ".";
import { ProposeStatementDialog } from "./ProposeStatementDialog";
import { kindOf, nextWaiting, POSITIONS, type Position, positionOf, sectionsOf, statementsOf, votesOfProp } from "./positions";
import { clearVoteDraft, keepVoteDraft, readVoteDraft } from "./voteDraft";
import { StatementCard, StatementCardView } from "./StatementCard";
import { VoteForm } from "./VoteForm";
import { VoteReasons } from "./VoteReasons";

const prop = (id: string, type: Prop_Type, recorded: string): Prop => ({
  id,
  authorId: "user:1",
  recorded,
  content: { topicId: "topic:1", type, description: `Statement ${id}` },
});

const vote = (userId: string, position: Vote_Position, extra: Partial<Vote> = {}): VoteSigned => ({
  content: { topicId: "topic:1", propId: "s1", userId, position, explanation: "", citations: [], ...extra },
});

const noop = () => {};
const withApp = (node: ReactNode) => (
  <QueryClientProvider client={queryClient}>
    <ToastProvider>{node}</ToastProvider>
  </QueryClientProvider>
);

describe("statements", () => {
  it("lists statements and guideline statements, newest first", () => {
    const rows = [
      prop("q", Prop_Type.TopicQuestion, "2026-01-04"),
      prop("g", Prop_Type.GuidelineStatement, "2026-01-05"),
      prop("s1", Prop_Type.Statement, "2026-01-01"),
      prop("s3", Prop_Type.Statement, "2026-01-03"),
      prop("s2", Prop_Type.Statement, "2026-01-02"),
    ];
    expect(statementsOf(rows).map((p) => p.id)).toEqual(["g", "s3", "s2", "s1"]);
  });

  it("names each kind", () => {
    expect(kindOf(prop("s", Prop_Type.Statement, "2026-01-01"))).toBe("Statement");
    expect(kindOf(prop("g", Prop_Type.GuidelineStatement, "2026-01-01"))).toBe("Guideline statement");
  });
});

describe("sections", () => {
  const rows = [
    prop("s1", Prop_Type.Statement, "2026-01-01"),
    prop("s2", Prop_Type.Statement, "2026-01-02"),
    prop("s3", Prop_Type.Statement, "2026-01-03"),
  ];
  const mine = (propId: string) => vote("user:1", Vote_Position.For, { propId });

  it("puts what waits on the reader first, and what they voted second, each newest first", () => {
    const sorted = statementsOf(rows);
    const { waiting, voted } = sectionsOf(sorted, [mine("s2"), vote("user:2", Vote_Position.For, { propId: "s3" })], "user:1")!;
    expect(waiting.map((p) => p.id)).toEqual(["s3", "s1"]);
    expect(voted.map((p) => p.id)).toEqual(["s2"]);
  });

  it("knows nothing waits or is voted until the votes are read", () => {
    expect(sectionsOf(rows, undefined, "user:1")).toBeUndefined();
  });
});

describe("a vote's kept draft", () => {
  const memory = () => {
    const held = new Map<string, string>();
    return {
      getItem: (key: string) => held.get(key) ?? null,
      setItem: (key: string, value: string) => void held.set(key, value),
      removeItem: (key: string) => void held.delete(key),
    };
  };
  const opened = { position: null as Position | null, explanation: "", citation: undefined };
  const typed = { position: Vote_Position.Against as Position, explanation: "Small trial.", citation: { start: 0, end: 4 } };

  it("is kept per statement until it is cleared", () => {
    vi.stubGlobal("window", { sessionStorage: memory() });
    keepVoteDraft("s1", typed, opened);
    expect(readVoteDraft("s1")).toEqual(typed);
    expect(readVoteDraft("s2")).toBeUndefined();
    clearVoteDraft("s1");
    expect(readVoteDraft("s1")).toBeUndefined();
    vi.unstubAllGlobals();
  });

  it("is dropped once it is what the form opened with", () => {
    vi.stubGlobal("window", { sessionStorage: memory() });
    keepVoteDraft("s1", typed, opened);
    keepVoteDraft("s1", opened, opened);
    expect(readVoteDraft("s1")).toBeUndefined();
    vi.unstubAllGlobals();
  });
});

describe("positions", () => {
  it("offers For, Against and Abstain, never Unspecified", () => {
    expect(POSITIONS.map((p) => p.value)).toEqual([
      Vote_Position.For,
      Vote_Position.Against,
      Vote_Position.Abstain,
    ]);
    expect(positionOf(Vote_Position.Unspecified)).toBeUndefined();
  });
});

describe("statement card", () => {
  const statement = prop("s1", Prop_Type.Statement, "2026-01-01T00:00:00.000Z");
  const votes = [vote("user:1", Vote_Position.For), vote("user:2", Vote_Position.Against)];
  const members = ["user:1", "user:2", "user:3", "user:4", "user:5"].map((id) => ({ id }));

  it("shows the statement, its tally and the caller's own position", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={statement}
        votes={votes}
        members={members}
        status="success"
        onRetry={noop}
        mine={votes[1]}
        onVote={noop}
      />
    );
    expect(html).toMatch(/<h2 class="mc-card-title[^"]*">Statement s1<\/h2>/);
    expect(html).toContain("1 of 5 members");
    expect(html).toContain('<span class="mc-chip mc-chip-red">Your vote: Against</span>');
    expect(html).toContain("Change your vote");
  });

  it("marks its kind beside the caller's position and draws a kind's detail above the tally", () => {
    const html = (node: Prop, extra = {}) =>
      renderToStaticMarkup(
        <StatementCardView statement={node} votes={votes} members={members} status="success" onRetry={noop} mine={votes[1]} onVote={noop} {...extra} />
      );
    expect(html(statement)).toContain(">Statement</span>");
    const guideline = prop("g1", Prop_Type.GuidelineStatement, "2026-01-01T00:00:00.000Z");
    const onGuideline = votes.map((v) => ({ ...v, content: v.content && { ...v.content, propId: "g1" } }));
    const marked = html(guideline, { detail: <p>Rests on facts</p>, votes: onGuideline, mine: onGuideline[1] });
    expect(marked).toContain(">Guideline statement</span>");
    expect(marked).toContain("Your vote: Against");
    expect(marked.indexOf("Rests on facts")).toBeLessThan(marked.indexOf("mc-meter"));
  });

  it("takes only its own prop's votes from the topic's one read", () => {
    const other = vote("user:3", Vote_Position.For, { propId: "s2" });
    const removed: VoteSigned = { recorded: "2026-01-02T00:00:00.000Z", removal: { userId: "user:3", recorded: "2026-01-02T00:00:00.000Z" } };
    expect(votesOfProp([...votes, other, removed], "s1")).toEqual(votes);
  });

  it("styles Vote as the primary action and Change your vote as secondary", () => {
    const render = (mine: VoteSigned | undefined) =>
      renderToStaticMarkup(
        <StatementCardView statement={statement} votes={votes} members={members} status="success" onRetry={noop} mine={mine} onVote={noop} />
      );
    expect(render(undefined)).toMatch(/mc-button-primary[^>]*>Vote</);
    expect(render(votes[0])).toMatch(/mc-button-secondary[^>]*>Change your vote</);
  });

  it("offers a non-member no Vote, and a voted card is compact", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <StatementCardView statement={statement} author="Ada" votes={votes} members={members} status="success" onRetry={noop} mine={votes[0]} canVote={false} compact onVote={noop} />
      </QueryClientProvider>
    );
    expect(html).not.toContain(">Vote<");
    expect(html).not.toContain("Change your vote");
    expect(html).not.toContain("by Ada");
    expect(html).toContain("1 of 5 members");
    expect(html).toContain("A member");
  });

  it("opens its vote form beside the members' reasons, in place of the Vote button", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <StatementCardView
          statement={statement}
          votes={votes} members={members}
          status="success"
          onRetry={noop}
          mine={undefined}
          onVote={noop}
          form={<form aria-label="Vote on the statement" />}
        />
      </QueryClientProvider>
    );
    expect(html).toMatch(/<h2 class="mc-card-title[^"]*">Vote on the statement<\/h2>/);
    expect(html).toContain('aria-label="Members&#x27; reasons"');
    expect(html).toContain('<form aria-label="Vote on the statement">');
    expect(html).not.toContain(">Vote</button>");
  });

  it("offers a first vote before anyone votes", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={statement}
        votes={[]}
        members={members}
        status="success"
        onRetry={noop}
        mine={undefined}
        onVote={noop}
      />
    );
    expect(html).toContain(">Vote</button>");
    expect(html).not.toContain("Your vote");
  });

  it("names its author and no verdict", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={{ ...statement, conclusion: "passed", concluded: "2026-02-01" }}
        author="Ada"
        votes={votes}
        members={members}
        status="success"
        onRetry={noop}
        mine={undefined}
        onVote={noop}
      />
    );
    expect(html).toContain("by Ada");
    expect(html).not.toContain("passed");
  });

  it("says votes are loading, or could not load", () => {
    const render = (status: "pending" | "error") =>
      renderToStaticMarkup(
        <StatementCardView
          statement={statement}
          votes={undefined}
          members={undefined}
          status={status}
          error="boom"
          onRetry={noop}
          mine={undefined}
          onVote={noop}
        />
      );
    expect(render("pending")).toContain("Loading the tally");
    expect(render("error")).toContain("Could not load the votes: boom");
  });

  it("names the members when they are what failed", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={statement}
        votes={votes}
        members={undefined}
        status="error"
        failed="members"
        error="boom"
        onRetry={noop}
        mine={undefined}
        onVote={noop}
      />
    );
    expect(html).toContain("Could not load the members the votes are counted out of: boom");
    expect(html).not.toContain("Could not load the votes");
  });
});

describe("vote reasons", () => {
  const render = (votes: VoteSigned[]) =>
    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <VoteReasons statement="Aspirin lowers risk." votes={votes} />
      </QueryClientProvider>
    );

  it("names each voter with a chip of their position and the words they cite", () => {
    const html = render([
      vote("user:1", Vote_Position.For, { explanation: "Strong trials." }),
      vote("user:2", Vote_Position.Against, { citations: [{ start: 8, end: 14 }] }),
    ]);
    expect(html).toContain('<span class="mc-chip mc-chip-blue">For</span>');
    expect(html).toContain("Strong trials.");
    expect(html).toContain('<span class="mc-chip mc-chip-red">Against</span>');
    expect(html).toContain(">lowers</q>");
  });

  it("says when no one has voted", () => {
    expect(render([])).toContain("No one has voted yet.");
  });
});

describe("the next card to take focus", () => {
  it("is the next one that waits, else the first other, else the cast one", () => {
    expect(nextWaiting(["s3", "s2", "s1"], "s3")).toBe("s2");
    expect(nextWaiting(["s3", "s2", "s1"], "s1")).toBe("s3");
    expect(nextWaiting(["s1"], "s1")).toBe("s1");
    expect(nextWaiting(["s3", "s2"], "s1")).toBe("s3");
  });
});

describe("vote form", () => {
  it.each([Vote_Position.For, Vote_Position.Against, Vote_Position.Abstain])(
    "reopens a saved %s vote's citation",
    (position) => {
      const html = renderToStaticMarkup(
        withApp(
          <VoteForm
            topicId="topic:1"
            statement={prop("s1", Prop_Type.Statement, "2026-01-01")}
            userId="user:1"
            mine={vote("user:1", position, { citations: [{ start: 0, end: 9 }] })}
          />
        )
      );
      expect(html).toMatch(/<mark[^>]*>Statement<\/mark> s1/);
      expect(html).toContain("Citing “Statement”");
    }
  );
});

describe("vote dialog subject", () => {
  const render = (statement: Prop) =>
    renderToStaticMarkup(
      withApp(
        <VoteDialog
          open
          onClose={noop}
          topicId="topic:1"
          statement={statement}
          userId="user:1"
          mine={undefined}
        />
      )
    );

  it("words a statement as a statement", () => {
    const html = render(prop("s1", Prop_Type.Statement, "2026-01-01"));
    expect(html).toContain("Vote on the statement");
    expect(html).toContain("in the statement above");
    expect(html).toContain("The evidence supports the statement.");
  });

  it.each([
    [Prop_Type.PaperScreen, "Vote on the screening", "in the screening above", "The paper does not pass the screening."],
    [
      Prop_Type.PaperEligible,
      "Vote on the eligibility assessment",
      "in the eligibility assessment above",
      "The paper does not pass the eligibility assessment.",
    ],
  ])("words a %s prop as itself, with no statement", (type, title, help, against) => {
    const html = render(prop("p1", type, "2026-01-01"));
    expect(html).toContain(title);
    expect(html).toContain(help);
    expect(html).toContain(against);
    expect(html).not.toMatch(/the statement/i);
  });
});

describe("signed dialogs", () => {
  const dialogs = [
    ["propose a statement", <ProposeStatementDialog open onClose={noop} topicId="topic:1" topicName="T" />],
    [
      "vote",
      <VoteDialog
        open
        onClose={noop}
        topicId="topic:1"
        statement={prop("s1", Prop_Type.Statement, "2026-01-01")}
        userId="user:1"
        mine={undefined}
      />,
    ],
  ] as const;
  const renderOn = (canSign: boolean, node: ReactNode) => {
    queryClient.clear();
    queryClient.setQueryData(canSignQuery.queryKey, canSign);
    return renderToStaticMarkup(withApp(node));
  };

  it.each(dialogs)("%s names no device's own prompt", (_, dialog) => {
    expect(renderOn(true, dialog)).not.toMatch(/Face ID|Touch ID/);
  });
});

describe("StatementCard", () => {
  const members = ["user:1", "user:2"].map((id) => ({ id }));
  const read = (state: "pending" | "error" | "stale", type = Prop_Type.Statement) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
    const query = client.getQueryCache().build(client, { queryKey: [...memberListQuery("topic:1").queryKey] });
    if (state === "error") query.setState({ status: "error", error: new Error("boom") });
    if (state === "stale") query.setState({ status: "error", error: new Error("boom"), data: members });
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <StatementCard
          topicId="topic:1"
          statement={prop("s1", type, "2026-01-01T00:00:00.000Z")}
          votes={{ data: [vote("user:1", Vote_Position.For)], status: "success", error: null, refetch: (async () => {}) as never }}
          userId="user:1"
          canVote
          open={false}
          onOpen={() => {}}
          onClose={() => {}}
          onCast={() => {}}
        />
      </QueryClientProvider>,
    );
  };

  it("waits on the members as well as the votes", () => {
    expect(read("pending")).toContain("Loading the tally");
  });

  it("says the members could not load when they are what failed", () => {
    const html = read("error");
    expect(html).toContain("Could not load the members the votes are counted out of: boom");
    expect(html).not.toContain("Could not load the votes");
  });

  it.each([Prop_Type.Statement, Prop_Type.GuidelineStatement])("keeps the meter when a members refetch fails over data it already has, on kind %s", (type) => {
    const html = read("stale", type);
    expect(html).toContain("1 of 2 members");
    expect(html).not.toContain("Could not load");
  });
});
