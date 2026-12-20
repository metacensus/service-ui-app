import { Prop_Type, type PropSigned } from "@metacensus/library-api";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ createProp: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: api }));

import { admissionCandidates, pendingAdmissions, selfAdmission, proposeAdmissionMutation } from "./admissions";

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
