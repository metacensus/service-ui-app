import type { ProtocolRegistrationSigned } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import { ProtocolElement_Type, relabel, updateElement, type Protocol } from "./protocol";
import { newestFirst, registerBlock, sameSections, shortFingerprint, standing, statusOf } from "./registration";

const sha = (c: string) => `sha256:${c.repeat(64)}`;
const registration = (id: string, protocolSha256: string, recorded: string, removed = false): ProtocolRegistrationSigned =>
  removed
    ? ({ id, recorded, authorId: "u1", removal: { userId: "u1" } } as unknown as ProtocolRegistrationSigned)
    : { id, recorded, authorId: "u1", content: { topicId: "t1", protocolId: "p", protocolSha256 } };

const first = registration("r1", sha("a"), "2026-01-01T00:00:00Z");
const second = registration("r2", sha("b"), "2026-01-02T00:00:00Z");
const removed = registration("r3", "", "2026-01-03T00:00:00Z", true);

describe("the standing registration", () => {
  it("is the last one still holding its content", () => {
    expect(standing([first, second])).toBe(second);
    expect(standing([first, second, removed])).toBe(second);
  });

  it("is none when no registration holds its content", () => {
    expect(standing([])).toBeUndefined();
    expect(standing([removed])).toBeUndefined();
  });
});

describe("newestFirst", () => {
  it("reverses the list without changing it", () => {
    const list = [first, second];
    expect(newestFirst(list)).toEqual([second, first]);
    expect(list).toEqual([first, second]);
  });
});

describe("statusOf", () => {
  it("matches when the draft's fingerprint is the standing one's", () => {
    expect(statusOf(sha("b"), second)).toEqual({ kind: "matches", at: second.recorded });
  });

  it("is edited since the standing registration when the fingerprints differ", () => {
    expect(statusOf(sha("c"), second)).toEqual({ kind: "edited", at: second.recorded });
  });

  it("is unregistered when none stands", () => {
    expect(statusOf(sha("c"), undefined)).toEqual({ kind: "unregistered" });
  });
});

describe("registerBlock", () => {
  const clear = { list: "read" as const, dirty: false, shown: sha("c"), standingSha: sha("b") };

  it.each([
    [{ ...clear, list: "pending" as const, dirty: true }, "Reading the registrations…"],
    [{ ...clear, list: "unserved" as const, dirty: true }, "Registering protocols is not available yet."],
    [{ ...clear, list: "error" as const, dirty: true }, "The registrations did not load."],
    [{ ...clear, dirty: true, shown: undefined }, "Save the draft first: a registration signs the draft as saved."],
    [{ ...clear, shown: undefined }, "Reading the draft…"],
    [{ ...clear, shown: sha("b") }, "This version is already registered."],
  ])("says why the press is off, first reason first", (state, reason) => {
    expect(registerBlock(state)).toBe(reason);
  });

  it("is clear for a saved draft that differs from the standing one, or with none standing", () => {
    expect(registerBlock(clear)).toBeUndefined();
    expect(registerBlock({ ...clear, standingSha: undefined })).toBeUndefined();
  });
});

describe("shortFingerprint", () => {
  it("keeps the algorithm and 12 hex characters", () => {
    expect(shortFingerprint(sha("a"))).toBe("sha256:aaaaaaaaaaaa…");
  });
});

describe("sameSections", () => {
  const protocol: Protocol = {
    id: "p",
    topicId: "t1",
    sections: [
      {
        sectionId: "s",
        title: "Participants",
        elements: [{ elementId: "e", type: ProtocolElement_Type.Number, name: "n", label: "Enrolled", placeholder: "", required: false, options: [] }],
      },
    ],
  };

  it("holds for a copy and fails after an edit", () => {
    expect(sameSections(protocol, structuredClone(protocol))).toBe(true);
    expect(sameSections(updateElement(protocol, "s", "e", (e) => relabel(e, "Participants enrolled")), protocol)).toBe(false);
  });
});
