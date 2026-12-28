export const RUN_PARAM = "run";

export const SORT_PARAM = "sort";

export type TitleSort = "ascending" | "descending";

/** The search a link carries to keep the chosen run, empty for the newest sealed run, and the order of the results index's titles. */
export const runSearch = (runId?: string, sort?: TitleSort) => {
  const params = new URLSearchParams();
  if (runId) params.set(RUN_PARAM, runId);
  if (sort) params.set(SORT_PARAM, sort);
  return params.size > 0 ? `?${params}` : "";
};
