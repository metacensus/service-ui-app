import { Link, useNavigate, useSearch } from "@tanstack/react-router";

import { AddKeyDialog, addKeyLink, type DialogState, JoinScreen, joinTitle, type JoinState } from "@/features/add-key";
import { AuthShell, authLink } from "../../AuthShell";

const PREVIEW_PATH = "/add-key/preview";

const link = { id: "q2Zp0wV9cS1hY4mK7tB3xN6eR8uJ5aL0fG2dH9iO1sQ", userId: "u1" };
const account = { name: "Jane Smith", email: "jane@example.org" };
const keyRef = "a2V5";
const asked = (differentNetwork: boolean) => ({ deviceName: "Firefox on Linux", requestedAt: new Date(Date.now() - 20_000), differentNetwork });

/** Each screen of the signed-in dialog, drawn from a fixed state. */
const dialogScreens: Record<string, [string, DialogState]> = {
  "dialog-choose": ["Choose a way", { at: "choose" }],
  "dialog-here": ["This browser: make the key", { at: "here", asked: 0, prompting: false }],
  "dialog-here-confirm": ["This browser: add it to the account", { at: "here", asked: 2, keyRef, prompting: false }],
  "dialog-invite": ["Another device: the link", { at: "invite", id: link.id }],
  "dialog-approve": ["Another device: approve", { at: "approve", id: link.id, asked: asked(false), prompting: false }],
  "dialog-approve-network": ["Another device: approve, from a different network", { at: "approve", id: link.id, asked: asked(true), prompting: false }],
  "dialog-done": ["Key added", { at: "done", deviceName: "Firefox on Linux" }],
  "dialog-halfway": ["Stopped after the first prompt", { at: "stopped", stop: "halfway", way: "here", asked: 1, keyRef }],
  "dialog-unsupported": ["A browser that cannot make passkeys", { at: "stopped", stop: "unsupported", way: "here" }],
  "dialog-expired": ["Expired while waiting", { at: "stopped", stop: "expired", way: "invite" }],
  "dialog-account-gone": ["Account gone", { at: "stopped", stop: "accountGone", way: "invite" }],
};

/** Each screen of the page the link opens, drawn from a fixed state. */
const joinScreens: Record<string, [string, JoinState]> = {
  "join-reading": ["Reading the request", { at: "reading", link }],
  "join-ask": ["Add a key to the account?", { at: "ask", link, account, prompting: false }],
  "join-waiting": ["Waiting for approval", { at: "waiting", link, keyRef }],
  "join-done": ["Key added", { at: "done" }],
  "join-expired": ["Expired while waiting", { at: "stopped", stop: "expired", link }],
  "join-used": ["Already used", { at: "stopped", stop: "used", link }],
  "join-account-gone": ["Account gone", { at: "stopped", stop: "accountGone", link }],
  "join-halfway": ["Stopped after the first prompt", { at: "stopped", stop: "halfway", link, account, keyRef }],
  "join-unsupported": ["A browser that cannot make passkeys", { at: "stopped", stop: "unsupported", link, account }],
  "join-cancelled": ["Cancelled while waiting", { at: "stopped", stop: "cancelled", link, keyRef }],
  "join-declined": ["Not my account", { at: "stopped", stop: "declined", link, account }],
};

const keys = [
  { deviceName: "Chrome on macOS", added: new Date("2026-12-01T12:00:00Z"), here: true },
  { deviceName: "Firefox on Linux", added: new Date(), here: false },
];

const none = () => undefined;

/**
 * The add-a-key screens, each drawn from a fixed state so a reviewer and the browser specs can see every part and
 * every stop before the key-request routes feed them. Nothing links here; `?screen=` picks a screen.
 */
export default function AddKeyPreviewPage() {
  const { screen } = useSearch({ from: PREVIEW_PATH });
  const navigate = useNavigate();
  const join = screen ? joinScreens[screen]?.[1] : undefined;
  if (join)
    return (
      <AuthShell title={joinTitle(join)}>
        <JoinScreen state={join} on={{ press: none, cancel: none, retry: none, logIn: none }} />
      </AuthShell>
    );
  const shown = screen ? dialogScreens[screen]?.[1] : undefined;
  return (
    <AuthShell title="Add-a-key screens">
      <ul className="flex flex-col gap-2">
        {Object.entries({ ...dialogScreens, ...joinScreens }).map(([id, [label]]) => (
          <li key={id}>
            <Link to={PREVIEW_PATH} search={{ screen: id }} className={authLink}>
              {id.startsWith("dialog") ? "Dialog" : "New device"}: {label}
            </Link>
          </li>
        ))}
      </ul>
      {shown && (
        <AddKeyDialog
          open
          onClose={() => void navigate({ to: PREVIEW_PATH, search: { screen: undefined } })}
          state={shown}
          link={addKeyLink(window.location.origin, link)}
          keys={keys}
          now={new Date()}
          on={{ here: none, invite: none, press: none, retry: none }}
        />
      )}
    </AuthShell>
  );
}
