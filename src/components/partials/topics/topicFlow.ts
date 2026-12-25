import { extractionTabPath, type ExtractionTab } from "@/features/extraction";

export type TopicFlowStage = {
  name: string;
  href: string;
  /** Path prefixes that mark this stage active; defaults to `href`. */
  activePrefixes?: string[];
  /** The address's query, when the stage reopens where it was left. */
  search?: Record<string, string | number>;
};

export type StageSearch = NonNullable<TopicFlowStage["search"]>;

const listKey = (topicId: string) => `analysis-list:${topicId}`;

/** The Analysis list address this tab last used for the topic, as its query; empty when none is kept or storage fails. */
export function readAnalysisList(topicId: string): StageSearch {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(listKey(topicId)) ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, v]) => typeof v === "string" || typeof v === "number")
    );
  } catch {
    return {};
  }
}

/** Keeps the Analysis list's query for the topic; storage that fails keeps nothing. */
export function writeAnalysisList(topicId: string, search: StageSearch): void {
  try {
    if (Object.keys(search).length === 0) window.sessionStorage.removeItem(listKey(topicId));
    else window.sessionStorage.setItem(listKey(topicId), JSON.stringify(search));
  } catch {
    // Without storage the link opens the bare address.
  }
}

export type TopicFlowState = "past" | "current" | "future";

/** The topic's stages in the order work moves through them. The dashboard is
 *  the overview of all of them, so it sits outside the flow. `run`, the run the
 *  address names, rides to the stages that read it, over the stored list's.
 *  `extraction`, the tab last used there, is where the Extraction stage opens. */
export function topicFlowStages(
  topicId: string,
  analysis: StageSearch = {},
  run?: string,
  extraction?: ExtractionTab
): TopicFlowStage[] {
  const base = `/topics/${topicId}`;
  const kept = run ? { ...analysis, run } : analysis;
  return [
    { name: "Papers", href: `${base}/topic-papers` },
    {
      name: "Extraction",
      href: extraction ? extractionTabPath(topicId, extraction) : `${base}/topic-review/schema`,
      activePrefixes: [`${base}/topic-review`],
      search: run ? { run } : undefined,
    },
    {
      name: "Analysis",
      href: `${base}/topic-analysis`,
      search: Object.keys(kept).length > 0 ? kept : undefined,
    },
    { name: "Workbench", href: `${base}/topic-workbench` },
    { name: "Statements", href: `${base}/topic-consensus-statements` },
  ];
}

const matches = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Index of the stage the pathname is in, or -1 (e.g. on the dashboard). */
export function activeStageIndex(
  stages: readonly TopicFlowStage[],
  pathname: string
): number {
  return stages.findIndex((stage) =>
    (stage.activePrefixes ?? [stage.href]).some((prefix) =>
      matches(pathname, prefix)
    )
  );
}

/** Stages before the current one read as passed, after it as ahead. With no
 *  current stage every stage is ahead. */
export function stageState(index: number, activeIndex: number): TopicFlowState {
  if (activeIndex < 0 || index > activeIndex) return "future";
  return index < activeIndex ? "past" : "current";
}
