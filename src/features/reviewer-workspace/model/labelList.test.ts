import { describe, expect, it } from "vitest";
import { MATCH_CAP, listLabels } from "./labelList";

const entry = (id: string, aliases: string[] = []) => ({ key: id, id, label: id.toUpperCase(), aliases });
const many = (n: number) => Array.from({ length: n }, (_, i) => entry(`e${String(i).padStart(3, "0")}`));
const keys = (items: { key: string }[]) => items.map((item) => item.key);

describe("listLabels", () => {
  const items = many(30);
  const used = new Map([["e005", 2], ["e020", 9], ["e007", 2]]);
  const uses = (item: { key: string }) => used.get(item.key) ?? 0;

  it("shows a short list whole, in order, however it is used, and narrows it by a query", () => {
    const short = many(12);
    expect(listLabels(short, uses)).toEqual({ lead: short, rest: [], long: false, matched: 0, hidden: 0, searching: false });
    expect(keys(listLabels(short, uses, { query: "e01" }).lead)).toEqual(["e010", "e011"]);
  });

  it("leads a long list with the used entries, most papers first and then in order, and holds back the rest", () => {
    const list = listLabels(items, uses);
    expect(keys(list.lead)).toEqual(["e020", "e005", "e007"]);
    expect(list.rest).toHaveLength(27);
    expect(list).toMatchObject({ long: true, searching: false });
  });

  it("holds back entries of unknown use, and keeps a pinned one in the lead", () => {
    const list = listLabels(items, () => undefined, { pinned: ["e003"] });
    expect(keys(list.lead)).toEqual(["e003"]);
    expect(list.rest).toHaveLength(29);
  });

  it("matches a query against label, id and alias, ignoring case, used entries first", () => {
    const aliased = [...items.slice(0, 29), entry("iv", ["Intravenous"])];
    const byAlias = listLabels(aliased, () => 0, { query: " intraV" });
    expect(keys(byAlias.lead)).toEqual(["iv"]);
    expect(keys(listLabels(items, uses, { query: "E00" }).lead).slice(0, 2)).toEqual(["e005", "e007"]);
    expect(keys(listLabels(items, uses, { query: "e020" }).lead)).toEqual(["e020"]);
    expect(listLabels(items, uses, { query: "e020" })).toMatchObject({ rest: [], matched: 1, hidden: 0, searching: true });
  });

  it("lists at most MATCH_CAP matches, says how many are left, and keeps a pinned entry", () => {
    const long = many(120);
    const list = listLabels(long, () => 0, { query: "e", pinned: ["e119"] });
    expect(list.lead).toHaveLength(MATCH_CAP + 1);
    expect(list.lead.at(-1)?.key).toBe("e119");
    expect(list.hidden).toBe(120 - MATCH_CAP);
  });
});
