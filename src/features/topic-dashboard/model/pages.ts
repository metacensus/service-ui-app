import { analysisQuery } from "@/features/analysis";

/** The topic's pages, each written once; every link the dashboard makes to one of them is read from here. */
export const pagesOf = (topicId: string) => {
  const base = `/topics/${topicId}`;
  return {
    papers: `${base}/topic-papers`,
    extraction: `${base}/topic-review/schema`,
    review: `${base}/topic-review`,
    analysis: `${base}/topic-analysis`,
    /** Analysis opened on the questions no one holds. */
    unclaimed: `${base}/topic-analysis${analysisQuery({ state: ["unclaimed"] })}`,
    workbench: `${base}/topic-workbench`,
    statements: `${base}/topic-consensus-statements`,
    contributors: `${base}/topic-contributors`,
    details: `${base}/topic-details`,
    /** One paper's page. */
    paper: (paperId: string) => `${base}/topic-papers/${paperId}`,
    /** One evidence question's page. */
    question: (questionId: string) => `${base}/topic-analysis/questions/${questionId}`,
  };
};

export type Pages = ReturnType<typeof pagesOf>;

/** The names of the pages that have no id in their path. */
export type PageName = { [K in keyof Pages]: Pages[K] extends string ? K : never }[keyof Pages];
