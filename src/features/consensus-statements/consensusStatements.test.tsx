import { Prop_Type, Vote_Position, type Vote, type VoteSigned } from "@metacensus/library-api";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { canSignQuery } from "@/hooks/useCanSign";
import queryClient from "@/lib/queryClient";
import type { Prop } from "../../../types/Prop";
import { VoteDialog } from ".";
import { ProposeStatementDialog } from "./ProposeStatementDialog";
import { POSITIONS, type Position, positionOf, sectionsOf, statementsOf, votesOfProp } from "./positions";
import { clearVoteDraft, keepVoteDraft, readVoteDraft } from "./voteDraft";
import { StatementCardView } from "./StatementCard";
import { StatementHeatmap } from "./StatementHeatmap";
import { VoteList } from "./VotesDrawer";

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

describe("statements", () => {
  it("lists only statements, newest first", () => {
    const rows = [
      prop("q", Prop_Type.TopicQuestion, "2026-01-04"),
      prop("s1", Prop_Type.Statement, "2026-01-01"),
      prop("s3", Prop_Type.Statement, "2026-01-03"),
      prop("s2", Prop_Type.Statement, "2026-01-02"),
    ];
    expect(statementsOf(rows).map((p) => p.id)).toEqual(["s3", "s2", "s1"]);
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

  it("shows the statement, its tally and the caller's own position", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={statement}
        votes={votes}
        status="success"
        onRetry={noop}
        mine={votes[1]}
        onVote={noop}
        onViewVotes={noop}
      />
    );
    expect(html).toContain("<h2 class=\"mc-card-title\">Statement s1</h2>");
    expect(html).toContain("1 of 2 votes");
    expect(html).toContain('<span class="mc-chip mc-chip-red">Your vote: Against</span>');
    expect(html).toContain("Change your vote");
  });

  it("takes only its own prop's votes from the topic's one read", () => {
    const other = vote("user:3", Vote_Position.For, { propId: "s2" });
    const removed: VoteSigned = { recorded: "2026-01-02T00:00:00.000Z", removal: { userId: "user:3", recorded: "2026-01-02T00:00:00.000Z" } };
    expect(votesOfProp([...votes, other, removed], "s1")).toEqual(votes);
  });

  it("styles Vote as the primary action and Change your vote as secondary", () => {
    const render = (mine: VoteSigned | undefined) =>
      renderToStaticMarkup(
        <StatementCardView statement={statement} votes={votes} status="success" onRetry={noop} mine={mine} onVote={noop} onViewVotes={noop} />
      );
    expect(render(undefined)).toMatch(/mc-button-primary[^>]*>Vote</);
    expect(render(votes[0])).toMatch(/mc-button-secondary[^>]*>Change your vote</);
  });

  it("offers a non-member no Vote, and a voted card is compact", () => {
    const html = renderToStaticMarkup(
      <StatementCardView statement={statement} author="Ada" votes={votes} status="success" onRetry={noop} mine={votes[0]} canVote={false} compact onVote={noop} onViewVotes={noop} />
    );
    expect(html).not.toContain(">Vote<");
    expect(html).not.toContain("Change your vote");
    expect(html).not.toContain("by Ada");
    expect(html).toContain("1 of 2 votes");
  });

  it("offers a first vote, and no votes to view, before anyone votes", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={statement}
        votes={[]}
        status="success"
        onRetry={noop}
        mine={undefined}
        onVote={noop}
        onViewVotes={noop}
      />
    );
    expect(html).toContain(">Vote</button>");
    expect(html).not.toContain("View votes");
    expect(html).toContain("No votes yet");
    expect(html).not.toContain("Your vote");
  });

  it("names its author and no verdict", () => {
    const html = renderToStaticMarkup(
      <StatementCardView
        statement={{ ...statement, conclusion: "passed", concluded: "2026-02-01" }}
        author="Ada"
        votes={votes}
        status="success"
        onRetry={noop}
        mine={undefined}
        onVote={noop}
        onViewVotes={noop}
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
          status={status}
          error="boom"
          onRetry={noop}
          mine={undefined}
          onVote={noop}
          onViewVotes={noop}
        />
      );
    expect(render("pending")).toContain("Loading votes");
    expect(render("error")).toContain("Could not load the votes: boom");
  });
});

describe("vote list", () => {
  it("names each voter with a chip of their position and the words they cite", () => {
    const html = renderToStaticMarkup(
      <VoteList
        statement="Aspirin lowers risk."
        votes={[
          vote("user:1", Vote_Position.For, { explanation: "Strong trials." }),
          vote("user:2", Vote_Position.Against, { citations: [{ start: 8, end: 14 }] }),
        ]}
        users={[
          { id: "user:1", name: "Sophia Taylor" },
          { id: "user:2", name: "Ada Lovelace" },
        ]}
      />
    );
    expect(html).toContain("Sophia Taylor</span><span class=\"mc-chip mc-chip-blue\">For</span>");
    expect(html).toContain("Strong trials.");
    expect(html).toContain("Ada Lovelace</span><span class=\"mc-chip mc-chip-red\">Against</span>");
    expect(html).toContain(">lowers</q>");
  });
});

describe("statement heat map", () => {
  it("shades the words that For and Abstain votes cite", () => {
    const shaded = (votes: VoteSigned[]) =>
      [...renderToStaticMarkup(<StatementHeatmap statement="Aspirin lowers risk." votes={votes} />)
        .matchAll(/<span style="background-color:color-mix\(in srgb, var\(--mc-fill-emphasis\) \d+%, transparent\)">([^<]*)<\/span>/g)]
        .map(([, run]) => run)
        .join("|");
    expect(
      shaded([
        vote("user:1", Vote_Position.For, { citations: [{ start: 0, end: 7 }] }),
        vote("user:2", Vote_Position.Abstain, { citations: [{ start: 15, end: 19 }] }),
      ])
    ).toBe("Aspirin|risk");
  });
});

describe("vote dialog", () => {
  it.each([Vote_Position.For, Vote_Position.Against, Vote_Position.Abstain])(
    "reopens a saved %s vote's citation",
    (position) => {
      const html = renderToStaticMarkup(
        <QueryClientProvider client={queryClient}>
          <VoteDialog
            open
            onClose={noop}
            topicId="topic:1"
            statement={prop("s1", Prop_Type.Statement, "2026-01-01")}
            userId="user:1"
            mine={vote("user:1", position, { citations: [{ start: 0, end: 9 }] })}
          />
        </QueryClientProvider>
      );
      expect(html).toMatch(/<mark[^>]*>Statement<\/mark> s1/);
      expect(html).toContain("Citing “Statement”");
    }
  );
});

describe("vote dialog subject", () => {
  const render = (statement: Prop) =>
    renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <VoteDialog
          open
          onClose={noop}
          topicId="topic:1"
          statement={statement}
          userId="user:1"
          mine={undefined}
        />
      </QueryClientProvider>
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
    return renderToStaticMarkup(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
  };

  it.each(dialogs)("%s names no device's own prompt", (_, dialog) => {
    expect(renderOn(true, dialog)).not.toMatch(/Face ID|Touch ID/);
  });
});
