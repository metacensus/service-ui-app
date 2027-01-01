import type { CredentialList } from "@metacensus/library-api";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useReducer, useRef, useState } from "react";

import { useSelf } from "@/hooks/useGetUserId";
import { rateLimitMessage } from "@/lib/apiClient";
import { failureText } from "@/lib/failure";
import { PasskeyError } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { dialogPending, useKept } from "../data/pending";
import { keyRequestQuery } from "../data/queries";
import { addHere, approveRequest, type Enrolment, isAbsent, makeHere, POLL_MS } from "../data/requests";
import { type DialogEvent, dialog, dialogKept, dialogStart, stepOf } from "../model/dialog";
import { addKeyLink, linkTo, mintRequestId } from "../model/link";
import { refusalOf } from "../model/stops";
import { DialogScreens } from "./DialogScreens";

/** Whether this tab showed a link before a reload, so its owner opens the dialog again to resume it. */
export const invitePending = (): boolean => dialogPending.read() !== undefined;

/** The event a failed press is: a prompt's reason, a refusal, or a failure to state. */
function failedWith(error: unknown): DialogEvent {
  if (error instanceof PasskeyError) return { type: "promptFailed", reason: error.reason };
  const message = failureText(error, { 429: rateLimitMessage(error, "add a key") }, "We couldn't add that key. Try again.");
  const refusal = refusalOf(error);
  return refusal ? { type: "refused", refusal, message } : { type: "failed", message };
}

/**
 * The add-a-key dialog, from its opening to its end; its owner mounts it to open it and unmounts it once it closes.
 * `account` is the account's passkeys and handle, read before the press, so the `here` way's prompt opens before
 * anything awaits. Closing it, by any way out, ends what it showed: the kept request is cleared, and a request the
 * other device posted and nobody approved expires. `backup`, for an account holding one key, is read once, when it opens.
 *
 * The link is made again from `account` at each render, so it follows the account's credential list while it shows: a
 * key this tab adds or removes, or one the list reads when the tab regains focus. A link already opened keeps what it
 * carried, and a list read before a change on another device misses it: a key removed there still refuses its own
 * device as holding a key until the link expires, and a key added there is not excluded, so a key made on its
 * authenticator replaces it.
 */
export function AddKeyDialog({ onClose, account, backup }: { onClose: () => void; account?: CredentialList; backup: boolean }) {
  const { data: self } = useSelf();
  const [asBackup] = useState(backup);
  const [state, send] = useReducer(dialog, undefined, () => dialogStart(dialogPending.read()));
  useKept(state, dialogKept, dialogPending);
  const held = useRef<Enrolment>({});
  const busy = useRef(false);

  const id = state.at === "invite" || state.at === "approve" ? state.id : "";
  const poll = useQuery({ ...keyRequestQuery(id), enabled: !!id, refetchInterval: POLL_MS }, queryClient);
  useEffect(() => {
    if (poll.data) send({ type: "read", request: poll.data });
  }, [poll.data]);
  useEffect(() => {
    // Absent while the link shows is a request no device has posted yet; absent once it was posted is one that expired.
    if (state.at === "approve" && isAbsent(poll.error)) send({ type: "refused", refusal: { status: 404 }, message: "" });
  }, [poll.error, state.at]);

  const run = async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    send({ type: "prompting" });
    try {
      await work();
    } catch (error) {
      send(failedWith(error));
    } finally {
      busy.current = false;
    }
  };

  const press = () => {
    if (state.at === "approve") return void run(async () => {
      await approveRequest(state.request);
      send({ type: "added" });
    });
    if (state.at !== "here" || !self || !account) return;
    if (stepOf(state)?.step === 1)
      return void run(() =>
        makeHere(held.current, self, account, {
          made: (keyRef) => send({ type: "made", keyRef }),
          prompted: () => send({ type: "prompted" }),
        })
      );
    void run(async () => {
      await addHere(held.current);
      send({ type: "prompted" });
      send({ type: "added" });
    });
  };

  return (
    <DialogScreens
      open
      onClose={() => {
        dialogPending.write(null);
        onClose();
      }}
      state={state}
      backup={asBackup}
      link={self && id && account ? addKeyLink(window.location.origin, linkTo(id, self.id, account)) : undefined}
      now={new Date()}
      on={{
        here: () => {
          held.current = {};
          send({ type: "here" });
        },
        invite: () => send({ type: "invite", id: mintRequestId() }),
        press,
        retry: () => send({ type: "retry" }),
      }}
    />
  );
}
