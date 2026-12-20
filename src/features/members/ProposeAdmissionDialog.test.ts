import { describe, expect, it } from "vitest";
import { optionLabel } from "./ProposeAdmissionDialog";

const user = (id: string, name: string) => ({ id, name, email: `${id}@example.org`, country: "GB" });

describe("optionLabel", () => {
  it("names a person by name and tag, or by id when the name is missing", () => {
    const candidates = [user("u1", "Ada"), user("u2", "Ada"), user("u3", "Bo"), user("u4", "")];
    expect(candidates.map(optionLabel)).toEqual(["Ada · u1", "Ada · u2", "Bo · u3", "u4"]);
  });
});
