import { describe, expect, it } from "vitest";

import { passkeyReasons } from "@/lib/passkey";
import { type DialogEvent, type DialogState, type RequestRead, dialog, dialogKept, dialogStart, differentNetwork, stepOf } from "./dialog";

const id = "r".repeat(43);
const run = (state: DialogState, ...events: DialogEvent[]) => events.reduce(dialog, state);
const requestedAt = new Date("2026-12-30T12:00:00Z");
const read = (over: Partial<RequestRead> = {}): RequestRead => ({ deviceName: "Firefox on Linux", requestedAt, keyPosted: true, ...over });

describe("dialogStart", () => {
  it("opens on the choice, or on the link this tab showed before a reload", () => {
    expect(dialogStart()).toEqual({ at: "choose" });
    expect(dialogStart({ id })).toEqual({ at: "invite", id });
  });
});

describe("this browser", () => {
  it("asks three prompts over two presses, ends the first press with its second prompt, and is done once the key is added", () => {
    const states = [dialogStart()];
    for (const event of [
      { type: "here" },
      { type: "prompting" },
      { type: "made", keyRef: "k" },
      { type: "prompted" },
      { type: "prompting" },
      { type: "prompted" },
      { type: "added" },
    ] as DialogEvent[])
      states.push(dialog(states.at(-1)!, event));
    expect(states.map(stepOf)).toEqual([
      undefined,
      { step: 1, of: 2 },
      { step: 1, of: 2 },
      { step: 1, of: 2 },
      { step: 2, of: 2 },
      { step: 2, of: 2 },
      { step: 2, of: 2 },
      undefined,
    ]);
    expect(states.map((state) => ("prompting" in state ? state.prompting : undefined))).toEqual([
      undefined,
      false,
      true,
      true,
      false,
      true,
      true,
      undefined,
    ]);
    expect(states[4]).toEqual({ at: "here", asked: 2, keyRef: "k", prompting: false });
    expect(states.at(-1)).toEqual({ at: "done", deviceName: undefined });
  });

  it("counts no prompt finished before the key is made", () => {
    const pressed = run(dialogStart(), { type: "here" }, { type: "prompting" });
    expect(dialog(pressed, { type: "prompted" })).toBe(pressed);
  });

  it("states a first prompt that did not finish", () => {
    expect(run(dialogStart(), { type: "here" }, { type: "prompting" }, { type: "promptFailed", reason: "cancelled" })).toEqual({
      at: "here",
      asked: 0,
      prompting: false,
      failed: passkeyReasons.cancelled,
    });
  });

  it("stops halfway once the key is made, keeping it, and Try again resumes with it where it stopped", () => {
    const halfway = run(dialogStart(), { type: "here" }, { type: "prompting" }, { type: "made", keyRef: "k" }, { type: "promptFailed", reason: "failed" });
    expect(halfway).toEqual({ at: "stopped", stop: "halfway", way: "here", asked: 1, keyRef: "k" });
    expect(dialog(halfway, { type: "retry" })).toEqual({ at: "here", asked: 1, keyRef: "k", prompting: false });
  });

  it("stops for a browser that cannot make passkeys", () => {
    expect(run(dialogStart(), { type: "here" }, { type: "promptFailed", reason: "unsupported" })).toEqual({
      at: "stopped",
      stop: "unsupported",
      way: "here",
    });
  });
});

describe("another device", () => {
  it("shows the link until the new device posts its key, then asks to approve, and is done naming the device", () => {
    const shown = run(dialogStart(), { type: "invite", id });
    expect(dialog(shown, { type: "read", request: read({ keyPosted: false }) })).toBe(shown);
    const approving = dialog(shown, { type: "read", request: read() });
    expect(approving).toEqual({
      at: "approve",
      id,
      asked: { deviceName: "Firefox on Linux", requestedAt, differentNetwork: false },
      prompting: false,
    });
    expect(run(approving, { type: "prompting" }, { type: "added" })).toEqual({ at: "done", deviceName: "Firefox on Linux" });
  });

  it.each([
    ["the networks differ", { requesterNetwork: "a", callerNetwork: "b" }, true],
    ["the networks match", { requesterNetwork: "a", callerNetwork: "a" }, false],
    ["the requester's is unknown", { callerNetwork: "b" }, false],
    ["this device's is unknown", { requesterNetwork: "a" }, false],
  ])("warns of a different network only when %s", (_, networks, warns) => {
    expect(differentNetwork(read(networks))).toBe(warns);
  });

  it.each([
    ["expired while waiting", { status: 404 }, "expired"],
    ["already used", { status: 409 }, "used"],
    ["account gone on renewal", { status: 401, code: "account_gone" }, "accountGone"],
  ] as const)("stops %s", (_, refusal, stop) => {
    expect(run(dialogStart({ id }), { type: "refused", refusal, message: "" })).toEqual({ at: "stopped", stop, way: "invite" });
  });

  it("makes a new link from a stop", () => {
    const expired: DialogState = { at: "stopped", stop: "expired", way: "invite" };
    expect(dialog(expired, { type: "invite", id: "s".repeat(43) })).toEqual({ at: "invite", id: "s".repeat(43) });
  });

  it("states an approval that failed and lets it run again", () => {
    const approving = run(dialogStart({ id }), { type: "read", request: read() }, { type: "prompting" });
    expect(dialog(approving, { type: "failed", message: "Try again." })).toMatchObject({ at: "approve", prompting: false, failed: "Try again." });
  });
});

describe("dialogKept", () => {
  it.each([
    ["keeps the request while its link shows", { at: "invite", id }, { id }],
    ["keeps it while approving", { at: "approve", id, asked: { deviceName: "d", requestedAt, differentNetwork: false }, prompting: false }, { id }],
    ["clears on the choice", { at: "choose" }, null],
    ["clears once done", { at: "done" }, null],
    ["clears on a stop", { at: "stopped", stop: "expired", way: "invite" }, null],
  ] as const)("%s", (_, state, kept) => {
    expect(dialogKept(state as DialogState)).toEqual(kept);
  });
});
