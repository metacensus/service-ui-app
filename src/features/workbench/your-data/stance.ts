import { AnalysisFilter_Operator, type AnalysisFilter } from "@metacensus/library-api";
import { refusedOf, type RunData } from "./model";

/** What a value row says of its value: the filter keeps it, or leaves it out. */
export type Stance = "is" | "isNot";

/** The stance of each value a filter holds, in the filter's order. */
export type Stances = ReadonlyMap<string, Stance>;

/** The ids holding `stance`, in order. */
export const idsAt = (stances: Stances, stance: Stance) => [...stances].filter(([, held]) => held === stance).map(([id]) => id);

/** `In` reads every value as "is"; any other operator, an unset one included, reads every value as "is not", as the rows it
 *  drops do. */
export const stancesOf = (filter: AnalysisFilter | undefined): Stances =>
  new Map((filter?.values ?? []).map((id): [string, Stance] => [id, filter!.operator === AnalysisFilter_Operator.In ? "is" : "isNot"]));

/** The filter the stances save: `In` the "is" values when any is set, else `NotIn` the "is not" values, else none. The
 *  "is not" values beside an "is" one are ignored, since `In` already leaves them out. */
export const filterOf = (field: string, stances: Stances): AnalysisFilter | undefined => {
  const is = idsAt(stances, "is");
  if (is.length > 0) return { field, operator: AnalysisFilter_Operator.In, values: is, acts: [] };
  const isNot = idsAt(stances, "isNot");
  return isNot.length > 0 ? { field, operator: AnalysisFilter_Operator.NotIn, values: isNot, acts: [] } : undefined;
};

/** The stances with `id` set to `stance`, or cleared for none. Setting a current value drops each value the API refuses,
 *  which it replaces. */
export const setStance = (data: RunData | undefined, field: string, stances: Stances, id: string, stance: Stance | undefined): Stances => {
  const next = new Map(stances);
  if (stance === undefined) {
    next.delete(id);
    return next;
  }
  for (const { id: refused } of refusedOf(data, { field, operator: AnalysisFilter_Operator.In, values: [...stances.keys()], acts: [] })) next.delete(refused);
  return next.set(id, stance);
};

/** The rule the editor's foot states, from the labels of the "is" and the "is not" values. */
export const ruleText = (is: string[], isNot: string[]): string => {
  if (is.length === 0 && isNot.length === 0) return "";
  if (is.length === 0) return `Leaves out rows where the value is ${isNot.join(", ")}.`;
  const keeps = `Keeps rows where the value is ${is.join(", ")}.`;
  return isNot.length === 0 ? keeps : `${keeps} ${isNot.join(", ")} ${isNot.length === 1 ? "is" : "are"} ignored while any value is set to is.`;
};
