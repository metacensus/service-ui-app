import { describe, expect, it } from "vitest";
import { notIdentifier, parseEntries } from "./identifiers";

describe("parseEntries", () => {
  it("takes one identifier as it is typed, with its spaces trimmed", () => {
    expect(parseEntries("  10.1000/xyz123 ")).toEqual({ entries: ["10.1000/xyz123"], invalid: [] });
  });

  it("splits on spaces, commas and new lines in any mix", () => {
    const { entries } = parseEntries("12345678, 10.1000/xyz123\n23456789 ,\n\n 10.1000/abc ,,");

    expect(entries).toEqual(["12345678", "10.1000/xyz123", "23456789", "10.1000/abc"]);
  });

  it("takes a repeated identifier once, at its first place, whatever the case of a DOI", () => {
    const { entries } = parseEntries("12345678 10.1000/XYZ 12345678\n10.1000/xyz 99");

    expect(entries).toEqual(["12345678", "10.1000/XYZ", "99"]);
  });

  it("keeps a label with its value, as the server reads them", () => {
    expect(parseEntries("PMID: 12345678, doi: 10.1000/xyz 23456789")).toEqual({
      entries: ["PMID:12345678", "doi:10.1000/xyz", "23456789"],
      invalid: [],
    });
  });

  it("names an entry that is neither a DOI nor a PMID", () => {
    expect(parseEntries("12345678 12ab 10.1000/xyz 1000/xyz").invalid).toEqual(["12ab", "1000/xyz"]);
    expect(notIdentifier("12ab")).toBe("12ab is not a DOI, a PMID or a PMCID.");
  });

  it.each(["pmid:123", "doi:10.1000/xyz", "https://doi.org/10.1000/xyz", "10.1000000/xyz", "PMC123"])("reads %s as an identifier", (entry) => {
    expect(parseEntries(entry).invalid).toEqual([]);
  });

  it("holds nothing for an empty field", () => {
    expect(parseEntries(" ,\n ")).toEqual({ entries: [], invalid: [] });
  });
});
