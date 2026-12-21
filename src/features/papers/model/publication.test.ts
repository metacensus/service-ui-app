import { ApiError, type Author, Identifier_Scheme, type Publication } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { authorsLine, identifierOf, identifiersLine, pmidOf, publishedText, requestOf, resolveError } from "./publication";

const person = (given: string, family: string): Author => ({ given, family, literal: "", orcid: "" });

const doi = { scheme: Identifier_Scheme.Doi, value: "10.1000/xyz123" };
const pmid = { scheme: Identifier_Scheme.Pmid, value: "12345678" };
const pmcid = { scheme: Identifier_Scheme.Pmcid, value: "PMC1234567" };

describe("authorsLine", () => {
  it("lists up to three authors, then et al.", () => {
    const four = [person("A", "One"), person("B", "Two"), person("C", "Three"), person("D", "Four")];

    expect(authorsLine(four.slice(0, 3))).toBe("A One, B Two, C Three");
    expect(authorsLine(four)).toBe("A One, B Two, C Three, et al.");
  });
});

describe("identifiersLine", () => {
  it("names each identifier by its scheme", () => {
    expect(identifiersLine([doi, pmid, pmcid])).toBe("DOI 10.1000/xyz123 · PMID 12345678 · PMCID PMC1234567");
  });

  it("shows an identifier of no scheme as its bare value", () => {
    expect(identifiersLine([{ scheme: Identifier_Scheme.Unspecified, value: "x-17" }, pmid])).toBe("x-17 · PMID 12345678");
  });
});

describe("identifierOf", () => {
  const of = (identifiers: Publication["identifiers"]) => identifierOf({ identifiers } as Publication);

  it("takes the PMID, else the DOI", () => {
    expect(of([doi, pmcid, pmid])).toEqual(pmid);
    expect(of([pmcid, doi])).toEqual(doi);
    expect(of([pmcid])).toBeUndefined();
  });
});

describe("pmidOf", () => {
  it("reads the PMID from the identifiers", () => {
    expect(pmidOf({ identifiers: [doi, pmid] })).toBe("12345678");
    expect(pmidOf({ identifiers: [doi, pmcid] })).toBeUndefined();
  });
});

describe("requestOf", () => {
  it.each([
    ["12345678", pmid],
    ["PMID: 12345678", pmid],
    ["10.1000/xyz123", doi],
    [" https://doi.org/10.1000/xyz123 ", { scheme: Identifier_Scheme.Doi, value: "https://doi.org/10.1000/xyz123" }],
  ])("reads %j", (entry, identifier) => {
    expect(requestOf(entry)).toEqual({ identifier });
  });

  it("asks for nothing when empty", () => {
    expect(requestOf("  ")).toBeNull();
  });
});

describe("resolveError", () => {
  const status = (code: number) => resolveError(new ApiError("POST", "/publication", code, ""));

  it("says each status as itself", () => {
    expect(status(400)).toBe("That is not a DOI or PMID.");
    expect(status(404)).toBe("No paper with that identifier.");
    expect(status(503)).toBe("The resolver can't be reached. Try again.");
    expect(status(500)).toBeUndefined();
    expect(resolveError(new Error("offline"))).toBeUndefined();
  });
});

describe("publishedText", () => {
  const date = { year: "", month: "", day: "", season: "", medlineDate: "" };

  it("prints the parts as the provider printed them", () => {
    expect(publishedText({ ...date, year: "2021", month: "Mar", day: "4" })).toBe("2021 Mar 4");
    expect(publishedText({ ...date, year: "2020", season: "Spring" })).toBe("2020 Spring");
  });

  it("falls back to the free-text date when no part is held", () => {
    expect(publishedText({ ...date, medlineDate: "2021 Mar-Apr" })).toBe("2021 Mar-Apr");
  });

  it("is empty for no date", () => {
    expect(publishedText(undefined)).toBe("");
    expect(publishedText(date)).toBe("");
  });
});
