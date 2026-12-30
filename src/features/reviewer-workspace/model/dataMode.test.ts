import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseDataMode,
  readLastDataMode,
  resolveDataMode,
  writeLastDataMode,
} from "./dataMode";

const withStorage = (storage: object) => vi.stubGlobal("window", { localStorage: storage });

function memoryStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("resolveDataMode", () => {
  it("prefers the URL mode over the stored mode", () => {
    expect(resolveDataMode("table", "chat")).toBe("table");
    expect(resolveDataMode("chat", "table")).toBe("chat");
  });

  it("falls back to the stored mode when the URL has none", () => {
    expect(resolveDataMode(null, "table")).toBe("table");
    expect(resolveDataMode(null, "chat")).toBe("chat");
  });

  it("resolves a bare visit with no memory to Chat", () => {
    expect(resolveDataMode(null, null)).toBe("chat");
  });
});

describe("last-mode storage", () => {
  it("round-trips the remembered mode", () => {
    withStorage(memoryStorage());
    writeLastDataMode("table");
    expect(readLastDataMode()).toBe("table");
  });

  it("rejects corrupt stored values", () => {
    withStorage(memoryStorage({ "metacensus:data-last-mode": "bogus" }));
    expect(readLastDataMode()).toBe(null);
    expect(parseDataMode("explore")).toBe(null);
  });

  it("reads nothing and drops a write when the browser refuses its storage", () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new DOMException("denied", "SecurityError");
      },
    });
    expect(readLastDataMode()).toBe(null);
    expect(() => writeLastDataMode("table")).not.toThrow();
  });
});
