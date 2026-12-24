import { describe, expect, it } from "vitest";
import {
  readReviewExpansion,
  readReviewSessionFlag,
  REVIEW_EXPANSION_KEY,
  REVIEW_SESSION_KEYS,
  writeReviewExpansion,
  writeReviewSessionFlag,
} from "./reviewSession";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

describe("the landing's session toggles", () => {
  it("a new session starts with approved papers only on and candidates hidden", () => {
    const storage = memoryStorage();
    expect(readReviewSessionFlag(storage, "approvedOnly")).toBe(true);
    expect(readReviewSessionFlag(storage, "showCandidates")).toBe(false);
    expect(readReviewSessionFlag(null, "approvedOnly")).toBe(true);
  });

  it("a written value is read back, each under its own key", () => {
    const storage = memoryStorage();
    writeReviewSessionFlag(storage, "approvedOnly", false);
    writeReviewSessionFlag(storage, "showCandidates", true);
    expect(readReviewSessionFlag(storage, "approvedOnly")).toBe(false);
    expect(readReviewSessionFlag(storage, "showCandidates")).toBe(true);
    expect(storage.items).toEqual(
      new Map([
        [REVIEW_SESSION_KEYS.approvedOnly, "false"],
        [REVIEW_SESSION_KEYS.showCandidates, "true"],
      ])
    );
    writeReviewSessionFlag(storage, "approvedOnly", true);
    expect(readReviewSessionFlag(storage, "approvedOnly")).toBe(true);
  });

  it("an unreadable, unwritable or unknown stored value falls back to the default", () => {
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(readReviewSessionFlag(throwing, "showCandidates")).toBe(false);
    expect(() => writeReviewSessionFlag(throwing, "showCandidates", true)).not.toThrow();
    const storage = memoryStorage();
    storage.items.set(REVIEW_SESSION_KEYS.approvedOnly, "yes");
    expect(readReviewSessionFlag(storage, "approvedOnly")).toBe(true);
  });
});

describe("the landing's open sections", () => {
  it("start closed, and read back what was written", () => {
    const storage = memoryStorage();
    expect(readReviewExpansion(storage)).toEqual({ sections: {} });
    writeReviewExpansion(storage, { sections: { derived: true } });
    expect(readReviewExpansion(storage)).toEqual({ sections: { derived: true } });
    expect([...storage.items.keys()]).toEqual([REVIEW_EXPANSION_KEY]);
  });

  it("an unreadable or malformed stored value reads as all closed", () => {
    const storage = memoryStorage();
    storage.items.set(REVIEW_EXPANSION_KEY, "{not json");
    expect(readReviewExpansion(storage)).toEqual({ sections: {} });
    storage.items.set(REVIEW_EXPANSION_KEY, JSON.stringify({ sections: ["derived"] }));
    expect(readReviewExpansion(storage)).toEqual({ sections: {} });
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(readReviewExpansion(throwing)).toEqual({ sections: {} });
    expect(() => writeReviewExpansion(throwing, { sections: {} })).not.toThrow();
    expect(readReviewExpansion(null)).toEqual({ sections: {} });
  });
});
