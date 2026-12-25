import { ApiError } from "@metacensus/library-api";
import { Button, Dialog, StatusLine } from "@metacensus/library-ui";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";

import { logOut } from "@/components/Navbar";
import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient, isUnserved, rateLimitMessage } from "@/lib/apiClient";
import { revocationsQuery } from "@/lib/keys";
import queryClient from "@/lib/queryClient";
import { LOGIN_PATH } from "@/lib/session";

/** The fewest live keys a revocation leaves: Revoke shows only while the account holds more. */
export const KEEP_LIVE = 2;

/** What a refused or failed revocation says. */
export function revokeFailure(error: unknown): string {
  const limited = rateLimitMessage(error, "revoke a passkey");
  if (limited) return limited;
  if (error instanceof ApiError && error.status === 409) {
    return error.failure?.code === "too_few_keys"
      ? `Your account keeps at least ${KEEP_LIVE} live keys, so this passkey was not revoked.`
      : "That passkey is already revoked.";
  }
  if (isUnserved(error)) return "Revoking a passkey is not available yet. Nothing was changed.";
  return saveFailure(error, "the revocation", { detail: "Try again." });
}

/**
 * Revoke on a live key's row, and the confirm it opens. Confirming signs a `KeyRevocation` naming `keyId`, which
 * ends every session of the account, so success logs this one out as Log out does. A refusal stays in the dialog;
 * closing it reads the revocations again, since a 409 says they changed.
 */
export function RevokeKey({ keyId, name }: { keyId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const canSign = useCanSign();
  const { data: self } = useSelf();
  const navigate = useNavigate();
  const consequence = useId();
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
      <Button variant="secondary" size="compact" onClick={() => setOpen(true)} aria-label={`Revoke the ${name}`}>
        Revoke
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Revoke this passkey?"
        role="alertdialog"
        aria-describedby={consequence}
        closeControl={false}
        busy={revoke.isPending || revoke.isSuccess}
      >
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
              variant="danger"
              disabled={!self}
              {...signsProps(canSign, () => revoke.mutate(), { busy: revoke.isPending || revoke.isSuccess, signing: "the revocation" })}
            >
              Revoke passkey
            </Button>
          </div>
          <SignPrompt
            signing="the revocation"
            pending={revoke.isPending}
            error={revoke.error}
            choice="Not signed. The passkey was not revoked."
          />
        </div>
      </Dialog>
    </>
  );
}
