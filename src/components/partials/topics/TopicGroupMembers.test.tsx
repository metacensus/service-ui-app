import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import TopicGroupMembers, { groupMembers } from "./TopicGroupMembers";

const members = [
  { id: "user:12", name: "Sophia Taylor" },
  { id: "user:27", name: "Ada Lovelace (hypothetical)" },
];

describe("group members", () => {
  it("turns the hypothetical suffix into a flag", () => {
    expect(groupMembers(members)).toEqual([
      { id: "user:12", name: "Sophia Taylor", hypothetical: false, pending: false },
      { id: "user:27", name: "Ada Lovelace", hypothetical: true, pending: false },
    ]);
  });

  it("marks hypothetical members and explains them", () => {
    const html = renderToStaticMarkup(<TopicGroupMembers members={members} />);
    expect(html).toContain("Group members");
    expect(html).toContain("Ada Lovelace");
    expect(html).toContain(">hypothetical<");
    expect(html).toContain("not real accounts");
  });

  it("tags each member's name, drawing the initials from the name alone", () => {
    const html = renderToStaticMarkup(<TopicGroupMembers members={members} />);
    expect(html).toContain(">12 · \u2068Sophia Taylor\u2069<");
    expect(html).toContain(">27 · \u2068Ada Lovelace\u2069<");
    expect(html).toContain(">ST<");
    expect(html).toContain(">AL<");
  });

  it("names a member whose user is loading with a placeholder, not the bare tag", () => {
    const html = renderToStaticMarkup(<TopicGroupMembers members={[{ id: "user:12", name: "", pending: true }]} />);
    expect(html).toContain(">Loading…<");
    expect(html).not.toContain(">12<");
  });

  it("has an empty state", () => {
    const html = renderToStaticMarkup(<TopicGroupMembers members={[]} />);
    expect(html).toContain("No one has joined this topic yet.");
  });
});
