import type { KeyRecord, KeyRevocationRecord } from "@metacensus/library-api";
import { Button, Chip, counted, longDate, Notice } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";

import { AddKeyDialog, invitePending } from "@/features/add-key";
import { useSelf } from "@/hooks/useGetUserId";
import queryClient from "@/lib/queryClient";
import { accountOf, credentialsQuery, keyCount, keysQuery, revocationsQuery } from "@/lib/keys";
import { KEEP_LIVE, RevokeKey } from "./Revoke";
import { ThisDevice, thisDeviceQuery, Custody, SignedKeys, signedKeysQuery } from "./queries";

/** A record's date, as one wording for a record with none. */
export const recordedDate = (recorded?: string) => (recorded ? longDate(new Date(recorded)) : "Not recorded");

/**
 * A key's revocation, dated by its `recorded`; a live key may be removed only where its id and the revocations are read,
 * and `leavesOne` says its removal would leave the account one live key.
 */
type Ending = { revoked: true; on?: string } | { revoked: false; revocable: boolean; leavesOne: boolean };

/**
 * Each key's ending, by its key id in row order. A live key may be removed only while the account holds more than
 * `KEEP_LIVE` live keys; a key whose id is unread counts as not live, so Remove is never offered on a guess.
 */
export function endings(ids: (string | undefined)[], revocations?: KeyRevocationRecord[]): Ending[] {
  const revoked = new Map<string, string | undefined>();
  for (const revocation of revocations ?? []) for (const id of revocation.keyIds ?? []) revoked.set(id, revocation.recorded);
  const live = ids.filter((id) => id !== undefined && !revoked.has(id)).length;
  return ids.map((id) =>
    id !== undefined && revoked.has(id)
      ? { revoked: true, on: revoked.get(id) }
      : { revoked: false, revocable: !!revocations && id !== undefined && live > KEEP_LIVE, leavesOne: live === KEEP_LIVE + 1 }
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
          {ending.revoked && <Chip family="grey">Removed</Chip>}
          {here && <Chip family="purple">This device</Chip>}
        </div>
        <p className="text-sm text-muted-foreground">
          {ending.revoked && ending.on ? `${made} · Removed ${recordedDate(ending.on)}` : made}
        </p>
      </div>
      {!ending.revoked && ending.revocable && keyId && (
        <RevokeKey
          keyId={keyId}
          leavesOne={ending.leavesOne}
          name={`${kind.toLowerCase()}${recorded ? ` made ${recordedDate(recorded)}` : ""}${here ? " on this device" : ""}`}
        />
      )}
    </li>
  );
}

/**
 * The keys the account holds: the sign-up key, then each listed key. A failed read is not an empty list, nor a failed
 * read of the revocations a list with none removed.
 */
export function KeyList({
  signedUp,
  listed,
  failed,
  device,
  signed,
  revocations,
  revocationsFailed = false,
}: {
  signedUp?: string;
  listed?: KeyRecord[];
  failed: boolean;
  device?: ThisDevice;
  signed?: SignedKeys;
  revocations?: KeyRevocationRecord[];
  revocationsFailed?: boolean;
}) {
  const rows = endings([signed?.ids.signUp, ...(listed ?? []).map((key) => signed?.ids.listed[key.id])], revocations);
  const revoked = rows.filter((row) => row.revoked).length;
  return (
    <>
      <p>
        {failed
          ? "We couldn't check which keys your account holds."
          : !listed
            ? "Checking your keys…"
            : revocationsFailed
              ? `${counted(listed.length + 1, "key")}. We couldn't check which were removed.`
              : `${counted(listed.length + 1, "key")}${revoked ? `, ${revoked} removed` : ""}`}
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

export function Keys() {
  const navigate = useNavigate();
  const search = useSearch({ strict: false });
  // Sign-up lands here asking to add a key, and a tab that showed a link before a reload resumes it.
  const [adding, setAdding] = useState(() => search.addKey === true || invitePending());
  const { data: self } = useSelf();
  const keys = useQuery(keysQuery, queryClient);
  const credentials = useQuery(credentialsQuery, queryClient);
  const { data: device } = useQuery(thisDeviceQuery, queryClient);
  const { data: signed } = useQuery(signedKeysQuery, queryClient);
  const revocations = useQuery(revocationsQuery, queryClient);

  // A read with no handle is an account whose passkeys the store does not hold, and one with a malformed handle a read
  // gone wrong: either way a new key never takes a fresh handle.
  const account = accountOf(credentials.data);
  const unread = keys.isError || credentials.isError || revocations.isError || (credentials.isSuccess && !account);
  // A page that offers Check again makes no claim of the count beside it.
  const alone = !unread && keyCount(credentials) === "one";
  return (
    <section id="keys" aria-labelledby="keys-heading" className="mt-10">
      <h2 id="keys-heading" className="text-2xl font-medium">
        Keys
      </h2>
      {alone && (
        <Notice tone="caution" title="Your account holds one key" className="mt-2">
          If you lose it, you can&apos;t log in. Add a second key to keep your account.
        </Notice>
      )}
      <div className="mt-2">
        <KeyList
          signedUp={self?.recorded}
          listed={keys.data}
          failed={keys.isError}
          device={device}
          signed={signed}
          revocations={revocations.data}
          revocationsFailed={revocations.isError}
        />
      </div>
      {!keys.isPending && !credentials.isPending && !revocations.isPending && (
        <>
          <h3 className="mt-6 text-lg font-medium">{alone ? "Add a second key" : unread ? "Add a key" : "Add another key"}</h3>
          <div className="mt-2">
            {unread ? (
              <Button
                onClick={() => {
                  void keys.refetch();
                  void credentials.refetch();
                  void revocations.refetch();
                }}
              >
                Check again
              </Button>
            ) : (
              <Button onClick={() => setAdding(true)}>Add a key</Button>
            )}
          </div>
          {adding && !unread && (
            <AddKeyDialog
              account={account}
              backup={alone}
              onClose={() => {
                setAdding(false);
                if (search.addKey) void navigate({ to: ".", search: (prev) => ({ ...prev, addKey: undefined }), hash: "keys", replace: true });
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
