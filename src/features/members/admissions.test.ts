import { Prop_Type, Vote_Position, type PropSigned } from "@metacensus/library-api";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ createProp: vi.fn(), setVote: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: api }));

import { admissionCandidates, noteOf, pendingAdmissions, selfAdmission, proposeAdmissionMutation, proposeAndVoteMutation } from "./admissions";

const prop = (id: string, type: Prop_Type, userId?: string): PropSigned => ({
  id,
  authorId: "u1",
  content: { topicId: "t1", type, description: "", target: userId ? { userId } : undefined },
});

describe("pendingAdmissions", () => {
  it("keeps the UserAdmit props whose user is not yet a member", () => {
    const props = [
      prop("p1", Prop_Type.UserAdmit, "u2"),
      prop("p2", Prop_Type.UserAdmit, "u1"),
      prop("p3", Prop_Type.Statement),
      prop("p4", Prop_Type.UserExpulse, "u1"),
    ];
    expect(pendingAdmissions(props, [{ id: "u1" }]).map((p) => p.id)).toEqual(["p1"]);
  });
});

describe("admissionCandidates", () => {
  it("offers the users who are neither members nor already proposed", () => {
    const users = ["u1", "u2", "u3"].map((id) => ({ id }));
    const pending = pendingAdmissions([prop("p1", Prop_Type.UserAdmit, "u2")], []);
    expect(admissionCandidates(users, [{ id: "u1" }], pending)).toEqual([{ id: "u3" }]);
  });
});

describe("proposeAdmissionMutation", () => {
  it("names the user as the prop's target and leaves its author to the server", async () => {
    api.createProp.mockResolvedValue({});
    const { mutationFn } = proposeAdmissionMutation(new QueryClient(), "t1");
    await mutationFn!({ userId: "u2", description: "Ada screens papers." }, undefined as never);
    expect(api.createProp).toHaveBeenCalledWith({
      topicId: "t1",
      content: { topicId: "t1", type: Prop_Type.UserAdmit, description: "Ada screens papers.", target: { userId: "u2" } },
    });
  });
});

describe("selfAdmission", () => {
  it("names the caller as the user to admit", () => {
    expect(selfAdmission({ id: "u3", name: "Cy" })).toEqual({ userId: "u3", description: "u3 · \u2068Cy\u2069 asks to join this topic." });
  });
});

describe("proposeAndVoteMutation", () => {
  const run = (proposedId?: string) => {
    const onProposed = vi.fn();
    const { mutationFn } = proposeAndVoteMutation(new QueryClient(), "t1", "u1");
    return { onProposed, done: mutationFn!({ admission: { userId: "u2", description: "Ada." }, proposedId, onProposed }, undefined as never) };
  };

  it("proposes, then votes For the proposal it made", async () => {
    api.createProp.mockResolvedValue({ id: "p9" });
    api.setVote.mockResolvedValue({});
    const { onProposed, done } = run();
    await done;
    expect(onProposed).toHaveBeenCalledWith("p9");
    expect(api.setVote).toHaveBeenCalledWith({
      topicId: "t1",
      propId: "p9",
      content: { topicId: "t1", propId: "p9", userId: "u1", position: Vote_Position.For, explanation: "", citations: [] },
    });
  });

  it("retries only the vote once the proposal exists", async () => {
    api.createProp.mockClear();
    api.setVote.mockClear();
    api.setVote.mockResolvedValue({});
    await run("p9").done;
    expect(api.createProp).not.toHaveBeenCalled();
    expect(api.setVote).toHaveBeenCalledOnce();
  });

  it("keeps the proposal's id when the vote fails", async () => {
    api.createProp.mockResolvedValue({ id: "p10" });
    api.setVote.mockRejectedValue(new Error("down"));
    const { onProposed, done } = run();
    await expect(done).rejects.toThrow("down");
    expect(onProposed).toHaveBeenCalledWith("p10");
  });
});

describe("selfAdmission with a note", () => {
  const self = { id: "u3", name: "Cy" };
  it("sends the trimmed note as the description", () => {
    expect(selfAdmission(self, "  I screen sleep papers.\n")).toEqual({ userId: "u3", description: "I screen sleep papers." });
  });
  it("falls back to the default line for an empty or blank note", () => {
    expect(selfAdmission(self, "   ").description).toBe(selfAdmission(self).description);
  });
});

describe("noteOf", () => {
  const admission = (authorId: string, description: string) =>
    ({ id: "p1", authorId, content: { topicId: "t1", type: Prop_Type.UserAdmit, description, target: { userId: "u3" } } }) as never;
  it("returns what the candidate wrote, and nothing for the default line or another proposer", () => {
    expect(noteOf(admission("u3", "I screen sleep papers."), "Cy")).toBe("I screen sleep papers.");
    expect(noteOf(admission("u3", selfAdmission({ id: "u3", name: "Cy" }).description), "Cy")).toBeUndefined();
    expect(noteOf(admission("u1", "Cy screens papers."), "Cy")).toBeUndefined();
  });
});
