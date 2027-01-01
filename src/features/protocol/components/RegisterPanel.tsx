import type { ProtocolRegistrationSigned } from "@metacensus/library-api";
import { Button, ErrorState, LoadingState, SignedRecordMark, StatusChip, StatusLine } from "@metacensus/library-ui";
import { useId } from "react";

import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useUsers } from "@/features/members";
import { useCanSign } from "@/hooks/useCanSign";
import { taggedName } from "@/lib/accountTag";
import { isUnserved } from "@/lib/failure";
import { formatDateTime } from "@/lib/date";
import { ProtocolChanged, registerError, useFingerprint, useRegister, useRegistrations } from "../data/registrations";
import type { Protocol } from "../model/protocol";
import {
  type ListState,
  newestFirst,
  registerBlock,
  shortFingerprint,
  standing,
  statusOf,
} from "../model/registration";
import { NotAvailable } from "./NotAvailable";

const at = (iso: string | undefined) => (iso ? ` ${formatDateTime(iso)}` : "");

/** The saved draft against the standing registration, in words. */
function Status({ shown, current }: { shown: string; current: ProtocolRegistrationSigned | undefined }) {
  const status = statusOf(shown, current);
  return (
    <p className="font-semibold">
      {status.kind === "matches"
        ? `Registered${at(status.at)} · matches the draft`
        : status.kind === "edited"
          ? `Draft · edited since${at(status.at)}`
          : "Draft · not registered yet"}
    </p>
  );
}

function Registration({ registration, stands, name }: { registration: ProtocolRegistrationSigned; stands: boolean; name: string }) {
  return (
    <li className="flex flex-col gap-2 border-t border-border pt-3">
      {stands && (
        <span>
          <StatusChip tone="positive">Standing</StatusChip>
        </span>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Registered</dt>
        <dd>{registration.recorded ? formatDateTime(registration.recorded) : "—"}</dd>
        <dt className="text-muted-foreground">By</dt>
        <dd className="break-words">
          {name}
          <SignedRecordMark record={registration} readAs="metacensus.v1.ProtocolRegistration" className="ms-1.5" />
        </dd>
        <dt className="text-muted-foreground">Fingerprint</dt>
        <dd>
          {registration.removal ? (
            "Removed"
          ) : (
            <>
              <code className="font-mono text-xs">{shortFingerprint(registration.content?.protocolSha256 ?? "")}</code>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs">Full fingerprint</summary>
                <code className="block break-all font-mono text-xs">{registration.content?.protocolSha256 ?? ""}</code>
              </details>
            </>
          )}
        </dd>
      </dl>
    </li>
  );
}

/**
 * A protocol's registration: the saved draft's status against the standing registration, Register this version
 * for a member, and every registration, newest first. `protocol` is the draft as the API answered it.
 */
export function RegisterPanel({
  topicId,
  protocol,
  member,
  dirty,
}: {
  topicId: string;
  protocol: Protocol;
  member: boolean;
  dirty: boolean;
}) {
  const listHeading = useId();
  const reasonId = useId();
  const canSign = useCanSign();
  const list = useRegistrations(topicId, protocol.id);
  const fingerprint = useFingerprint(protocol);
  const register = useRegister(topicId);
  const users = useUsers();
  const names = new Map((users.data ?? []).map((user) => [user.id, user.name]));

  const registrations = list.data ?? [];
  const current = standing(registrations);
  const shown = fingerprint.data;
  const listState: ListState = list.isPending ? "pending" : isUnserved(list.error) ? "unserved" : list.isError ? "error" : "read";
  const reason = registerBlock({ list: listState, dirty, shown, standingSha: current?.content?.protocolSha256 });
  const matches = shown !== undefined && listState === "read" && statusOf(shown, current).kind === "matches";

  const outcome = register.isError && !isChoice(register.error)
    ? (["failed", `${saveFailure(register.error, "the registration", { detail: registerError(register.error) })}${register.error instanceof ProtocolChanged ? "" : " Press Register this version to try again."}`] as const)
    : register.isSuccess && matches
      ? (["done", "Registered. Your registration stands."] as const)
      : undefined;

  return (
    <div className="flex flex-col gap-6">
      {listState === "read" && shown !== undefined && <Status shown={shown} current={current} />}
      {member && (
        <div className="flex flex-col gap-2">
          <div className={signRow}>
            <div>
              <Button
                disabled={reason !== undefined}
                aria-describedby={reason ? reasonId : undefined}
                {...signsProps(canSign, () => shown && register.mutate({ shown }), {
                  busy: register.isPending,
                  signing: "the registration",
                })}
              >
                Register this version
              </Button>
            </div>
            <SignPrompt
              signing="the registration"
              pending={register.isPending}
              error={isChoice(register.error) ? register.error : undefined}
              preparing="Checking the draft…"
              choice="Not signed. Nothing was registered."
            />
          </div>
          {reason && (
            <p id={reasonId} className="text-sm text-muted-foreground">
              {reason}
            </p>
          )}
          {outcome && <StatusLine state={outcome[0]}>{outcome[1]}</StatusLine>}
        </div>
      )}
      <section aria-labelledby={listHeading} className="flex flex-col gap-3">
        <h3 id={listHeading} className="text-lg font-semibold">
          Registrations
        </h3>
        <LoadingState label="Loading the registrations" loading={listState === "pending" || list.isFetching}>
          {listState !== "pending" &&
            (listState === "unserved" ? (
              <NotAvailable subject="Registrations" onRetry={() => void list.refetch()} />
            ) : listState === "error" ? (
              <ErrorState onRetry={() => void list.refetch()}>The registrations could not be loaded.</ErrorState>
            ) : registrations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one has registered this protocol yet.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {newestFirst(registrations).map((registration) => (
                  <Registration
                    key={registration.id}
                    registration={registration}
                    stands={registration === current}
                    name={taggedName(names.get(registration.authorId) ?? "", registration.authorId)}
                  />
                ))}
              </ol>
            ))}
        </LoadingState>
      </section>
    </div>
  );
}
