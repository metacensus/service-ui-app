import { describe, expect, it } from "vitest";

import { passkeyReasons } from "@/lib/passkey";
import { type JoinEvent, type JoinState, join, joinKept, joinStart, promptsLeft } from "./join";

const link = { id: "r".repeat(43), userId: "u1" };
const account = { name: "Jane Smith", email: "jane@example.org" };
const run = (state: JoinState, ...events: JoinEvent[]) => events.reduce(join, state);
const asking: JoinState = { at: "ask", link, account, prompting: false };

describe("joinStart", () => {
  it("reads the request when this tab kept nothing", () => {
    expect(joinStart(link)).toEqual({ at: "reading", link });
  });

  it("returns to waiting when this tab kept a key for the same request", () => {
    expect(joinStart(link, { ...link, keyRef: "k" })).toEqual({ at: "waiting", link, keyRef: "k" });
  });

  it("reads a different request afresh", () => {
    expect(joinStart(link, { id: "s".repeat(43), userId: "u1", keyRef: "k" })).toEqual({ at: "reading", link });
  });
});

describe("join", () => {
  it("asks, makes the key, signs for it, waits, and is done once approved", () => {
    const states = [{ at: "reading", link } as JoinState];
    for (const event of [
      { type: "read", account },
      { type: "prompting" },
      { type: "made", keyRef: "k" },
      { type: "proved" },
      { type: "approved" },
    ] as JoinEvent[])
      states.push(join(states.at(-1)!, event));
    expect(states.map((state) => state.at)).toEqual(["reading", "ask", "ask", "ask", "waiting", "done"]);
    expect(states[4]).toEqual({ at: "waiting", link, keyRef: "k" });
  });

  it("counts the prompts still to come", () => {
    expect(promptsLeft(asking as Extract<JoinState, { at: "ask" }>)).toBe(2);
    expect(promptsLeft(run(asking, { type: "made", keyRef: "k" }) as Extract<JoinState, { at: "ask" }>)).toBe(1);
  });

  it("states a first prompt that did not finish and stays to try again", () => {
    expect(run(asking, { type: "prompting" }, { type: "promptFailed", reason: "cancelled" })).toEqual({
      ...asking,
      failed: passkeyReasons.cancelled,
    });
  });

  it("stops with the key kept when the prompt after it fails, and Try again asks for the signature alone", () => {
    const halfway = run(asking, { type: "prompting" }, { type: "made", keyRef: "k" }, { type: "promptFailed", reason: "cancelled" });
    expect(halfway).toEqual({ at: "stopped", stop: "halfway", link, account, keyRef: "k" });
    expect(join(halfway, { type: "retry" })).toEqual({ ...asking, keyRef: "k" });
  });

  it("stops for a browser that cannot make passkeys, whatever it made", () => {
    expect(run(asking, { type: "promptFailed", reason: "unsupported" })).toMatchObject({ at: "stopped", stop: "unsupported" });
  });

  it.each([
    ["expired while waiting", { status: 404, code: "not_found" }, "expired"],
    ["already used", { status: 409 }, "used"],
    ["account gone", { status: 404, code: "account_not_found" }, "accountGone"],
  ] as const)("stops %s", (_, refusal, stop) => {
    const waiting: JoinState = { at: "waiting", link, keyRef: "k" };
    expect(join(waiting, { type: "refused", refusal, message: "" })).toEqual({ at: "stopped", stop, link, keyRef: "k" });
  });

  it("states a refusal that is no stop and lets the press run again", () => {
    expect(run(asking, { type: "prompting" }, { type: "refused", refusal: { status: 400 }, message: "Try again." })).toEqual({
      ...asking,
      failed: "Try again.",
    });
  });

  it("ends with nothing made when the person declines before the key is made", () => {
    expect(join(asking, { type: "cancel" })).toEqual({ at: "stopped", stop: "declined", link, account });
  });

  it("cancels from waiting, and from the stop that kept a key", () => {
    expect(join({ at: "waiting", link, keyRef: "k" }, { type: "cancel" })).toMatchObject({ at: "stopped", stop: "cancelled" });
    expect(join({ at: "stopped", stop: "halfway", link, account, keyRef: "k" }, { type: "cancel" })).toMatchObject({
      stop: "cancelled",
    });
  });

  it("holds a stop that ends the flow, and done", () => {
    const expired: JoinState = { at: "stopped", stop: "expired", link };
    expect(join(expired, { type: "retry" })).toBe(expired);
    expect(join(expired, { type: "cancel" })).toBe(expired);
    expect(join({ at: "done" }, { type: "cancel" })).toEqual({ at: "done" });
  });
});

describe("joinKept", () => {
  it.each([
    ["keeps the request and key while waiting", { at: "waiting", link, keyRef: "k" }, { ...link, keyRef: "k" }],
    ["clears once done", { at: "done" }, null],
    ["clears on a stop", { at: "stopped", stop: "cancelled", link }, null],
    ["leaves it while reading", { at: "reading", link }, undefined],
    ["leaves it while asking", asking, undefined],
  ] as const)("%s", (_, state, kept) => {
    expect(joinKept(state as JoinState)).toEqual(kept);
  });
});
