// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { dialogPending, joinPending, kept, useKept } from "./pending";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A Storage over a map, or one that refuses every call, as a browser with storage turned off does. */
function storage(refusing = false): Storage {
  const values = new Map<string, string>();
  const refuse = () => {
    throw new DOMException("refused", "SecurityError");
  };
  return {
    getItem: (key: string) => (refusing ? refuse() : (values.get(key) ?? null)),
    setItem: (key: string, value: string) => (refusing ? refuse() : void values.set(key, value)),
    removeItem: (key: string) => (refusing ? refuse() : void values.delete(key)),
  } as Storage;
}

const isId = (value: unknown): value is { id: string } =>
  typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string";

describe("kept", () => {
  it("writes, reads back and clears a value", () => {
    const store = storage();
    const pending = kept("k", isId, () => store);
    expect(pending.read()).toBeUndefined();
    pending.write({ id: "r" });
    expect(pending.read()).toEqual({ id: "r" });
    pending.write(null);
    expect(pending.read()).toBeUndefined();
  });

  it.each([
    ["is not JSON", "{"],
    ["is not the shape", '{"id":4}'],
    ["is null", "null"],
  ])("reads a stored value that %s as none", (_, raw) => {
    const store = storage();
    store.setItem("k", raw);
    expect(kept("k", isId, () => store).read()).toBeUndefined();
  });

  it("reads none, and writes nothing, where the browser refuses storage", () => {
    const pending = kept("k", isId, () => storage(true));
    expect(() => pending.write({ id: "r" })).not.toThrow();
    expect(pending.read()).toBeUndefined();
  });
});

describe("the add-a-key values", () => {
  const key = { credentialId: "Y3JlZA", publicKey: "pk" };
  const link = { id: "r", userId: "u1", userHandle: "aGFuZGxl", credentialIds: ["AQID"] };

  it("keep the new device's request, key and secret, and the dialog's request, in session storage apart", () => {
    const joining = { ...link, key, secret: "c2VjcmV0", expires: "2026-12-31T12:10:00Z" };
    joinPending.write(joining);
    dialogPending.write({ id: "s" });
    expect(joinPending.read()).toEqual(joining);
    expect(dialogPending.read()).toEqual({ id: "s" });
    expect(window.localStorage.length).toBe(0);
    joinPending.write(null);
    expect(joinPending.read()).toBeUndefined();
    expect(dialogPending.read()).toEqual({ id: "s" });
  });

  it("keep a request whose key is made and not yet posted", () => {
    joinPending.write({ ...link, key });
    expect(joinPending.read()).toEqual({ ...link, key });
  });

  it.each([
    ["no account", { id: "r", userHandle: "aGFuZGxl", credentialIds: [] }],
    ["no handle", { id: "r", userId: "u1", credentialIds: ["AQID"], key }],
    ["no credential ids", { id: "r", userId: "u1", userHandle: "aGFuZGxl", key }],
    ["a credential id that is not text", { ...link, credentialIds: [4], key }],
    ["a key missing its public key", { ...link, key: { credentialId: "c" } }],
    ["a secret that is not text", { ...link, key, secret: 4 }],
  ])("read a kept request with %s as none", (_, value) => {
    window.sessionStorage.setItem("mc.add-key.joining", JSON.stringify(value));
    expect(joinPending.read()).toBeUndefined();
  });
});

describe("useKept", () => {
  it("writes a value, clears on null, and leaves the store on undefined", () => {
    const store = { read: () => undefined, write: vi.fn() };
    const toKept = (state: number) => (state === 1 ? { id: "r" } : state === 2 ? null : undefined);
    const host = document.createElement("div");
    const root = createRoot(host);
    const Probe = ({ state }: { state: number }) => {
      useKept(state, toKept, store);
      return null;
    };
    for (const state of [1, 3, 2]) act(() => root.render(<Probe state={state} />));
    expect(store.write.mock.calls).toEqual([[{ id: "r" }], [null]]);
    act(() => root.unmount());
  });
});
