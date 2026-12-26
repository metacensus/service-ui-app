import { ApiError, Provenance_Act, type ApprovedRun, type Provenance } from "@metacensus/library-api";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  approvedCount,
  approvedRunQuery,
  isNotServed,
  isSealBroken,
  isUnfinished,
  isUnknownPaper,
  SEAL_BROKEN_MESSAGE,
  saveApprovedRun,
  saveFailedMessage,
  UNKNOWN_PAPER_MESSAGE,
  UNSEALED_MESSAGE,
  cleanReason,
  hasApprovedVersion,
  isStale,
  removalDetail,
  removalsOf,
  staleMessage,
  withRemovals,
  withoutRemovals,
  type Removal,
} from "./approvedRun";

const NOW = new Date("2026-12-05T10:00:00Z");

const act = (userId: string, kind: Provenance_Act, time: string): Provenance => ({
  producer: { userId, runId: "", role: "", tool: "" },
  act: kind,
  method: "read",
  note: "",
  time,
});

const HELD: Removal[] = [
  { paperId: "p2", why: "A letter, not a study", acts: [act("u2", Provenance_Act.Confirmed, "2026-12-01T09:00:00Z")] },
  {
    paperId: "p7",
    why: "Wrong population",
    acts: [act("agent", Provenance_Act.Produced, "2026-12-02T09:00:00Z"), act("u3", Provenance_Act.Confirmed, "2026-12-02T09:30:00Z")],
  },
];

describe("withRemovals", () => {
  it("keeps every held removal as read, then adds each new paper with one Confirmed act by the member", () => {
    const before = JSON.stringify(HELD);
    const list = withRemovals(HELD, ["p4", "p9"], "Duplicate cohort", "u1", NOW);
    expect(list.slice(0, 2)).toEqual(HELD);
    expect(JSON.stringify(list.slice(0, 2))).toBe(before);
    expect(list.slice(2)).toEqual([
      { paperId: "p4", why: "Duplicate cohort", acts: [act("u1", Provenance_Act.Confirmed, NOW.toISOString())] },
      { paperId: "p9", why: "Duplicate cohort", acts: [act("u1", Provenance_Act.Confirmed, NOW.toISOString())] },
    ]);
  });

  it("leaves a paper already held with the member who removed it, and lists a paper once", () => {
    const list = withRemovals(HELD, ["p2", "p4", "p4"], "Duplicate cohort", "u1", NOW);
    expect(list.map((r) => r.paperId)).toEqual(["p2", "p7", "p4"]);
    expect(list[0]).toBe(HELD[0]);
  });

  it("starts from no removals at revision 0", () => {
    expect(withRemovals([], ["p1"], "Off topic", "u1", NOW)).toHaveLength(1);
  });
});

describe("withoutRemovals", () => {
  it("is the list without that paper, every other removal untouched", () => {
    const list = withoutRemovals(HELD, ["p2"]);
    expect(list).toEqual([HELD[1]]);
    expect(list[0]).toBe(HELD[1]);
  });

  it("takes several papers at once", () => {
    expect(withoutRemovals(HELD, ["p2", "p7"])).toEqual([]);
  });
});

describe("the approved version's counts", () => {
  const run: Pick<ApprovedRun, "revision" | "removed"> = { revision: 3, removed: HELD };

  it("counts the run's papers still in", () => {
    expect(approvedCount(removalsOf(run), ["p1", "p2", "p3", "p7"])).toBe(2);
  });

  it("has an approved version from revision 1", () => {
    expect(hasApprovedVersion({ revision: 0 })).toBe(false);
    expect(hasApprovedVersion({ revision: 1 })).toBe(true);
  });
});

describe("removalDetail", () => {
  it("names the member, when and why", () => {
    expect(removalDetail(HELD[0]!)).toEqual({ why: "A letter, not a study", by: "u2", at: "2026-12-01T09:00:00Z", suggested: false });
  });

  it("says an agent suggested it when a Produced act precedes the member's", () => {
    expect(removalDetail(HELD[1]!)).toMatchObject({ by: "u3", at: "2026-12-02T09:30:00Z", suggested: true });
  });

  it("holds when no act is recorded", () => {
    expect(removalDetail({ paperId: "p1", why: "x", acts: [] })).toEqual({ why: "x", by: undefined, at: undefined, suggested: false });
  });
});

describe("a stale save", () => {
  const stale = new ApiError("POST", "/approved-run", 409, JSON.stringify({ error: "moved", code: "stale_revision" }));

  it("is a 409 coded stale_revision", () => {
    expect(isStale(stale)).toBe(true);
    expect(isStale(new ApiError("POST", "/approved-run", 409, JSON.stringify({ error: "x", code: "conflict" })))).toBe(false);
    expect(isStale(new Error("boom"))).toBe(false);
  });

  it("says who changed it and keeps the member's work", () => {
    const latest: ApprovedRun = { topicId: "t", runId: "r", revision: 4, userId: "u2", removed: [] };
    const text = staleMessage(latest, (id) => (id === "u2" ? "Dana" : id));
    expect(text).toContain("Dana saved a newer approved version (revision 4)");
    expect(text).toContain("Your reason and selection are kept");
  });
});

describe("cleanReason", () => {
  it("turns control characters into one space and trims", () => {
    expect(cleanReason("  a\n\nb\tc ")).toBe("a b c");
    expect(cleanReason("  \n ")).toBe("");
  });
});

describe("saving", () => {
  const held: ApprovedRun = { topicId: "t", runId: "r", revision: 2, userId: "u2", removed: HELD };
  const failure = (status: number, code: string) => new ApiError("POST", "/approved-run", status, JSON.stringify({ error: "x", code }));

  it("keeps the version the query holds when the save and the re-read both fail", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(approvedRunQuery("t", "r").queryKey, held);
    const api = { updateApprovedRun: vi.fn().mockRejectedValue(failure(500, "internal")) };
    const reread = vi.spyOn((await import("@/lib/apiClient")).apiClient.unsigned, "getApprovedRun").mockRejectedValue(failure(500, "internal"));
    const outcome = await saveApprovedRun(queryClient, "t", "r", 2, [], api);
    expect(outcome).toMatchObject({ ok: false, kind: "failed" });
    expect(queryClient.getQueryData(approvedRunQuery("t", "r").queryKey)).toBe(held);
    reread.mockRestore();
  });

  it("names what to do next per action, and says an unfinished run cannot change", () => {
    const latest: ApprovedRun = { ...held, revision: 3 };
    const stale: Parameters<typeof saveFailedMessage>[0] = { ok: false, kind: "stale", latest };
    expect(saveFailedMessage(stale, (id) => id, "putBack")).toContain("put it back again");
    expect(saveFailedMessage(stale, (id) => id, "apply")).toContain("not applied");
    expect(saveFailedMessage(stale, (id) => id, "remove")).toContain("reason and selection are kept");
    const unfinished: Parameters<typeof saveFailedMessage>[0] = { ok: false, kind: "failed", error: failure(422, "incomplete") };
    expect(isUnfinished(unfinished.error)).toBe(true);
    expect(saveFailedMessage(unfinished, (id) => id)).toBe(UNSEALED_MESSAGE);
    const broken: Parameters<typeof saveFailedMessage>[0] = { ok: false, kind: "failed", error: failure(422, "seal_unverified") };
    expect(isSealBroken(broken.error)).toBe(true);
    expect(isSealBroken(unfinished.error)).toBe(false);
    expect(saveFailedMessage(broken, (id) => id)).toBe(SEAL_BROKEN_MESSAGE);
    const unknownPaper: Parameters<typeof saveFailedMessage>[0] = { ok: false, kind: "failed", error: failure(422, "invalid_content") };
    expect(isSealBroken(unknownPaper.error)).toBe(false);
    expect(isUnknownPaper(unknownPaper.error)).toBe(true);
    expect(saveFailedMessage(unknownPaper, (id) => id)).toBe(UNKNOWN_PAPER_MESSAGE);
    const lost: Parameters<typeof saveFailedMessage>[0] = { ok: false, kind: "failed", error: failure(500, "internal") };
    expect(saveFailedMessage(lost, (id) => id, "remove")).toContain("reason and selection are kept");
    expect(saveFailedMessage(lost, (id) => id, "putBack")).toMatch(/Try again\.$/);
    expect(saveFailedMessage(lost, (id) => id, "apply")).toMatch(/Try again\.$/);
  });

  describe("when a save fails", () => {
    const key = approvedRunQuery("t", "r").queryKey;
    const reread = async (answer: ApprovedRun | Error) => {
      const { apiClient } = await import("@/lib/apiClient");
      return vi.spyOn(apiClient.unsigned, "getApprovedRun").mockImplementation(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
    };
    const lost = () => ({ updateApprovedRun: vi.fn().mockRejectedValue(failure(502, "internal")) });
    const gone: Removal[] = [...HELD, { paperId: "p9", why: "Duplicate", acts: [] }];

    it("is saved where the latest version already lists the papers, whose answer was lost", async () => {
      const queryClient = new QueryClient();
      const latest: ApprovedRun = { ...held, revision: 3, removed: gone };
      const spy = await reread(latest);
      const outcome = await saveApprovedRun(queryClient, "t", "r", 2, gone, lost());
      expect(outcome).toEqual({ ok: true, run: latest });
      expect(queryClient.getQueryData(key)).toBe(latest);
      spy.mockRestore();
    });

    it("is saved where a paper is put back and the latest version no longer lists it", async () => {
      const queryClient = new QueryClient();
      const latest: ApprovedRun = { ...held, revision: 3, removed: withoutRemovals(HELD, ["p7"]) };
      const spy = await reread(latest);
      const outcome = await saveApprovedRun(queryClient, "t", "r", 2, withoutRemovals(HELD, ["p7"]), lost());
      expect(outcome).toMatchObject({ ok: true });
      spy.mockRestore();
    });

    it("is not saved where the latest version lists other papers", async () => {
      const queryClient = new QueryClient();
      const spy = await reread({ ...held, revision: 3 });
      expect(await saveApprovedRun(queryClient, "t", "r", 2, gone, lost())).toMatchObject({ ok: false, kind: "failed" });
      spy.mockRestore();
    });

    it.each([
      ["the revision has not moved", { ...held, revision: 2, removed: gone }, lost()],
      ["the save was refused", { ...held, revision: 3, removed: gone }, { updateApprovedRun: vi.fn().mockRejectedValue(failure(403, "not_member")) }],
      ["the latest version removes the papers for other reasons", { ...held, revision: 3, removed: gone.map((r) => ({ ...r, why: "Another reason" })) }, lost()],
    ])("is not saved where %s", async (_, latest: ApprovedRun, api) => {
      const queryClient = new QueryClient();
      const spy = await reread(latest);
      expect(await saveApprovedRun(queryClient, "t", "r", 2, gone, api)).toMatchObject({ ok: false, kind: "failed" });
      spy.mockRestore();
    });

    it("is stale, not saved, where the version moved, even if it lists the same papers", async () => {
      const queryClient = new QueryClient();
      const latest: ApprovedRun = { ...held, revision: 3, removed: gone };
      const spy = await reread(latest);
      const moved = { updateApprovedRun: vi.fn().mockRejectedValue(failure(409, "stale_revision")) };
      expect(await saveApprovedRun(queryClient, "t", "r", 2, gone, moved)).toEqual({ ok: false, kind: "stale", latest });
      spy.mockRestore();
    });
  });

  it("treats only a 501 as not served", () => {
    expect(isNotServed(failure(501, "unimplemented"))).toBe(true);
    expect(isNotServed(failure(503, "unavailable"))).toBe(false);
  });
});
