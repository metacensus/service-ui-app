import { memberListQuery } from "@/features/members/queries";
import { topicVotesQuery } from "@/hooks/useProps";
import { Prop_Type, Vote_Position } from "@metacensus/library-api";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { nextWaiting } from "./queue";
import { papersQuery } from "./papers";
import { screeningQuery } from "./screening";

const row = (id: string, recorded: string) => ({ id, recorded, topicId: "t1", publicationId: id, authorId: "u1", publication: { id } });
const proposal = (id: string, paperId: string) => ({
  id,
  authorId: "u2",
  recorded: "2026-03-01T00:00:00Z",
  content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "", subject: { paperId } },
});

const cache = (voted: string[], members = [{ id: "u1" }]) => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(papersQuery("t1").queryKey, [row("p1", "2026-03-01T00:00:00Z"), row("p2", "2026-03-02T00:00:00Z")] as never);
  queryClient.setQueryData(screeningQuery("t1").queryKey, [proposal("s1", "p1"), proposal("s2", "p2")]);
  queryClient.setQueryData(memberListQuery("t1").queryKey, members);
  queryClient.setQueryData(
    topicVotesQuery("t1").queryKey,
    voted.map((propId) => ({ content: { topicId: "t1", propId, userId: "u1", position: Vote_Position.For, explanation: "", citations: [] } }))
  );
  return queryClient;
};

describe("nextWaiting", () => {
  it("is the first waiting paper but the one just screened, read from the cache", () => {
    expect(nextWaiting(cache([]), "t1", "u1", "p2")?.id).toBe("p1");
    expect(nextWaiting(cache(["s2"]), "t1", "u1", "p2")?.id).toBe("p1");
  });

  it("is none when nothing else waits, or for a non-member", () => {
    expect(nextWaiting(cache(["s1", "s2"]), "t1", "u1", "p2")).toBeUndefined();
    expect(nextWaiting(cache(["s1"]), "t1", "u1", "p2")).toBeUndefined();
    expect(nextWaiting(cache([], [{ id: "u2" }]), "t1", "u1", "p2")).toBeUndefined();
  });
});
