import { describe, expect, it } from "vitest";
import {
  readReviewSessionFlag,
  REVIEW_SESSION_KEYS,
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
