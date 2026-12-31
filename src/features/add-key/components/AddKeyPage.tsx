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
import { isAbsent, makeKey, POLL_MS, postRequest, takeSession } from "../data/requests";
import { type JoinEvent, type JoinState, join, joinKept, joinStart } from "../model/join";
import { type AddKeyLink, readAddKeyLink } from "../model/link";
import { refusalOf } from "../model/stops";
import { JoinScreen, joinTitle } from "./JoinScreen";

/** The event a failure is: a prompt's reason, a refusal, or a failure to state. */
function failedWith(error: unknown): JoinEvent {
  if (error instanceof PasskeyError) return { type: "promptFailed", reason: error.reason };
  const message = failureText(error, { 429: rateLimitMessage(error, "add a key") }, "We couldn't add this key. Try again.");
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
    else if (preview.error) send(failedWith(preview.error));
  }, [preview.data, preview.error]);

  const waiting = state.at === "waiting" ? state : undefined;
  const poll = useQuery({ ...keyRequestQuery(link.id), enabled: !!waiting, refetchInterval: POLL_MS }, queryClient);
  /** Trades the approved request for a session, once at a time; a failure that stops nothing is tried at the next read. */
  const trade = async ({ key, secret }: Extract<JoinState, { at: "waiting" }>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await takeSession(link.id, key, secret);
      send({ type: "approved" });
    } catch (error) {
      send(failedWith(error));
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => {
    if (!waiting) return;
    if (poll.data?.state === KeyRequest_State.Approved) void trade(waiting);
    // Absent is still Pending to this device until the request's ten minutes are out.
    else if (isAbsent(poll.error) && Date.parse(waiting.expires) <= Date.now())
      send({ type: "refused", refusal: { status: 404, code: "not_found" }, message: "" });
  }, [poll.data, poll.error, waiting]);

  const press = async () => {
    if (state.at !== "ask" || busy.current) return;
    busy.current = true;
    send({ type: "prompting" });
    try {
      let { key } = state;
      if (!key) {
        key = await makeKey(state.account);
        send({ type: "made", key });
      }
      send({ type: "posted", ...(await postRequest(link, key)) });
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
        retry: () => send({ type: "retry" }),
        continue: () => void navigate({ to: routes.app.dashboard }),
      }}
    />
  );
}
