import { ApiError, KeyRequest_State } from "@metacensus/library-api";
import { Notice } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useReducer, useRef } from "react";

import { rateLimitMessage } from "@/lib/apiClient";
import { failureText } from "@/lib/failure";
import { PasskeyError } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { LOGIN_PATH } from "@/lib/session";
import { joinPending, useKept } from "../data/pending";
import { keyRequestQuery, previewQuery } from "../data/queries";
import { isAbsent, makeKey, mintSecret, POLL_MS, postRequest, signPossession, takeSession } from "../data/requests";
import { type JoinEvent, join, joinKept, joinStart, type KeptKey } from "../model/join";
import { type AddKeyLink, readAddKeyLink } from "../model/link";
import { refusalOf } from "../model/stops";
import { JoinScreen, joinTitle } from "./JoinScreen";

/** How long a request lives once it is recorded. */
const REQUEST_TTL_MS = 10 * 60_000;

/** The longest time after its secret is minted that a post is recorded: the API client's limit on a request, plus margin. */
const POST_SLACK_MS = 60_000;

/** How long a trade the API refused for rate waits when the refusal names no time. */
const RATE_WAIT_MS = 60_000;

/** The event a failure is: a prompt's reason, a refusal, or a failure to state. */
function failedWith(error: unknown, otherwise = "We couldn't add this key. Try again."): JoinEvent {
  if (error instanceof PasskeyError) return { type: "promptFailed", reason: error.reason };
  const message = failureText(error, { 429: rateLimitMessage(error, "add a key") }, otherwise);
  const refusal = refusalOf(error);
  return refusal ? { type: "refused", refusal, message } : { type: "failed", message };
}

/**
 * The page a link from the signed-in browser opens on the device being added,
 * `/add-key#<id>.<userId>.<userHandle>.<credentialId>…`; no session needed. `shell` lays out its heading and body, so
 * the route owns the page's frame.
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
  return <Joining key={`${link.id}.${link.userId}.${link.userHandle}`} link={link} shell={shell} />;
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
  // When the next trade may go, once the API refused one for rate.
  const tradeAfter = useRef(0);
  // Set once the person cancels or the page goes, so a trade held for rate never goes after.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const holdTrades = (error: unknown) => {
    if (error instanceof ApiError && error.status === 429)
      tradeAfter.current = Date.now() + (error.retryAfter !== undefined ? error.retryAfter * 1000 : RATE_WAIT_MS);
  };
  /**
   * Trades the approved request for a session, once at a time; a failure that stops nothing is stated and tried at the
   * next read, or once Retry-After passes. A 409 is a session already taken, by this secret alone: a trade whose answer
   * was lost, leaving the key on the account.
   */
  const trade = async (key: KeptKey, secret: string) => {
    if (busy.current || Date.now() < tradeAfter.current) return;
    busy.current = true;
    try {
      await takeSession(link.id, key, secret);
      send({ type: "approved" });
    } catch (error) {
      if (refusalOf(error)?.status === 409) return send({ type: "onAccount" });
      holdTrades(error);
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
        key = await makeKey(state.account, link);
        send({ type: "made", key });
      }
      const possession = await signPossession(link, key);
      const secret = resent ?? mintSecret();
      const minted = (resent && state.minted) || new Date().toISOString();
      if (!resent) {
        // Kept before the post goes, not after the next render, so a reload while it is in flight retries with it.
        joinPending.write({ ...link, key, secret, minted });
        send({ type: "minted", secret, minted });
      }
      try {
        send({ type: "posted", secret, expires: await postRequest(link, key, possession, secret) });
      } catch (error) {
        if (resent && refusalOf(error)?.code === "key_on_account") {
          // The retry of a post that landed and was approved: the secret it holds trades for a session once, after any
          // Retry-After a trade was refused with, unless the person cancelled or left while it waited. A 401, 404 or 409
          // that names no account gone, the request gone or its session taken, leaves the key on the account to log in
          // with; a 404 account_not_found stops as the account gone.
          try {
            const wait = tradeAfter.current - Date.now();
            if (wait > 0) {
              send({ type: "held" });
              await new Promise((resolve) => setTimeout(resolve, wait));
              if (gone.current) return;
            }
            await takeSession(link.id, key, secret);
            return send({ type: "approved" });
          } catch (traded) {
            const refusal = refusalOf(traded);
            if (refusal && refusal.code !== "account_not_found" && [401, 404, 409].includes(refusal.status)) return send({ type: "onAccount" });
            holdTrades(traded);
            throw traded;
          }
        }
        if (!(resent && refusalOf(error)?.code === "already_exists")) throw error;
        // The retry of a post that landed meets its own request, held under this key, and waits like the first: only
        // this secret trades it, so one another device posted under the id stops as used at the trade. The first post
        // was recorded within POST_SLACK_MS of its secret's minting, so the request expires by then plus ten minutes.
        send({ type: "posted", secret, expires: new Date(Date.parse(minted) + REQUEST_TTL_MS + POST_SLACK_MS).toISOString() });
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
        cancel: () => {
          gone.current = true;
          send({ type: "cancel" });
        },
        retry: state.at === "reading" ? reread : () => send({ type: "retry" }),
        continue: () => void navigate({ to: routes.app.dashboard }),
        logIn: () => void navigate({ to: LOGIN_PATH }),
      }}
    />
  );
}
