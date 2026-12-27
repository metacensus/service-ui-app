import type { KeyRecord, KeyRevocationRecord } from "@metacensus/library-api";
import { decodeBase64 } from "@metacensus/library-api";
import { decodePublicKey, FLAG_BE, FLAG_BS, keyId } from "@metacensus/library-api/signing";
import { Chip, counted, longDate } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { sessionKeyQuery } from "@/components/shared/SignedWrite";
import { isSignUpKey } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { RETURN_PARAM, returnPath } from "@/lib/returnPath";
import { accountOf, credentialsQuery, keysQuery, revocationsQuery } from "@/lib/keys";
import { AddKey } from "./AddKey";
import { KEEP_LIVE, RevokeKey } from "./Revoke";

type ThisDevice = { signUp: boolean; publicKey: string } | null;

const thisDeviceQuery = {
  queryKey: ["this-device-key"],
  queryFn: async (): Promise<ThisDevice> => {
    const passkey = await queryClient.ensureQueryData(sessionKeyQuery);
    return passkey ? { publicKey: passkey.publicKey, signUp: await isSignUpKey(passkey) } : null;
  },
  staleTime: Infinity,
};

/** A record's date, as one wording for a record with none. */
export const recordedDate = (recorded?: string) => (recorded ? longDate(new Date(recorded)) : "Not recorded");

type Custody = "Synced" | "Not yet synced" | "One device only";

/** The flags are those at signing time: a key's backup state can change afterwards. */
export function custodyOf(authenticatorData: string): Custody | undefined {
  const bytes = decodeBase64(authenticatorData, true);
  if (bytes.length < 33) return undefined;
  const flags = bytes[32];
  if (!(flags & FLAG_BE)) return "One device only";
  return flags & FLAG_BS ? "Synced" : "Not yet synced";
}

interface SignedKeys {
  /** The key id each signature names, `Signature.key_id`: the sign-up key's, and each listed key's by its record id. */
  ids: { signUp?: string; listed: Record<string, string> };
  custody: { signUp?: Custody; listed: Record<string, Custody> };
}

/** A listed record's `userSignature` is its voucher's, so an added key's custody is known only where it vouched for a later key. */
export async function readSignedKeys(): Promise<SignedKeys> {
  const [self, signed] = await Promise.all([apiClient.getSelfSigned({}), apiClient.listKeysSigned({})]);
  const newest = new Map<string, { at: number; custody: Custody }>();
  for (const signature of [self.userSignature, ...signed.map((key) => key.userSignature)]) {
    if (!signature?.assertion) continue;
    const custody = custodyOf(signature.assertion.authenticatorData);
    const at = Date.parse(signature.time ?? "") || 0;
    if (custody && at >= (newest.get(signature.keyId)?.at ?? -1)) newest.set(signature.keyId, { at, custody });
  }
  const ids: Record<string, string> = {};
  const listed: Record<string, Custody> = {};
  for (const key of signed) {
    if (!key.content) continue;
    try {
      ids[key.id] = await keyId(await decodePublicKey(key.content.publicKey));
    } catch {
      // A record that will not decode loses only its own id and custody.
      continue;
    }
    const custody = newest.get(ids[key.id])?.custody;
    if (custody) listed[key.id] = custody;
  }
  const selfKey = self.userSignature?.keyId;
  return { ids: { signUp: selfKey, listed: ids }, custody: { signUp: selfKey ? newest.get(selfKey)?.custody : undefined, listed } };
}

// Under `["keys"]` so the invalidations of `keysQuery` reach it.
export const signedKeysQuery = { queryKey: [...keysQuery.queryKey, "signed"], queryFn: readSignedKeys };

/** A key's revocation, dated by its `recorded`; a live key may be revoked only where its id and the revocations are read. */
type Ending = { revoked: true; on?: string } | { revoked: false; revocable: boolean };

/**
 * Each key's ending, by its key id in row order. A live key may be revoked only while the account holds more than
 * `KEEP_LIVE` live keys; a key whose id is unread counts as not live, so Revoke is never offered on a guess.
 */
export function endings(ids: (string | undefined)[], revocations?: KeyRevocationRecord[]): Ending[] {
  const revoked = new Map<string, string | undefined>();
  for (const revocation of revocations ?? []) for (const id of revocation.keyIds ?? []) revoked.set(id, revocation.recorded);
  const live = ids.filter((id) => id !== undefined && !revoked.has(id)).length;
  return ids.map((id) =>
    id !== undefined && revoked.has(id)
      ? { revoked: true, on: revoked.get(id) }
      : { revoked: false, revocable: !!revocations && id !== undefined && live > KEEP_LIVE }
  );
}

type RowProps = { kind: string; custody?: Custody; recorded?: string; here: boolean; keyId?: string; ending: Ending };

function Row({ kind, custody, recorded, here, keyId, ending }: RowProps) {
  const made = recorded ? `Made ${recordedDate(recorded)}` : recordedDate();
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-2">
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">{kind}</span>
          {custody && <span>{custody}</span>}
          {ending.revoked && <Chip family="grey">Revoked</Chip>}
          {here && <Chip family="purple">This device</Chip>}
        </div>
        <p className="text-sm text-muted-foreground">
          {ending.revoked && ending.on ? `${made} · Revoked ${recordedDate(ending.on)}` : made}
        </p>
      </div>
      {!ending.revoked && ending.revocable && keyId && (
        <RevokeKey
          keyId={keyId}
          name={`${kind.toLowerCase()}${recorded ? ` made ${recordedDate(recorded)}` : ""}${here ? " on this device" : ""}`}
        />
      )}
    </li>
  );
}

/** The keys the account holds: the sign-up key, then each listed key. A failed read is not an empty list. */
export function KeyList({
  signedUp,
  listed,
  failed,
  device,
  signed,
  revocations,
}: {
  signedUp?: string;
  listed?: KeyRecord[];
  failed: boolean;
  device?: ThisDevice;
  signed?: SignedKeys;
  revocations?: KeyRevocationRecord[];
}) {
  const rows = endings([signed?.ids.signUp, ...(listed ?? []).map((key) => signed?.ids.listed[key.id])], revocations);
  const revoked = rows.filter((row) => row.revoked).length;
  return (
    <>
      <p>
        {failed
          ? "We couldn't check which keys your account holds."
          : listed
            ? `${counted(listed.length + 1, "key")}${revoked ? `, ${revoked} revoked` : ""}`
            : "Checking your keys…"}
      </p>
      <ul className="mt-2">
        <Row
          kind="Sign-up passkey"
          custody={signed?.custody.signUp}
          recorded={signedUp}
          here={device?.signUp === true}
          keyId={signed?.ids.signUp}
          ending={rows[0]!}
        />
        {listed?.map((key, index) => (
          <Row
            key={key.id}
            kind="Added passkey"
            custody={signed?.custody.listed[key.id]}
            recorded={key.recorded}
            here={device?.publicKey === key.publicKey}
            keyId={signed?.ids.listed[key.id]}
            ending={rows[index + 1]!}
          />
        ))}
      </ul>
    </>
  );
}

const oneKey = "Your account holds one key. If the device holding it is lost, so is the account.";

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
  const credentials = useQuery(credentialsQuery, queryClient);
  const { data: device } = useQuery(thisDeviceQuery, queryClient);
  const { data: signed } = useQuery(signedKeysQuery, queryClient);
  const { data: revocations } = useQuery(revocationsQuery, queryClient);
  const sentHere = useRef(false);
  useEffect(() => {
    if (sentToAdd(keys, carriesReturn)) sentHere.current = true;
    else if (keys.data && sentHere.current) router.history.push(returnTo);
  }, [keys.data, keys.isError, router, returnTo, carriesReturn]);

  // A read with no handle is an account whose passkeys the store does not hold, and one with a malformed handle a read
  // gone wrong: either way a new key never takes a fresh handle.
  const account = accountOf(credentials.data);
  const unread = keys.isError || credentials.isError || (credentials.isSuccess && !account);
  const alone = keys.data?.length === 0;
  return (
    <section id="keys" aria-labelledby="keys-heading" className="mt-10">
      <h2 id="keys-heading" className="text-2xl font-medium">
        Keys
      </h2>
      {alone && <p className="mt-2 font-medium">{oneKey}</p>}
      <div className="mt-2">
        <KeyList
          signedUp={self?.recorded}
          listed={keys.data}
          failed={keys.isError}
          device={device}
          signed={signed}
          revocations={revocations}
        />
      </div>
      {!keys.isPending && (
        <>
          <h3 className="mt-6 text-lg font-medium">{alone ? "Add a second key" : unread ? "Add a key" : "Add another key"}</h3>
          <AddKey
            account={account}
            unread={unread}
            onRetry={() => {
              void keys.refetch();
              void credentials.refetch();
            }}
          />
        </>
      )}
    </section>
  );
}
