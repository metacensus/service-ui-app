import { registrationsQuery, fingerprintQuery, protocolQuery } from "./queries";
import { ApiError, type Protocol } from "@metacensus/library-api";
import { leaf } from "@metacensus/library-api/signing";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient, isUnserved } from "@/lib/apiClient";

export const useRegistrations = (topicId: string, protocolId: string) =>
  useQuery(registrationsQuery(topicId, protocolId));

export const useFingerprint = (protocol: Protocol) => useQuery(fingerprintQuery(protocol));

/** The protocol was saved again since the page read it, so the press signed nothing. */
export class ProtocolChanged extends Error {
  constructor() {
    super("The protocol changed since it was read.");
  }
}

/**
 * Registers `topicId`'s protocol as the server holds it now. The press reads the protocol again and signs that answer's
 * fingerprint, so the member signs the server's draft and never the page's; when it is no longer the `shown` one,
 * the newer draft replaces the page's and nothing is signed.
 */
export function useRegister(topicId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ shown }: { shown: string }) => {
      const current = await apiClient.unsigned.getProtocol({ topicId });
      const sha = await leaf(current as unknown as Record<string, unknown>);
      if (sha !== shown) {
        client.setQueryData(protocolQuery(topicId).queryKey, current);
        throw new ProtocolChanged();
      }
      return apiClient.createProtocolRegistration({
        topicId,
        protocolId: current.id,
        content: { topicId, protocolId: current.id, protocolSha256: sha },
      });
    },
    onSettled: (_answer, error) =>
      // A 422 means the draft was saved again between the read and the write: read both again.
      client.invalidateQueries({
        queryKey: error instanceof ApiError && error.status === 422 ? protocolQuery(topicId).queryKey : [...protocolQuery(topicId).queryKey, "registrations"],
      }),
  });
}

/** Why a registration failed, in words. */
export function registerError(error: unknown): string {
  if (error instanceof ProtocolChanged)
    return "Someone saved the protocol since you read it. Its latest draft is shown; check it, then register it.";
  if (isUnserved(error)) return "Registering protocols is not available yet.";
  switch (error instanceof ApiError ? error.status : undefined) {
    case 403:
      return "Only the topic's members can register its protocol.";
    case 404:
      return "This topic or its protocol no longer exists.";
    case 409:
      return "This version is already registered.";
    case 422:
      return "The protocol changed as you registered it. Its latest draft is shown; register again.";
  }
  return "Try again.";
}
