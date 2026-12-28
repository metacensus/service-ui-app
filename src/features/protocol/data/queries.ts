import { ApiError, type Protocol } from "@metacensus/library-api";
import { canonicalize, leaf } from "@metacensus/library-api/signing";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { apiClient, isUnserved } from "@/lib/apiClient";
import { toSections } from "../model/protocol";

const status = (error: unknown) => (error instanceof ApiError ? error.status : undefined);

/** A topic's protocol, or `null` when it has none. */
export const protocolQuery = (topicId: string) =>
  queryOptions({
    queryKey: ["protocol", topicId],
    queryFn: (): Promise<Protocol | null> =>
      apiClient.unsigned.getProtocol({ topicId }).catch((error: unknown) => {
        if (status(error) === 404) return null;
        throw error;
      }),
  });

export const useProtocol = (topicId: string) => useQuery(protocolQuery(topicId));

/** Saves a draft of `topicId`'s protocol: a create when the draft has no id,
 *  else an update. The answer, every id minted, replaces the cached protocol. */
export function useSaveProtocol(topicId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: Protocol) =>
      draft.id === ""
        ? apiClient.unsigned.createProtocol({ topicId, sections: toSections(draft) })
        : apiClient.unsigned.updateProtocol({
            topicId,
            protocolId: draft.id,
            sections: toSections(draft),
          }),
    onSuccess: (saved) => client.setQueryData(protocolQuery(topicId).queryKey, saved),
    // A 409 means someone else created it: read theirs, so Edit is offered.
    onError: (error) =>
      status(error) === 409 &&
      client.invalidateQueries({ queryKey: protocolQuery(topicId).queryKey }),
  });
}

/** Why a save failed, in words. */
export function saveError(error: unknown): string {
  if (isUnserved(error)) return "Saving protocols is not available yet.";
  switch (status(error)) {
    case 409:
      return "Someone else created this topic's protocol first. The one shown is theirs.";
    case 400:
      return "It names a section or element the protocol doesn't hold, or holds an element it can't take. Reopen it and try again.";
    case 403:
      return "Only the topic's members can save its protocol.";
    case 404:
      return "This topic or its protocol no longer exists.";
    case undefined:
      if (error instanceof Error) return error.message;
  }
  return "We couldn't save the protocol. Try again.";
}

/** A protocol's registrations, oldest first; kept under the protocol's key, so reading it again reads them too. */
export const registrationsQuery = (topicId: string, protocolId: string) =>
  queryOptions({
    queryKey: [...protocolQuery(topicId).queryKey, "registrations", protocolId],
    queryFn: () => apiClient.listProtocolRegistrationsSigned({ topicId, protocolId }),
  });

/**
 * The `Leaf` of a protocol exactly as the API answered it, which is what a registration signs.
 * Keyed by the protocol's content, so a save answered with the same `recorded` still reads anew.
 */
export const fingerprintQuery = (protocol: Protocol) =>
  queryOptions({
    queryKey: ["protocol-leaf", canonicalize(protocol)],
    queryFn: () => leaf(protocol as unknown as Record<string, unknown>),
    staleTime: Infinity,
  });
