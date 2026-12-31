import { KeyRequest_State } from "@metacensus/library-api";
import { Notice } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useReducer, useRef } from "react";

import { rateLimitMessage } from "@/lib/apiClient";
import { failureText } from "@/lib/failure";
import { PasskeyError } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { joinPending, useKept } from "../data/pending";
import { keyRequestQuery, previewQuery } from "../data/queries";
import { isAbsent, makeKey, mintSecret, POLL_MS, postRequest, signPossession, takeSession } from "../data/requests";
import { type JoinEvent, join, joinKept, joinStart, type KeptKey } from "../model/join";
import { type AddKeyLink, readAddKeyLink } from "../model/link";
import { refusalOf } from "../model/stops";
import { JoinScreen, joinTitle } from "./JoinScreen";

/** How long a request lives once it is recorded. */
const REQUEST_TTL_MS = 10 * 60_000;

/** The event a failure is: a prompt's reason, a refusal, or a failure to state. */
function failedWith(error: unknown, otherwise = "We couldn't add this key. Try again."): JoinEvent {
  if (error instanceof PasskeyError) return { type: "promptFailed", reason: error.reason };
  const message = failureText(error, { 429: rateLimitMessage(error, "add a key") }, otherwise);
  const refusal = refusalOf(error);
  return refusal ? { type: "refused", refusal, message } : { type: "failed", message };
}

/**
 * The page a link from the signed-in browser opens on the device being added, `/add-key#<id>.<userId>`; no session
 * needed. `shell` lays out its heading and body, so the route owns the page's frame.
 */
export function AddKeyPage({ shell }: { shell: (title: string, body: ReactNode) => ReactNode }) {
  const hash = useRouterState({ select: (state) => state.location.hash });
  const link = readAddKeyLink(hash);
  if (!link)
    return shell(
      "Add a key",
      <Notice role="alert" tone="problem" title="This link is incomplete">
        Open it again from the device that&apos;s signed in, or copy the whole link there.
      </Notice>
    );
  return <Joining key={`${link.id}.${link.userId}`} link={link} shell={shell} />;
}

function Joining({ link, shell }: { link: AddKeyLink; shell: (title: string, body: ReactNode) => ReactNode }) {
  const navigate = useNavigate();
  const [state, send] = useReducer(join, undefined, () => joinStart(link, joinPending.read()));
  useKept(state, joinKept, joinPending);
  const busy = useRef(false);

  const preview = useQuery({ ...previewQuery(link.userId), enabled: state.at === "reading" }, queryClient);
  useEffect(() => {
    if (preview.data) send({ type: "read", account: { name: preview.data.name, email: preview.data.email } });
    else if (preview.error) send(failedWith(preview.error, "We couldn't read whose account this link is for."));
  }, [preview.data, preview.error]);
  const reread = () => {
    send({ type: "retry" });
    void preview.refetch();
  };

  const waiting = state.at === "waiting" ? state : undefined;
  const poll = useQuery({ ...keyRequestQuery(link.id), enabled: !!waiting, refetchInterval: POLL_MS }, queryClient);
  /** Trades the approved request for a session, once at a time; a failure that stops nothing is stated and tried at the next read. */
  const trade = async (key: KeptKey, secret: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await takeSession(link.id, key, secret);
      send({ type: "approved" });
    } catch (error) {
      send(failedWith(error, "We couldn't log this device in yet. Trying again."));
    } finally {
      busy.current = false;
    }
  };

  // What it waits with, apart from the stated failure, so a failed trade goes again at the next read and not at once.
  const { key, secret, expires } = waiting ?? {};
  useEffect(() => {
    if (!key || !secret || !expires) return;
    if (poll.data?.state === KeyRequest_State.Approved) void trade(key, secret);
    // Absent is still Pending to this device until the request's ten minutes are out.
    else if (isAbsent(poll.error) && Date.parse(expires) <= Date.now())
      send({ type: "refused", refusal: { status: 404, code: "not_found" }, message: "" });
    // Each read reruns this, though an Approved read shares the last one's data.
  }, [poll.data, poll.dataUpdatedAt, poll.error, poll.errorUpdatedAt, key, secret, expires]);

  const press = async () => {
    if (state.at !== "ask" || busy.current) return;
    busy.current = true;
    send({ type: "prompting" });
    // A press holding a secret is a retry of a post whose answer never came.
    const resent = state.secret;
    try {
      let { key } = state;
      if (!key) {
        key = await makeKey(state.account);
        send({ type: "made", key });
      }
      const possession = await signPossession(link, key);
      const secret = resent ?? mintSecret();
      if (!resent) send({ type: "minted", secret });
      try {
        send({ type: "posted", secret, expires: await postRequest(link, key, possession, secret) });
      } catch (error) {
        // The retry of a post that landed meets its own request, held under this key, as a 409. It waits like the
        // first: only this secret trades the request, so one another device posted under the id stops as used at the
        // trade. Its expiry is at most ten minutes from now.
        if (!(resent && refusalOf(error)?.status === 409)) throw error;
        send({ type: "posted", secret, expires: new Date(Date.now() + REQUEST_TTL_MS).toISOString() });
      }
    } catch (error) {
      send(failedWith(error));
    } finally {
      busy.current = false;
    }
  };

  return shell(
    joinTitle(state),
    <JoinScreen
      state={state}
      on={{
        press: () => void press(),
        cancel: () => send({ type: "cancel" }),
        retry: state.at === "reading" ? reread : () => send({ type: "retry" }),
        continue: () => void navigate({ to: routes.app.dashboard }),
      }}
    />
  );
}
