import { decodeBase64 } from "@metacensus/library-api";

/** Whether `handle` is base64url of 1 to 64 bytes, as `SignUpRequest.user_handle` is, so a passkey can be created under it. */
export function isUserHandle(handle: string): boolean {
  try {
    const { length } = decodeBase64(handle, true);
    return length >= 1 && length <= 64;
  } catch {
    return false;
  }
}
