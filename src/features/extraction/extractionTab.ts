/** The Extraction tabs in the order they read, with the path segment each opens under `/topic-review`. */
export const EXTRACTION_TABS = [
  { key: "review", label: "Review", segment: "" },
  { key: "results", label: "Results", segment: "results" },
  { key: "data", label: "Data", segment: "data" },
  { key: "schema", label: "Schema", segment: "schema" },
] as const;

export type ExtractionTab = (typeof EXTRACTION_TABS)[number]["key"];

const tabKey = (topicId: string) => `metacensus:extraction-tab:${topicId}`;

const segmentOf = (tab: ExtractionTab) => EXTRACTION_TABS.find((entry) => entry.key === tab)!.segment;

export function parseExtractionTab(value: unknown): ExtractionTab | null {
  return EXTRACTION_TABS.find((entry) => entry.key === value)?.key ?? null;
}

/** The path of an Extraction tab; Review, the entry, by default. */
export function extractionTabPath(topicId: string, tab: ExtractionTab = "review"): string {
  const segment = segmentOf(tab);
  return `/topics/${topicId}/topic-review${segment && `/${segment}`}`;
}

/** The tab a path is under: the unit pages belong to Review. Null outside Extraction. */
export function tabOfPath(pathname: string, topicId: string): ExtractionTab | null {
  const base = extractionTabPath(topicId);
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return null;
  const found = EXTRACTION_TABS.find(({ segment }) => segment && (pathname === `${base}/${segment}` || pathname.startsWith(`${base}/${segment}/`)));
  return found?.key ?? "review";
}

const browserStorage = () => window.localStorage;

/** The tab the member used last on the topic; Review when none is kept or storage fails. The getter is called inside the `try`, since a browser can throw on touching `localStorage`. */
export function readExtractionTab(topicId: string, storage: () => Pick<Storage, "getItem"> = browserStorage): ExtractionTab {
  try {
    return parseExtractionTab(storage().getItem(tabKey(topicId))) ?? "review";
  } catch {
    return "review";
  }
}

export function writeExtractionTab(topicId: string, tab: ExtractionTab, storage: () => Pick<Storage, "setItem"> = browserStorage): void {
  try {
    storage().setItem(tabKey(topicId), tab);
  } catch {
    // Without storage the entry opens Review.
  }
}
