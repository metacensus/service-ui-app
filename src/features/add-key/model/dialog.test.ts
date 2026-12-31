import { type KeyRequest, KeyRequest_State } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import { passkeyReasons } from "@/lib/passkey";
import { type DialogEvent, type DialogState, dialog, dialogKept, dialogStart, stepOf } from "./dialog";

const id = "r".repeat(43);
const run = (state: DialogState, ...events: DialogEvent[]) => events.reduce(dialog, state);
const userAgent = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
const read = (over: Partial<KeyRequest> = {}): KeyRequest => ({
  id,
  recorded: "2026-12-30T12:00:00Z",
  userId: "u1",
  publicKey: "pk",
  credentialId: "Y3JlZA",
  possession: { assertion: { authenticatorData: "AQID", clientDataJson: "AQID", signature: "AQID" }, time: "2026-12-30T12:00:00Z" },
  userAgent,
  network: "198.51.100.0/24",
  callerNetwork: "198.51.100.0/24",
  state: KeyRequest_State.Pending,
  ...over,
});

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
    expect(states.at(-1)).toEqual({ at: "done", userAgent: undefined });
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
      note: passkeyReasons.cancelled,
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
  it("shows the link until the new device posts its key, then asks to approve, and is done naming its User-Agent", () => {
    const shown = run(dialogStart(), { type: "invite", id });
    expect(dialog(shown, { type: "read", request: read({ possession: undefined }) })).toBe(shown);
    const approving = dialog(shown, { type: "read", request: read() });
    expect(approving).toEqual({ at: "approve", id, request: read(), prompting: false });
    expect(run(approving, { type: "prompting" }, { type: "added" })).toEqual({ at: "done", userAgent });
  });

  it("is done when a read finds the request it shows already approved", () => {
    const approving = run(dialogStart({ id }), { type: "read", request: read() });
    expect(dialog(approving, { type: "read", request: read({ state: KeyRequest_State.Approved }) })).toEqual({ at: "done", userAgent });
  });

  it.each([
    ["expired while waiting", { status: 404, code: "not_found" }, "expired"],
    ["already used", { status: 409, code: "already_exists" }, "used"],
    ["account gone on renewal", { status: 401, code: "account_gone" }, "accountGone"],
  ] as const)("stops %s", (_, refusal, stop) => {
    expect(run(dialogStart({ id }), { type: "refused", refusal, message: "" })).toEqual({ at: "stopped", stop, way: "invite" });
  });

  it("leaves the choice standing on a refusal, since nothing is under way", () => {
    expect(dialog({ at: "choose" }, { type: "refused", refusal: { status: 404 }, message: "" })).toEqual({ at: "choose" });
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
    ["keeps it while approving", { at: "approve", id, request: read(), prompting: false }, { id }],
    ["clears on the choice", { at: "choose" }, null],
    ["clears once done", { at: "done" }, null],
    ["clears on a stop", { at: "stopped", stop: "expired", way: "invite" }, null],
  ] as const)("%s", (_, state, kept) => {
    expect(dialogKept(state as DialogState)).toEqual(kept);
  });
});
