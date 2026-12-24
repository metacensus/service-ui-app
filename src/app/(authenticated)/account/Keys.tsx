import type { KeyRecord } from "@metacensus/library-api";
import { Chip, counted, longDate } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { useSelf } from "@/hooks/useGetUserId";
import { getPasskey, passkeyKeyId } from "@/lib/passkey";
import { accountKeyId } from "@/lib/passkeyLogin";
import queryClient from "@/lib/queryClient";
import { RETURN_PARAM, returnPath } from "@/lib/returnPath";
import { keysQuery } from "@/lib/keys";
import { AddKey } from "./AddKey";

/** The key this session signs with, as the list names it: the sign-up key, or a listed key by its public key. */
type ThisDevice = { signUp: boolean; publicKey: string } | null;

const thisDeviceQuery = {
  queryKey: ["this-device-key"],
  queryFn: async (): Promise<ThisDevice> => {
    const passkey = await getPasskey();
    if (!passkey) return null;
    return { publicKey: passkey.publicKey, signUp: (await passkeyKeyId(passkey)) === (await accountKeyId()) };
  },
  staleTime: Infinity,
};

const date = (recorded?: string) => (recorded ? longDate(new Date(recorded)) : "date not recorded");

function Row({ label, recorded, here }: { label: string; recorded?: string; here: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border py-2">
      <span className="font-medium">{label}</span>
      <span>{date(recorded)}</span>
      {here && <Chip family="purple">This device</Chip>}
    </li>
  );
}

/**
 * The keys the account holds: the one it signed up with, dated by the account's
 * `recorded`, then each listed key. `listed` is undefined while it loads and
 * `failed` when it could not be read, which is not the same as holding none.
 */
export function KeyList({
  signedUp,
  listed,
  failed,
  device,
}: {
  signedUp?: string;
  listed?: KeyRecord[];
  failed: boolean;
  device?: ThisDevice;
}) {
  return (
    <>
      <p>
        {failed ? "We couldn't check which keys your account holds." : listed ? counted(listed.length + 1, "key") : "Checking your keys…"}
      </p>
      <ul className="mt-2">
        <Row label="Signed up with" recorded={signedUp} here={device?.signUp === true} />
        {listed?.map((key) => (
          <Row key={key.id} label="Added" recorded={key.recorded} here={device?.publicKey === key.publicKey && !device.signUp} />
        ))}
      </ul>
    </>
  );
}

/** The one-key caution, or the way to add one beyond two. */
export const oneKey = "Your account holds one key. If the device holding it is lost, so is the account.";

/**
 * Whether a read of the keys is one that sent the account here to add one: an empty list, or a failed read when the
 * gate carried a return path. A member who opened the page and met a failed read stays when it succeeds.
 */
export const sentToAdd = (keys: { data?: unknown[]; isError: boolean }, carriesReturn: boolean): boolean =>
  keys.data?.length === 0 || (keys.isError && carriesReturn);

export function Keys() {
  const router = useRouter();
  const redirect = useSearch({ strict: false })[RETURN_PARAM];
  const returnTo = returnPath(redirect);
  const carriesReturn = typeof redirect === "string";
  const { data: self } = useSelf();
  const keys = useQuery(keysQuery, queryClient);
  const { data: device } = useQuery(thisDeviceQuery, queryClient);
  // An account sent here with no listed key goes on to where it was going once one is listed.
  const sentHere = useRef(false);
  useEffect(() => {
    if (sentToAdd(keys, carriesReturn)) sentHere.current = true;
    else if (keys.data && sentHere.current) router.history.push(returnTo);
  }, [keys.data, keys.isError, router, returnTo, carriesReturn]);

  const unread = keys.isError;
  const alone = keys.data?.length === 0;
  return (
    <section id="keys" aria-labelledby="keys-heading" className="mt-10">
      <h2 id="keys-heading" className="text-2xl font-medium">
        Keys
      </h2>
      {alone && <p className="mt-2 font-medium">{oneKey}</p>}
      <div className="mt-2">
        <KeyList signedUp={self?.recorded} listed={keys.data} failed={unread} device={device} />
      </div>
      {!keys.isPending && (
        <>
          <h3 className="mt-6 text-lg font-medium">{alone ? "Add a second key" : unread ? "Add a key" : "Add another key"}</h3>
          <AddKey unread={unread} onRetry={() => void keys.refetch()} />
        </>
      )}
    </section>
  );
}
