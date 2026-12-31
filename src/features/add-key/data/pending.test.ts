// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { dialogPending, joinPending, kept } from "./pending";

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
  it("keep the new device's request and key, and the dialog's request, in session storage apart", () => {
    joinPending.write({ id: "r", userId: "u1", keyRef: "k" });
    dialogPending.write({ id: "s" });
    expect(joinPending.read()).toEqual({ id: "r", userId: "u1", keyRef: "k" });
    expect(dialogPending.read()).toEqual({ id: "s" });
    expect(window.localStorage.length).toBe(0);
    joinPending.write(null);
    expect(joinPending.read()).toBeUndefined();
    expect(dialogPending.read()).toEqual({ id: "s" });
  });

  it("read a kept request with no key as none", () => {
    window.sessionStorage.setItem("mc.add-key.joining", JSON.stringify({ id: "r", userId: "u1" }));
    expect(joinPending.read()).toBeUndefined();
  });
});
