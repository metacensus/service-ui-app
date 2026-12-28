import { extractionTabPath, type ExtractionTab } from "@/lib/extractionTab";
import { analysisQuery } from "@/features/analysis/model/place";

/** The topic's pages, each written once; every link the dashboard makes to one of them is read from here. `extraction` is the tab Extraction opens on. */
export const pagesOf = (topicId: string, extraction?: ExtractionTab) => {
  const base = `/topics/${topicId}`;
  return {
    papers: `${base}/topic-papers`,
    extraction: extractionTabPath(topicId, extraction),
    review: `${base}/topic-review`,
    analysis: `${base}/topic-analysis`,
    /** Analysis opened on the questions no one holds. */
    unclaimed: `${base}/topic-analysis${analysisQuery({ state: ["unclaimed"] })}`,
    workbench: `${base}/topic-workbench`,
    statements: `${base}/topic-consensus-statements`,
    members: `${base}/topic-members`,
    protocol: `${base}/topic-protocol`,
    /** One paper's page. */
    paper: (paperId: string) => `${base}/topic-papers/${paperId}`,
    /** One evidence question's page. */
    question: (questionId: string) => `${base}/topic-analysis/questions/${questionId}`,
  };
};

export type Pages = ReturnType<typeof pagesOf>;

/** The names of the pages that have no id in their path. */
export type PageName = { [K in keyof Pages]: Pages[K] extends string ? K : never }[keyof Pages];
