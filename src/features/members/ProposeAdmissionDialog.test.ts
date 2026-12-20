import { describe, expect, it } from "vitest";
import { optionLabel } from "./ProposeAdmissionDialog";

const user = (id: string, name: string) => ({ id, name, email: `${id}@example.org`, country: "GB" });

describe("optionLabel", () => {
  it("names a person by tag and name, or by the bare tag when the name is missing", () => {
    const candidates = [user("u1", "Ada"), user("u2", "Ada"), user("u3", "Bo"), user("u4", "")];
    expect(candidates.map(optionLabel)).toEqual(["u1 · \u2068Ada\u2069", "u2 · \u2068Ada\u2069", "u3 · \u2068Bo\u2069", "u4"]);
  });
});
