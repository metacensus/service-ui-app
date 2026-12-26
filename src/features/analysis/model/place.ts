import type { DataTableSort } from "@metacensus/library-ui";
import { QUESTION_STATES, type QuestionState } from "./evidenceQuestion";
import type { QuestionTableState } from "./questionTable";

export const VIEWS = ["category", "status", "person"] as const;
export type AnalysisView = (typeof VIEWS)[number];

/** Where the page stands, held in the address: the view, the question table (less its page size), the question last opened and the paper bands open. */
export type AnalysisPlace = Omit<QuestionTableState, "pageSize"> & {
  view: AnalysisView;
  at: string;
  found: string[];
  /** The question a guideline statement is proposed from. */
  propose: string;
};

export const INITIAL_PLACE: AnalysisPlace = { view: "category", q: "", category: [], state: [], page: 0, open: [], at: "", found: [], propose: "" };

const PLACE_KEYS = ["view", "q", "state", "category", "sort", "page", "open", "at", "found", "propose"] as const;
/** The run the address names, which every page of the topic reads; a patch to the place leaves it as it is. */
const RUN_KEY = "run";
/** Effects' keys, which Effects reads and writes itself. */
const EFFECT_KEYS = ["entity", "estimate", "lower", "upper", "scale"] as const;

type TextKey = Exclude<(typeof PLACE_KEYS)[number], "page"> | (typeof EFFECT_KEYS)[number] | typeof RUN_KEY;
/** The address as the router holds it: text, and a 1-based `page`. */
export type AnalysisSearch = Partial<Record<TextKey, string>> & { page?: number };

/** One escape serves every list: a name may hold a comma or a percent sign. */
export const encodeList = (items: readonly string[]): string =>
  items.map((item) => item.replaceAll("%", "%25").replaceAll(",", "%2C")).join(",");

export const decodeList = (value: string): string[] => {
  const items = value
    .split(",")
    .filter((item) => item !== "")
    .map((item) => item.replaceAll("%2C", ",").replaceAll("%25", "%"));
  return [...new Set(items)];
};

/** The router parses each value as JSON, so `?q=2021` arrives as a number. */
const text = (value: unknown): string | undefined =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : undefined;

/** The route's `validateSearch`: text for every key, the run among them, and a whole `page`. */
export function analysisSearch(raw: Record<string, unknown>): AnalysisSearch {
  const search: AnalysisSearch = {};
  const keys: readonly (TextKey | "page")[] = [...PLACE_KEYS, ...EFFECT_KEYS, RUN_KEY];
  for (const key of keys) {
    if (key === "page") continue;
    const value = text(raw[key]);
    if (value !== undefined && value !== "") search[key] = value;
  }
  const page = Number(text(raw.page));
  if (Number.isInteger(page) && page >= 1) search.page = page;
  return search;
}

/** The walk's papers route `validateSearch`: the criterion to bring into view, by id. */
export function walkSearch(raw: Record<string, unknown>): { criterion?: string } {
  const criterion = text(raw.criterion);
  return criterion ? { criterion } : {};
}

function sortOf(value: string | undefined): DataTableSort | undefined {
  if (!value) return undefined;
  const at = value.lastIndexOf(":");
  const direction = { asc: "ascending", desc: "descending" }[value.slice(at + 1)] as DataTableSort["direction"] | undefined;
  return at > 0 && direction ? { column: value.slice(0, at), direction } : undefined;
}

export function parsePlace(search: AnalysisSearch): AnalysisPlace {
  const states = decodeList(search.state ?? "");
  return {
    view: VIEWS.find((v) => v === search.view) ?? "category",
    q: search.q ?? "",
    state: QUESTION_STATES.filter((k): k is QuestionState => states.includes(k)),
    category: decodeList(search.category ?? ""),
    sort: sortOf(search.sort),
    page: (search.page ?? 1) - 1,
    open: decodeList(search.open ?? ""),
    at: search.at ?? "",
    found: decodeList(search.found ?? ""),
    propose: search.propose ?? "",
  };
}

/** The place's keys with every default left out. */
export function placeSearch(place: AnalysisPlace): AnalysisSearch {
  const search: AnalysisSearch = {};
  if (place.view !== "category") search.view = place.view;
  if (place.q !== "") search.q = place.q;
  if (place.state.length > 0) search.state = encodeList(place.state);
  if (place.category.length > 0) search.category = encodeList(place.category);
  if (place.sort) search.sort = `${place.sort.column}:${place.sort.direction === "descending" ? "desc" : "asc"}`;
  if (place.page > 0) search.page = place.page + 1;
  if (place.open.length > 0) search.open = encodeList(place.open);
  if (place.at !== "") search.at = place.at;
  if (place.found.length > 0) search.found = encodeList(place.found);
  if (place.propose !== "") search.propose = place.propose;
  return search;
}

/** The query string that opens Analysis at `patch` over the initial place: empty for the initial place itself. */
export function analysisQuery(patch: Partial<AnalysisPlace>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(placeSearch({ ...INITIAL_PLACE, ...patch }))) params.set(key, String(value));
  return params.size > 0 ? `?${params}` : "";
}

/** The address with `patch` applied to its place; every other key stays as it is. */
export function patchedSearch(prev: Record<string, unknown>, patch: Partial<AnalysisPlace>): Record<string, unknown> {
  const kept = Object.fromEntries(Object.entries(prev).filter(([key]) => !(PLACE_KEYS as readonly string[]).includes(key)));
  return { ...kept, ...placeSearch({ ...parsePlace(analysisSearch(prev)), ...patch }) };
}
