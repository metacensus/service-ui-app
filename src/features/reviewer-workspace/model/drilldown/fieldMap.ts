// One topic's result fields by name, read by the Workbench's previews. Data reads none of them: it reads every run through its own schema (`shape.ts`).

/** A finding's reported result. */
export const RESULT_FIELDS = {
  measureType: "effect_size_type",
  estimate: "effect_size",
  ciLower: "effect_size_ci_lower",
  ciUpper: "effect_size_ci_upper",
  pValue: "p_value",
  estimatePrinted: "effect_estimate_as_printed_raw",
  events: "n_events",
  total: "n_total",
  denominator: "denominator_type",
  countPrinted: "count_as_printed_raw",
  diagnostic: [
    "sensitivity",
    "specificity",
    "positive_predictive_value",
    "negative_predictive_value",
  ],
} as const;

/**
 * Interval label. schema_summary describes effect_size_ci_lower/upper as "the
 * printed 95% CI as printed", except on bayesian rows where it carries the
 * printed HPD credible interval — so the label follows the measure type and no
 * confidence level is invented anywhere else.
 */
export function intervalLabel(measureType: unknown): string {
  return measureType === "bayesian_posterior_odds_ratio"
    ? "HPD interval"
    : "95% CI";
}
