import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { sandboxOf, type Sandbox } from "../entry/model";
import { analysesQuery } from "../entry/queries";
import { sandboxInView } from "../shell/sandbox";
import { specQuery } from "../spec/queries";

/** The exploration's sandbox as the chat's chip shows it: its spec's, else
 *  its latest analysis's, else the address's. Outside a router the address
 *  names none. */
export function useSandbox(topicId: string, analysisSpecId: string): Sandbox | undefined {
  const router = useRouter({ warn: false });
  const spec = useQuery(specQuery(topicId, analysisSpecId));
  const analyses = useQuery(analysesQuery(topicId));
  const address = sandboxOf((router?.state.location.search as { sandbox?: unknown } | undefined)?.sandbox);
  return sandboxInView(spec.data?.sandbox, analyses.data ?? [], analysisSpecId, address);
}
