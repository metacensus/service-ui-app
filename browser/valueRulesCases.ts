import { apiPrefix as api } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { groupFrame } from "./groupFrame";

// One synthetic paper, its numbers and words agreeing: 12 of 40 and 9 of 38 make 21 events; 40 and 38 make 78 people.
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

export const arm1 = "First arm: 12 of 40 had the outcome.";
export const arm2 = "Second arm: 9 of 38 had the outcome.";
export const total = "A total of 78 were randomised.";
export const mg = "Participants took Mg supplements nightly.";
export const enrolled1 = "The first arm enrolled 40 people.";
export const enrolled2 = "The second arm enrolled 38 people.";
export const nobodyLost = "Nobody left before randomisation.";
export const citrate = "The supplement was magnesium citrate.";
export const followUp = "Participants were followed for 12 months.";
export const tableRow = "| Arm | n | Events |\n| A | 40 | 12 |";
/** Quoted by the evidence, and not printed in the paper's PDF. */
export const unprinted = "The trial was registered in advance.";

export const evidence = [
  { key: "e1", kind: "Quote", ref: "", at: "Results", text: arm1 },
  { key: "e2", kind: "Quote", ref: "", at: "Results", text: arm2 },
  { key: "e3", kind: "Quote", ref: "", at: "Methods", text: total },
  { key: "e4", kind: "Quote", ref: "", at: "Methods", text: mg },
  { key: "e5", kind: "Quote", ref: "", at: "Methods", text: unprinted },
  { key: "e6", kind: "Quote", ref: "", at: "Methods", text: enrolled1 },
  { key: "e7", kind: "Quote", ref: "", at: "Methods", text: citrate },
  { key: "e8", kind: "Quote", ref: "", at: "Results", text: followUp },
  { key: "e9", kind: "Quote", ref: "", at: "Methods", text: enrolled2 },
  { key: "e10", kind: "Quote", ref: "", at: "Methods", text: nobodyLost },
  { key: "e11", kind: "Table", ref: "2", at: "Results", text: tableRow },
];

export type Rule = { rule: string; version: string; fields?: string[]; evidenceKeys: string[] };
/** A finding's cell; `derivations` is left off for a result served before the field existed. */
export type Cell = {
  evidenceKeys: string[];
  derivations?: Rule[];
  values?: unknown[];
  migration?: { version: string };
  also?: Record<string, unknown>;
};

export const number = (n: string) => ({ kind: "Number", number: n });
export const text = (t: string) => ({ kind: "Text", text: t });

/** 12 + 9 events. */
export const eventsFromArms: Rule = { rule: "events_from_arm_counts", version: "v1", evidenceKeys: ["e1", "e2"] };
/** 40 + 38 people. */
export const totalFromArms: Rule = { rule: "total_from_arm_sizes", version: "v1", evidenceKeys: ["e6", "e9"] };
export const alias: Rule = { rule: "normalizer_alias", version: "v2", evidenceKeys: ["e4"] };
export const match: Rule = { rule: "vocabulary_match", version: "v1", evidenceKeys: ["e4"] };
/** Magnesium as the vocabulary names it, from the supplement the paper names in full. */
export const matchCitrate: Rule = { rule: "vocabulary_match", version: "v1", evidenceKeys: ["e7"] };
export const printed: Rule = { rule: "printed_number_check", version: "v1", evidenceKeys: ["e3"] };
/** The total from the arms, checked against the arm sizes the paper prints. */
export const sizesCheck: Rule = { rule: "arm_sizes_sum_check", version: "v1", evidenceKeys: ["e6", "e9"] };

/** A real id runs long and mixes hyphens with underscores: 40 from the first arm's count, 38 from the second's. */
export const longRule: Rule = { rule: "arm-total_from_reported_subgroup_counts", version: "v1", evidenceKeys: ["e1", "e9"] };

/** The cases the panel's shots and the spec share: a field, its mode in the frame, and one finding's cell. */
export const cases = {
  "one-rule": { field: "n_events", mode: "computed", button: "21", cell: { values: [number("21")], evidenceKeys: [], derivations: [eventsFromArms] } },
  // Three sources that print the arms' sizes and that nobody left; no passage prints 78, which the rule adds up.
  "several-sources": { field: "n_total", mode: "computed", button: "78", cell: { values: [number("78")], evidenceKeys: ["e6", "e9", "e10"], derivations: [longRule] } },
  "two-rules": { field: "intervention", mode: "read", button: "Magnesium", cell: { values: [text("Magnesium")], evidenceKeys: ["e4"], derivations: [alias, match] } },
  stated: { field: "n_total", mode: "stated", button: "78", cell: { values: [number("78")], evidenceKeys: ["e3"], derivations: [printed] } },
  "no-passage": { field: "intervention", mode: "read", button: "Magnesium", cell: { values: [text("Magnesium")], evidenceKeys: ["e4"], derivations: [{ rule: "normalizer_alias", version: "", evidenceKeys: [] }] } },
  "source-only": { field: "intervention", mode: "read", button: "Mg", cell: { values: [text("Mg")], evidenceKeys: ["e4"] } },
  neither: { field: "analysis_population", mode: "free", button: "All randomised", cell: { values: [text("All randomised")], evidenceKeys: [] } },
  "also-used": { field: "n_events", mode: "computed", button: "21", cell: { values: [number("21")], evidenceKeys: [], derivations: [{ ...eventsFromArms, fields: ["n", "age_range"] }], also: { n: number("40") } } },
  "migrated-ruled": { field: "n_events", mode: "computed", button: "21", cell: { values: [number("21")], evidenceKeys: [], derivations: [eventsFromArms], migration: { version: "s002" } } },
  "migrated-cited": { field: "intervention", mode: "read", button: "Mg", cell: { values: [text("Mg")], evidenceKeys: ["e4"], migration: { version: "s002" } } },
  migrated: { field: "intervention", mode: "read", button: "Magnesium", cell: { values: [text("Magnesium")], evidenceKeys: [], migration: { version: "s002" } } },
  // The words lie twice in the paper.
  several: { field: "follow_up_months", mode: "read", button: "12", cell: { values: [number("12")], evidenceKeys: ["e8"] } },
  // A table is not searched for as words.
  table: { field: "arm_n", mode: "read", button: "40", cell: { values: [number("40")], evidenceKeys: ["e11"] } },
} satisfies Record<string, { field: string; mode: string; button: string; cell: Cell }>;

/** A one-page PDF that prints each line of `lines`, so every passage of the evidence is on it. */
const pdfOf = (lines: string[]) => {
  const stream = `BT /F1 12 Tf 20 ${380} Td 18 TL ${lines.map((l) => `(${l}) '`).join(" ")} ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
};

/** How the paper's file is served: whole, not on record, failing to download, or not a PDF at all. */
export type File = "whole" | "none" | "fails" | "corrupt";

/** Serves a run whose findings each hold a cell of `field` under a frame giving it `mode`; the paper prints the evidence. */
export const serve = async (page: Page, mode: string, findings: Cell[], field: string, file: File = "whole") => {
  const run = {
    id: "r1",
    recorded: "2026-12-01T00:00:00Z",
    topicId: "t1",
    name: "run-1",
    papers: [{ paperId: "p1", publicationFileId: "f1", inputSha256: "" }],
    frames: [groupFrame([{ name: field, mode }])],
    seal: {},
  };
  const result = {
    id: "res1",
    topicId: "t1",
    runId: "r1",
    paperId: "p1",
    schemaVersion: "s1",
    evidence,
    rows: [
      { entity: "group", key: "g1", parentKey: "", cells: [{ field: "outcome_id", values: [text("outcome-a")], evidenceKeys: [] }] },
      ...findings.map((cell, i) => ({
        entity: "finding",
        key: `f${i + 1}`,
        parentKey: "g1",
        cells: [
          { field, values: cell.values, evidenceKeys: cell.evidenceKeys, ...(cell.derivations && { derivations: cell.derivations }), ...(cell.migration && { migration: cell.migration }) },
          ...Object.entries(cell.also ?? {}).map(([name, value]) => ({ field: name, values: [value], evidenceKeys: [] })),
        ],
      })),
    ],
  };
  await page.route(`**${api}/publication/pub1/file`, (route) =>
    route.fulfill(json({ items: file === "none" ? [] : [{ id: "f1", recorded: "2026-12-01T00:00:00Z", authorId: "u1", publicationVersionId: "v1", sha256: "", name: "synthetic.pdf" }] })),
  );
  await page.route(`**${api}/publication/pub1/file/f1`, (route) =>
    file === "none"
      ? route.fulfill({ status: 404, contentType: "application/json", body: "{}" })
      : file === "fails"
      ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" })
      : route.fulfill({
          contentType: "application/pdf",
          body: file === "corrupt" ? Buffer.from("%PDF-1.4\nthis is not a PDF") : pdfOf([...evidence.filter((e) => e.kind === "Quote" && e.text !== unprinted).map((e) => e.text), followUp]),
        }),
  );
  await page.route(`**${api}/topic/t1/run`, (route) => route.fulfill(json({ items: [run] })));
  await page.route(new RegExp(`${api}/topic/t1/run/r1/result(\\?.*)?$`), (route) => route.fulfill(json({ items: [{ id: "res1", paperId: "p1", schemaVersion: "s1", rows: findings.length }] })));
  await page.route(`**${api}/topic/t1/run/r1/result/res1`, (route) => route.fulfill(json(result)));
  await page.route(`**${api}/topic/t1/run/r1/vocabulary`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/run/r1/review-set*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill(json({ items: [{ id: "p1", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: { id: "pub1", title: "A synthetic paper", published: { year: "", month: "", day: "", season: "", medlineDate: "" }, authors: [] } }] })),
  );
};
