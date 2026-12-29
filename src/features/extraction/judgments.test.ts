import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Provenance_Act, Value_Kind, type Judgment } from "@metacensus/library-api";
import { createJudgmentMutation, judgedState, judgmentRequest, latestJudgments } from "./judgments";
import { judgmentsQuery } from "./queries";

const client = vi.hoisted(() => ({ unsigned: { createJudgment: vi.fn() } }));
vi.mock("@/lib/apiClient", () => ({ apiClient: client }));

const judgment = (id: string, userId: string, itemKey: string, act: Provenance_Act): Judgment => ({
  id,
  recorded: "2026-12-14T17:02:11.204518Z",
  topicId: "topc:1",
  runId: "run:1",
  userId,
  itemKey,
  contentSha256: "sha256:00",
  acts: [{ producer: { userId, runId: "", role: "", tool: "" }, act, method: "read", note: "", time: "2026-12-14T17:02:11.204518Z" }],
  corrected: [],
});

const history = [
  judgment("j1", "user:a", "item:1", Provenance_Act.Confirmed),
  judgment("j2", "user:b", "item:1", Provenance_Act.Rejected),
  judgment("j3", "user:a", "item:1", Provenance_Act.Corrected),
  judgment("j4", "user:a", "item:2", Provenance_Act.Confirmed),
];

describe("latestJudgments", () => {
  it("keeps each member's latest judgment on each item, in recorded order", () => {
    expect(latestJudgments(history).map((j) => j.id)).toEqual(["j2", "j3", "j4"]);
  });
});

describe("judgedState", () => {
  it("is the member's own latest judgment with a member", () => {
    expect(judgedState(history, "item:1", "user:a")).toBe("corrected");
    expect(judgedState(history, "item:1", "user:b")).toBe("rejected");
  });

  it("is the latest by any member without one", () => {
    expect(judgedState(history, "item:1")).toBe("corrected");
    expect(judgedState(history, "item:2")).toBe("confirmed");
  });

  it("is open for an item the member has not judged", () => {
    expect(judgedState(history, "item:2", "user:b")).toBe("open");
    expect(judgedState([], "item:1")).toBe("open");
  });
});

describe("judgmentRequest", () => {
  const now = new Date("2026-12-15T09:30:00Z");

  it("records one read act by the member, the reason as its note", () => {
    expect(judgmentRequest("topc:1", "run:1", "user:a", { itemKey: "item:1", act: "rejected", note: "Not in the paper" }, now)).toEqual({
      topicId: "topc:1",
      runId: "run:1",
      itemKey: "item:1",
      acts: [
        {
          producer: { userId: "user:a", runId: "", role: "", tool: "" },
          act: Provenance_Act.Rejected,
          method: "read",
          note: "Not in the paper",
          time: "2026-12-15T09:30:00.000Z",
        },
      ],
      corrected: [],
    });
  });

  it("carries the corrected value only for a correction", () => {
    const corrected = { kind: Value_Kind.Text, text: "Cohort", number: "", flag: false, missing: "" };
    expect(judgmentRequest("topc:1", "run:1", "user:a", { itemKey: "item:1", act: "corrected", corrected }, now).corrected).toEqual([corrected]);
    expect(judgmentRequest("topc:1", "run:1", "user:a", { itemKey: "item:1", act: "confirmed" }, now).corrected).toEqual([]);
  });
});

describe("createJudgmentMutation", () => {
  beforeEach(() => client.unsigned.createJudgment.mockReset().mockResolvedValue(history[0]));

  const submit = (userId: string | undefined) => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const observer = new MutationObserver(queryClient, createJudgmentMutation(queryClient, "topc:1", "run:1", userId));
    return { invalidate, run: () => observer.mutate({ itemKey: "item:1", act: "confirmed" }).catch(() => {}) };
  };

  it("posts the decision produced by the signed-in member, then rereads the run's judgments", async () => {
    const { invalidate, run } = submit("user:a");
    await run();
    const [request] = client.unsigned.createJudgment.mock.calls[0];
    expect(request.acts[0].producer.userId).toBe("user:a");
    expect(request.acts[0].act).toBe(Provenance_Act.Confirmed);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: judgmentsQuery("topc:1", "run:1").queryKey });
  });

  it("posts nothing before the member is known", async () => {
    const { invalidate, run } = submit(undefined);
    await run();
    expect(client.unsigned.createJudgment).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
