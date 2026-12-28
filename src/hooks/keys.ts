import { keysQuery } from "@/lib/keys";
import { getPasskey, type Passkey, passkeyKeyId } from "@/lib/passkey";
import { accountKeyId } from "@/lib/passkeyLogin";
import queryClient from "@/lib/queryClient";
import { queryOptions } from "@tanstack/react-query";

/** Whether `passkey` is the key the account signed up with, which `ListKeys` does not list. */
export async function isSignUpKey(passkey: Passkey): Promise<boolean> {
  return (await passkeyKeyId(passkey)) === (await accountKeyId());
}

/** Which of the account's keys `passkey` is: the one it signed up with, a listed one, or neither. */
export async function keyHeld(passkey: Passkey): Promise<"signUp" | "listed" | undefined> {
  if (await isSignUpKey(passkey)) return "signUp";
  const listed = await queryClient.ensureQueryData(keysQuery);
  return listed.some((key) => key.publicKey === passkey.publicKey) ? "listed" : undefined;
}

/**
 * Whether this session holds a key the signed-in account holds.
 * Sign-up and log-in clear the cache, a write the API rejects reads it again,
 * and so does a return to the window, which sees another tab's sign-up.
 */
export const canSignQuery = queryOptions({
  queryKey: ["can-sign"],
  queryFn: async (): Promise<boolean> => {
    const passkey = await getPasskey();
    return passkey ? (await keyHeld(passkey)) !== undefined : false;
  },
  staleTime: Infinity,
  refetchOnWindowFocus: "always",
});

/** The key the session signs with, read for whether another device holds it; log-in and sign-up store it, then clear the cache. */
export const sessionKeyQuery = queryOptions({
  queryKey: ["session-key"],
  queryFn: async () => (await getPasskey()) ?? null,
  staleTime: Infinity,
});
