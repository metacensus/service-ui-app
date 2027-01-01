import { Button, StatusLine } from "@metacensus/library-ui";
import type { ReactNode } from "react";

import { taggedName } from "@/lib/accountTag";
import { badgesOf } from "@/components/shared/SignedWrite";
import { JOIN_SIGNATURES, type JoinState, promptsLeft } from "../model/join";
import { ButtonRow, DeviceCue, DonePanel, prompting, StopNotice } from "./parts";

/** The presses each screen offers; the page's owner turns each into the machine's events and the work behind them. */
type JoinActions = {
  press: () => void;
  cancel: () => void;
  retry: () => void;
  continue: () => void;
  logIn: () => void;
};

/** The page's heading for each screen. */
export function joinTitle(state: JoinState): string {
  switch (state.at) {
    case "ask":
      return `Add a key to ${taggedName(state.account.name, state.link.userId)}'s account?`;
    case "waiting":
      return "Approve this device";
    case "done":
      return "Key added";
    default:
      return "Add a key";
  }
}

/** The page the link opens on the device being added: its screens drawn from `state`, under `joinTitle`. The page's shell is the route's. */
export function JoinScreen({ state, on }: { state: JoinState; on: JoinActions }) {
  return <div className="flex flex-col gap-4">{screen(state, on)}</div>;
}

function screen(state: JoinState, on: JoinActions): ReactNode {
  const cancel = (words: string) => (
    <Button variant="text" onClick={on.cancel}>
      {words}
    </Button>
  );
  switch (state.at) {
    case "reading":
      return state.failed ? (
        <>
          <StatusLine state="failed">{state.failed}</StatusLine>
          <ButtonRow main={<Button onClick={on.retry}>Try again</Button>} />
        </>
      ) : (
        <StatusLine state="busy">Reading the request</StatusLine>
      );
    case "ask": {
      const left = promptsLeft(state);
      return (
        <>
          <p>
            The key is for <strong>{state.account.email}</strong>. It stays on this device, and logs you in to the account.
          </p>
          <DeviceCue device="adding">On this device</DeviceCue>
          <p>
            {left === 2
              ? "Your browser will ask you to confirm, twice: once to make the key, then once to sign for it."
              : "Your browser will ask you to confirm once more, to sign for the key it made."}
          </p>
          <StatusLine state={state.failed ? "failed" : state.prompting ? "busy" : "idle"}>
            {state.failed ?? (state.prompting ? (state.held ? "Waiting to try again" : `Confirm ${3 - left} of 2`) : state.note)}
          </StatusLine>
          <ButtonRow
            other={cancel("Not my account")}
            main={
              <Button badges={badgesOf(JOIN_SIGNATURES)} {...prompting("Add the key", state.prompting)} onClick={on.press}>
                Add the key
              </Button>
            }
          />
        </>
      );
    }
    case "waiting":
      return (
        <>
          <DeviceCue device="signedIn">On the device that&apos;s signed in</DeviceCue>
          <p>Approve this device in the dialog that showed you the link.</p>
          <StatusLine state={state.failed ? "failed" : "busy"}>
            {state.failed ?? "Waiting for approval"}
          </StatusLine>
          <p className="text-sm text-mc-ink-secondary">You can leave this page and come back.</p>
          <ButtonRow other={cancel("Cancel")} />
          <p className="text-sm text-mc-ink-secondary">If you cancel, the key this browser made goes unused.</p>
        </>
      );
    case "done":
      return (
        <>
          <DonePanel title="You're logged in on this device">Its key is on your account, and logs you in here from now on.</DonePanel>
          <ButtonRow main={<Button onClick={on.continue}>Continue</Button>} />
        </>
      );
    case "stopped":
      return (
        <>
          <StopNotice stop={state.stop} />
          {state.stop === "onAccount" && <ButtonRow main={<Button onClick={on.logIn}>Log in</Button>} />}
          {state.stop === "halfway" && (
            <ButtonRow
              other={cancel("Cancel")}
              main={<Button onClick={on.retry}>Try again</Button>}
            />
          )}
        </>
      );
  }
}
