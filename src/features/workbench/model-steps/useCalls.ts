import { useQuery } from "@tanstack/react-query";
import type { AnalysisCall } from "@metacensus/library-api";
import { callsQuery } from "./queries";

/** The registry once read; empty while it loads or when it fails, which leaves each step reading as its call. */
export const useCalls = (): readonly AnalysisCall[] => useQuery(callsQuery).data ?? [];
