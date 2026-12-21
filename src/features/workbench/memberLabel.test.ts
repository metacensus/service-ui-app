import { describe, expect, it } from "vitest";
import { memberLabel } from "./memberLabel";

const user = (id: string, name: string) => ({ id, name, email: "", country: "" });

describe("memberLabel", () => {
  it("tells two members of one name apart by tag, and sorts on the name alone", () => {
    const users = [user("user:aaaaaaaa", "Ada"), user("user:bbbbbbbb", "Ada")];
    expect(memberLabel({ data: users }, "user:aaaaaaaa")).toEqual({ label: "aaaaaaaa · \u2068Ada\u2069", name: "Ada" });
    expect(memberLabel({ data: users }, "user:bbbbbbbb").label).toBe("bbbbbbbb · \u2068Ada\u2069");
  });

  it("shows a user the loaded read lacks by id", () => {
    expect(memberLabel({ data: [] }, "user:cccccccc")).toEqual({ label: "user:cccccccc", name: "user:cccccccc" });
  });

  it("shows Loading…, not the id, while the users load", () => {
    expect(memberLabel({ isPending: true }, "user:cccccccc").label).toBe("Loading…");
  });

  it("shows a member with no name by the bare tag", () => {
    expect(memberLabel({ data: [user("user:aaaaaaaa", "")] }, "user:aaaaaaaa")).toEqual({ label: "aaaaaaaa", name: "user:aaaaaaaa" });
  });
});
