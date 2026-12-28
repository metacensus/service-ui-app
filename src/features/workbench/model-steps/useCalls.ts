import { callsQuery } from "./queries";
import { useQuery } from "@tanstack/react-query";
import type { AnalysisCall } from "@metacensus/library-api";

/** The registry once read; empty while it loads or when it fails, which leaves each step reading as its call. */
export const useCalls = (): readonly AnalysisCall[] => useQuery(callsQuery).data ?? [];
