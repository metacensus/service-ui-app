import { formatDate } from "@/lib/date";
import { Prop_Type, Vote_Position } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  contributors: {} as Record<string, unknown>,
  admissions: {} as Record<string, unknown>,
}));
vi.mock("./hooks", () => ({
  useContributors: () => state.contributors,
  useAdmissions: () => state.admissions,
  useUsers: () => ({
    data: [
      { id: "u1", name: "Ada", email: "ada@example.org", country: "GB" },
      { id: "u3", name: "Cy", email: "cy@example.org", country: "FR" },
      { id: "u5", name: "Cy", email: "cy5@example.org", country: "FR" },
    ],
  }),
}));
vi.mock("@/hooks/useProps", () => ({
  useTopicVotes: () => ({
    data: [{ content: { topicId: "t1", propId: "p1", userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } }],
  }),
}));

import { MembersPage } from "./MembersPage";

const render = () => renderToStaticMarkup(<MembersPage topicId="t1" />);
const tagged = (id: string, name: string) => `${id} · \u2068${name}\u2069`;
const admission = {
  id: "p1",
  authorId: "u1",
  recorded: "2026-03-05T00:00:00Z",
  content: { topicId: "t1", type: Prop_Type.UserAdmit, description: "Cy screens papers.", target: { userId: "u3" } },
};

describe("MembersPage", () => {
  beforeEach(() => {
    state.contributors = {
      isPending: false,
      isError: false,
      refetch: vi.fn(),
      contributors: [
        { id: "u1", member: true, joined: "2026-03-04T00:00:00Z", user: { id: "u1", name: "Ada", email: "ada@example.org", country: "GB" } },
        { id: "u2", member: true },
        { id: "u4", member: false, user: { id: "u4", name: "Dee", email: "dee@example.org", country: "DE" } },
        { id: "u6", member: false, user: { id: "u6", name: "Ada", email: "ada6@example.org", country: "GB" } },
      ],
    };
    state.admissions = {
      pending: [admission],
      members: [{ id: "u1" }, { id: "u2" }],
      isPending: false,
      isError: false,
      refetch: vi.fn(),
      self: "u1",
      standing: "member",
    };
  });

  it("lists each contributor's tagged name, whether a member, and when a member joined, naming one whose user failed by its tag, and never an email", () => {
    const markup = render();
    for (const text of [tagged("u1", "Ada"), formatDate("2026-03-04T00:00:00Z"), ">u2<", tagged("u4", "Dee")]) expect(markup).toContain(text);
    const row = (name: string) => markup.split("<tr").find((tr) => tr.includes(`>${name}<`)) ?? "";
    expect(row(tagged("u1", "Ada"))).toMatch(/>Member</);
    expect(row(tagged("u4", "Dee"))).toContain(">Not a member<");
    expect(markup).not.toMatch(/@example\.org|Email/);
  });

  it("tells apart two contributors who share a name", () => {
    const markup = render();
    expect(markup).toContain(tagged("u1", "Ada"));
    expect(markup).toContain(tagged("u6", "Ada"));
  });

  it("labels the contributors' filter with a visible line", () => {
    expect(render()).toContain("Search contributors.");
  });

  it("lists a pending admission by the user it names and its author, with its votes", () => {
    const markup = render();
    for (const text of ["Cy", "Cy screens papers.", formatDate("2026-03-05T00:00:00Z"), "1 for, 0 against", "Admit"])
      expect(markup).toContain(text);
  });

  it("names the candidate by a tag another account with the same name cannot copy", () => {
    const row = render().split("<tr").find((tr) => tr.includes("Cy screens papers.")) ?? "";
    expect(row).toContain(tagged("u3", "Cy"));
    expect(row).not.toContain("u5");
  });

  it("lets a member propose an admission", () => {
    expect(render()).toContain("Propose an admission");
  });

  it("offers a non-member neither a proposal nor a vote", () => {
    state.admissions = { ...state.admissions, standing: "outside" };
    const markup = render();
    expect(markup).not.toContain("Propose an admission");
    expect(markup).not.toContain("Your vote");
  });

  it("offers a retry when the contributors did not load", () => {
    state.contributors = { isPending: false, isError: true, contributors: undefined, refetch: vi.fn() };
    expect(render()).toContain("Try again");
  });
});
