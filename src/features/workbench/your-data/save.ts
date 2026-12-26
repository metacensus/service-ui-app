import type { AnalysisFilter } from "@metacensus/library-api";
import { changedBy } from "./model";

/** What an editor of a clause or filter says about saving: Done is its one act that writes. Escape, choosing another part, a
 *  lost read and leaving the page each drop the working filter. */
export const SAVE_RULE = "Done saves · Escape or choosing another part discards";

/** What Done writes: the working filter, when it differs from the one the editor opened on and holds a value; otherwise
 *  nothing. */
export const savedBy = (opened: AnalysisFilter | undefined, working: AnalysisFilter | undefined): AnalysisFilter | undefined =>
  working && working.values.length > 0 && changedBy(opened, working) ? working : undefined;
