import { readExtractionTab, tabOfPath, type ExtractionTab } from "./extractionTab";
import { useResultsPapers } from "./runQueries";

/** The tab a link into Extraction opens: the one `pathname` is under, else the one kept for the topic;
 *  Review where that is Results and the selected run has none. Results are read only then. */
export function useExtractionTab(topicId: string, pathname?: string): ExtractionTab {
  // Inside Extraction the path names the tab just chosen, before its storage is written.
  const used = (pathname && tabOfPath(pathname, topicId)) || readExtractionTab(topicId);
  const hasResults = (useResultsPapers(topicId, used === "results").data?.length ?? 0) > 0;
  return used === "results" && !hasResults ? "review" : used;
}
