import { ApiError, encodeBase64, type DeviceLink } from "@metacensus/library-api";
import { decodePublicKey, keyId } from "@metacensus/library-api/signing";

import { canSignQuery } from "@/hooks/useCanSign";
import { apiClient } from "@/lib/apiClient";
import { type Passkey, registerPasskey } from "@/lib/passkey";
import { logInWithPasskey } from "@/lib/passkeyLogin";
import { signWith } from "@/lib/passkeySigner";
import queryClient from "@/lib/queryClient";
import { keysQuery } from "@/lib/keys";

/** The new device: a passkey from any authenticator, held unstored, and a link that asks the account to take its key. */
export async function openDeviceLink(pending: { current?: Passkey }, label: string): Promise<DeviceLink> {
  const name = `MetaCensus (${label})`;
  pending.current ??= await registerPasskey({ name, email: name });
  const { publicKey, credentialId } = pending.current;
  return apiClient.unsigned.createDeviceLink({
    publicKey,
    credentialId: encodeBase64(new Uint8Array(credentialId), true),
    deviceLabel: label,
  });
}

/** The signatures "Yes, join" asks for: `proveDevice`'s one, the new key's possession of itself. */
export const JOIN_SIGNATURES = 1;

/** The new device's possession of its key over the key record the claimed account would hold, posted for the approver to copy. A link already Proven passes. */
export async function proveDevice(passkey: Passkey, link: DeviceLink): Promise<void> {
  if (!link.claim) throw new Error("No account has claimed the device.");
  const content = { publicKey: link.publicKey, credentialId: link.credentialId, userId: link.claim.userId };
  const { signature } = await signWith(passkey)(content, "metacensus.v1.Key");
  try {
    await apiClient.unsigned.createDeviceLinkPossession({ deviceLinkId: link.id, assertion: signature.assertion, time: signature.time });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 409)) throw error;
  }
}

/** The approver: this device's key signs `CreateKey` for the link's key, carrying the possession the new device posted. */
export async function approveDevice(link: DeviceLink): Promise<void> {
  const { claim, possession } = link;
  if (!claim || !possession?.assertion || !possession.time) throw new Error("The device has not proved it holds its key.");
  await apiClient.createKey({
    content: { publicKey: link.publicKey, credentialId: link.credentialId, userId: claim.userId },
    possession: {
      keyId: await keyId(await decodePublicKey(link.publicKey)),
      time: possession.time,
      assertion: possession.assertion,
    },
  });
  await queryClient.invalidateQueries({ queryKey: keysQuery.queryKey, refetchType: "all" });
  await queryClient.invalidateQueries({ queryKey: canSignQuery.queryKey });
}

/** The new device, once approved: logs in with its new key over a challenge held before the press, which stores the key, and leaves the session's reads fresh. */
export async function signInWithNewKey(challenge: Uint8Array<ArrayBuffer>, passkey: Passkey): Promise<void> {
  await logInWithPasskey(challenge, { linking: passkey.credentialId });
  queryClient.clear();
  queryClient.setQueryData(canSignQuery.queryKey, true);
}
