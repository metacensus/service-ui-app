import { describe, expect, it } from "vitest";

import { passkeyReasons } from "@/lib/passkey";
import { type JoinEvent, type JoinState, join, joinKept, joinStart, promptsLeft } from "./join";

const link = { id: "r".repeat(43), userId: "u1", userHandle: "aGFuZGxl", credentialIds: ["AQID"] };
const account = { name: "Jane Smith", email: "j…@example.org" };
const key = { credentialId: "Y3JlZA", publicKey: "pk" };
const posted = { secret: "c2VjcmV0", expires: "2026-12-31T12:10:00Z" };
const run = (state: JoinState, ...events: JoinEvent[]) => events.reduce(join, state);
const asking: JoinState = { at: "ask", link, account, prompting: false };
const waiting: JoinState = { at: "waiting", link, key, ...posted };
type Asking = Extract<JoinState, { at: "ask" }>;

describe("joinStart", () => {
  it("reads the account when this tab kept nothing", () => {
    expect(joinStart(link)).toEqual({ at: "reading", link });
  });

  it("returns to waiting when this tab posted the same request", () => {
    expect(joinStart(link, { ...link, key, ...posted })).toEqual(waiting);
  });

  it("reads the account again holding the key, when this tab made one and did not post it", () => {
    expect(joinStart(link, { ...link, key })).toEqual({ at: "reading", link, key, secret: undefined });
  });

  it.each([
    ["another request", { ...link, id: "s".repeat(43) }],
    ["another account", { ...link, userId: "u2" }],
    ["another handle", { ...link, userHandle: "b3RoZXI" }],
  ])("reads %s afresh", (_, other) => {
    expect(joinStart(link, { ...other, key, ...posted })).toEqual({ at: "reading", link });
  });
});

describe("join", () => {
  it("asks, makes the key, signs for it and posts, waits, and is done once the session is taken", () => {
    const states = [{ at: "reading", link } as JoinState];
    for (const event of [
      { type: "read", account },
      { type: "prompting" },
      { type: "made", key },
      { type: "posted", ...posted },
      { type: "approved" },
    ] as JoinEvent[])
      states.push(join(states.at(-1)!, event));
    expect(states.map((state) => state.at)).toEqual(["reading", "ask", "ask", "ask", "waiting", "done"]);
    expect(states[4]).toEqual(waiting);
  });

  it("carries a kept key from reading into asking", () => {
    expect(join({ at: "reading", link, key }, { type: "read", account })).toEqual({ ...asking, key, secret: undefined });
  });

  it("counts the prompts still to come", () => {
    expect(promptsLeft(asking as Asking)).toBe(2);
    expect(promptsLeft(run(asking, { type: "made", key }) as Asking)).toBe(1);
  });

  it("posts nothing before the key is made", () => {
    expect(join(asking, { type: "posted", ...posted })).toBe(asking);
  });

  it("states a first prompt that did not finish and stays to try again", () => {
    expect(run(asking, { type: "prompting" }, { type: "promptFailed", reason: "cancelled" })).toEqual({
      ...asking,
      note: passkeyReasons.cancelled,
    });
  });

  it("stops with the key kept when the prompt after it fails, and Try again asks for the signature alone", () => {
    const halfway = run(asking, { type: "prompting" }, { type: "made", key }, { type: "promptFailed", reason: "cancelled" });
    expect(halfway).toEqual({ at: "stopped", stop: "halfway", link, account, key, secret: undefined });
    expect(join(halfway, { type: "retry" })).toEqual({ ...asking, key, secret: undefined });
  });

  it("stops for a browser that cannot make passkeys, whatever it made", () => {
    expect(run(asking, { type: "promptFailed", reason: "unsupported" })).toMatchObject({ at: "stopped", stop: "unsupported" });
  });

  it.each([
    ["expired while waiting", waiting, { status: 404, code: "not_found" }, "expired"],
    ["already used, posting", { ...asking, key }, { status: 409, code: "already_exists" }, "used"],
    ["already used, taking the session", waiting, { status: 409, code: "already_exists" }, "used"],
    ["taken by another device's secret", waiting, { status: 401, code: "unauthenticated" }, "used"],
    ["account gone, reading", { at: "reading", link }, { status: 404, code: "account_not_found" }, "accountGone"],
    ["account gone, posting", { ...asking, key }, { status: 404, code: "account_not_found" }, "accountGone"],
  ] as const)("stops %s", (_, from, refusal, stop) => {
    expect(join(from as JoinState, { type: "refused", refusal, message: "" })).toMatchObject({ at: "stopped", stop, link });
  });

  it("states a refusal that is no stop and lets the press run again", () => {
    const refusal = { status: 400, code: "signature_invalid" };
    expect(run(asking, { type: "prompting" }, { type: "refused", refusal, message: "Try again." })).toEqual({
      ...asking,
      failed: "Try again.",
    });
  });

  it("states a read that failed for no stop, and Try again reads again", () => {
    const failed = join({ at: "reading", link }, { type: "failed", message: "We couldn't read it." });
    expect(failed).toEqual({ at: "reading", link, failed: "We couldn't read it." });
    expect(join(failed, { type: "retry" })).toEqual({ at: "reading", link, failed: undefined });
  });

  it("states a trade that failed for no stop while still waiting, and is done once a later trade takes", () => {
    const failed = join(waiting, { type: "failed", message: "Not yet." });
    expect(failed).toEqual({ ...waiting, failed: "Not yet." });
    expect(join(failed, { type: "approved" })).toEqual({ at: "done" });
  });

  it("marks a press held for rate while it prompts, and the next press clears it", () => {
    const pressed = join({ ...asking, key, secret: posted.secret }, { type: "prompting" });
    const held = join(pressed, { type: "held" });
    expect(held).toMatchObject({ at: "ask", prompting: true, held: true });
    expect(join({ ...asking, key }, { type: "held" })).toEqual({ ...asking, key });
    expect(join(join(held, { type: "failed", message: "Later." }), { type: "prompting" })).toMatchObject({ prompting: true, held: undefined });
  });

  it("is done when a retried post's secret trades for a session before it waits", () => {
    expect(join({ ...asking, key, secret: posted.secret }, { type: "approved" })).toEqual({ at: "done" });
  });

  it("keeps the secret minted for a post and when, so a post whose answer was lost goes again with it", () => {
    const sent = { secret: posted.secret, minted: "2026-12-31T12:00:00Z" };
    const minted = run(asking, { type: "made", key }, { type: "minted", ...sent });
    expect(minted).toEqual({ ...asking, key, ...sent });
    expect(joinKept(minted)).toEqual({ ...link, key, ...sent });
    expect(joinStart(link, { ...link, key, ...sent })).toEqual({ at: "reading", link, key, ...sent });
    expect(join(joinStart(link, { ...link, key, ...sent }), { type: "read", account })).toMatchObject(sent);
    const failed = join(minted, { type: "failed", message: "Lost." });
    expect(failed).toMatchObject({ at: "ask", secret: posted.secret, failed: "Lost." });
  });

  it.each([
    ["a trade whose session was already taken", waiting],
    ["a post retried once its request was approved, whose trade found no session", { ...asking, key, secret: posted.secret }],
  ] as const)("stops with the key on the account after %s, and keeps nothing", (_, from) => {
    const stopped = join(from as JoinState, { type: "onAccount" });
    expect(stopped).toMatchObject({ at: "stopped", stop: "onAccount", link, key });
    expect(joinKept(stopped)).toBeNull();
  });

  it("holds a reading state when told the key is on the account", () => {
    expect(join({ at: "reading", link }, { type: "onAccount" })).toEqual({ at: "reading", link });
  });

  it("mints nothing before the key is made", () => {
    expect(join(asking, { type: "minted", secret: posted.secret, minted: "2026-12-31T12:00:00Z" })).toBe(asking);
  });

  it("ends with nothing made when the person declines before the key is made", () => {
    expect(join(asking, { type: "cancel" })).toEqual({ at: "stopped", stop: "declined", link, account });
  });

  it("cancels from waiting, and from the stop that kept a key", () => {
    expect(join(waiting, { type: "cancel" })).toMatchObject({ at: "stopped", stop: "cancelled" });
    expect(join({ at: "stopped", stop: "halfway", link, account, key }, { type: "cancel" })).toMatchObject({ stop: "cancelled" });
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
    ["keeps the request, key and secret while waiting", waiting, { ...link, key, ...posted }],
    ["keeps the request and key once the key is made", { ...asking, key }, { ...link, key }],
    ["keeps the key through the stop that kept it", { at: "stopped", stop: "halfway", link, account, key }, { ...link, key }],
    ["clears once done", { at: "done" }, null],
    ["clears on a stop that ends the flow", { at: "stopped", stop: "cancelled", link, key }, null],
    ["leaves it while reading", { at: "reading", link }, undefined],
    ["leaves it while asking before the key", asking, undefined],
  ] as const)("%s", (_, state, kept) => {
    expect(joinKept(state as JoinState)).toEqual(kept);
  });
});
