import { ApiError } from "@metacensus/library-api";
import { Button, Dialog, Notice, StatusLine } from "@metacensus/library-ui";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";

import { useLogOut } from "@/components/Navbar";
import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient, rateLimitMessage } from "@/lib/apiClient";
import { revocationsQuery } from "@/lib/keys";
import { failureText } from "@/lib/failure";
import queryClient from "@/lib/queryClient";
import { LOGIN_PATH } from "@/lib/session";

/** The fewest live keys a removal leaves: Remove shows only while the account holds more. */
export const KEEP_LIVE = 1;

/** What a refused or failed removal says. */
export function revokeFailure(error: unknown): string {
  const said = failureText(
    error,
    {
      429: rateLimitMessage(error, "remove a passkey"),
      too_few_keys: "Your account keeps at least one key, so this passkey was not removed.",
      409: "That passkey is already removed.",
      unserved: "Removing a passkey is not available yet. Nothing was changed.",
    },
    "",
  );
  return said || saveFailure(error, "the removal", { detail: "Try again." });
}

/**
 * Remove on a live key's row, and the confirm it opens, which says so first when `leavesOne`. Confirming signs a
 * `KeyRevocation` naming `keyId`, which ends every session of the account, so success logs this one out as Log out
 * does. A refusal stays in the dialog; closing it reads the revocations again, since a 409 says they changed.
 */
export function RevokeKey({ keyId, name, leavesOne }: { keyId: string; name: string; leavesOne: boolean }) {
  const [open, setOpen] = useState(false);
  const canSign = useCanSign();
  const { data: self } = useSelf();
  const navigate = useNavigate();
  const logOut = useLogOut();
  const consequence = useId();
  const left = useId();
  const revoke = useMutation(
    {
      mutationFn: () => apiClient.createKeyRevocation({ content: { keyIds: [keyId], userId: self!.id } }),
      onSuccess: () => logOut(() => void navigate({ to: LOGIN_PATH })),
    },
    queryClient
  );
  const close = () => {
    setOpen(false);
    if (revoke.error instanceof ApiError && revoke.error.status === 409) void queryClient.invalidateQueries({ queryKey: revocationsQuery.queryKey });
    revoke.reset();
  };
  const failed = revoke.isError && !isChoice(revoke.error);

  return (
    <>
      <Button variant="secondary" size="compact" onClick={() => setOpen(true)} aria-label={`Remove the ${name}`}>
        Remove
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Remove this passkey?"
        role="alertdialog"
        aria-describedby={leavesOne ? `${left} ${consequence}` : consequence}
        closeControl={false}
        busy={revoke.isPending || revoke.isSuccess}
      >
        {leavesOne && (
          <Notice id={left} tone="caution" title="One key will be left" className="mb-4">
            If you lose it, you can&apos;t log in.
          </Notice>
        )}
        <p id={consequence}>
          The {name} will no longer sign in or sign anything. Every device signed in to your account is signed out, this
          one included.
        </p>
        <StatusLine className="mt-4" state={failed ? "failed" : "idle"}>
          {failed ? revokeFailure(revoke.error) : undefined}
        </StatusLine>
        <div className={`mt-6 ${signRow}`}>
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={close} disabled={revoke.isPending}>
              Cancel
            </Button>
            <Button
              danger
              disabled={!self}
              {...signsProps(canSign, () => revoke.mutate(), { busy: revoke.isPending || revoke.isSuccess, signing: "the removal" })}
            >
              Remove passkey
            </Button>
          </div>
          <SignPrompt
            signing="the removal"
            pending={revoke.isPending}
            error={revoke.error}
            choice="Not signed. The passkey was not removed."
          />
        </div>
      </Dialog>
    </>
  );
}
