import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: api }));

import type { PropSigned, VoteSigned } from "@metacensus/library-api";
import { contributors, joinMembers, memberName, userQuery } from "./queries";

const ada = { id: "u1", name: "Ada", email: "ada@example.org", country: "GB" };

describe("joinMembers", () => {
  it("pairs each member with the user at its position", () => {
    const joined = joinMembers(
      [{ id: "u1" }, { id: "u2" }],
      [{ data: ada }, { data: { ...ada, id: "u2", name: "Bo" } }]
    );
    expect(joined.map(memberName)).toEqual(["u1 · \u2068Ada\u2069", "u2 · \u2068Bo\u2069"]);
  });

  it("keeps a member whose user has not loaded, named by its tag", () => {
    const joined = joinMembers([{ id: "u1" }, { id: "u2" }], [{ data: ada }, {}]);
    expect(joined.map(memberName)).toEqual(["u1 · \u2068Ada\u2069", "u2"]);
  });

  it("names a member whose user has no name by its tag", () => {
    const joined = joinMembers([{ id: "u1" }], [{ data: { ...ada, name: "" } }]);
    expect(joined.map(memberName)).toEqual(["u1"]);
  });

  it("names a member whose user is loading with a placeholder", () => {
    const joined = joinMembers([{ id: "u1" }], [{ isPending: true }]);
    expect(joined.map(memberName)).toEqual(["Loading…"]);
  });
});

describe("contributors", () => {
  const prop = (authorId: string): PropSigned => ({ id: `p-${authorId}`, authorId });
  const vote = (userId: string) => ({ content: { propId: "p1", userId } }) as VoteSigned;

  it("lists the members, then each other author of a prop or a vote once, marking who is a member", () => {
    const people = contributors(
      [{ id: "u1", joined: "2026-03-04T00:00:00Z" }],
      [prop("u1"), prop("u2")],
      [vote("u1"), vote("u2"), vote("u3"), vote("u3")]
    );
    expect(people).toEqual([
      { id: "u1", joined: "2026-03-04T00:00:00Z", member: true },
      { id: "u2", member: false },
      { id: "u3", member: false },
    ]);
  });

  it("leaves out a withdrawn prop or vote", () => {
    const withdrawn = { userId: "u9", recorded: "2026-03-05T00:00:00Z" };
    expect(contributors([], [{ ...prop("u2"), removal: withdrawn }], [{ ...vote("u3"), removal: withdrawn }])).toEqual([]);
  });

  it("keeps a member who has neither proposed nor voted", () => {
    expect(contributors([{ id: "u1" }], [], [])).toEqual([{ id: "u1", member: true }]);
  });
});

describe("userQuery", () => {
  beforeEach(() => {
    api.getUser.mockReset();
  });

  it("fails for one user and not the others", async () => {
    api.getUser.mockImplementation((req: { userId: string }) =>
      req.userId === "u2" ? Promise.reject(new Error("gone")) : Promise.resolve(ada)
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const results = await Promise.allSettled(
      ["u1", "u2", "u3"].map((id) => client.fetchQuery(userQuery(id)))
    );
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect(client.getQueryState(userQuery("u2").queryKey)?.status).toBe("error");
    expect(client.getQueryData(userQuery("u3").queryKey)).toEqual(ada);
  });
});
