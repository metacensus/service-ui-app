import { Button, deviceName, Dialog, differentNetwork, Notice, StatusLine, Stepper } from "@metacensus/library-ui";
import { formatDistanceStrict } from "date-fns";
import { KeyRound, Link2 } from "lucide-react";
import type { ReactNode } from "react";

import { badgesOf } from "@/components/shared/SignedWrite";
import { ADD_SIGNATURES, APPROVE_SIGNATURES, type DialogState, HERE_PROMPTS, MAKE_SIGNATURES, stepOf } from "../model/dialog";
import { Invite } from "./Invite";
import { ButtonRow, ChoiceRow, DeviceChip, DeviceCue, DonePanel, prompting, StopNotice } from "./parts";

/** The presses each screen offers; the dialog's owner turns each into the machine's events and the work behind them. */
export type DialogActions = {
  here: () => void;
  invite: () => void;
  press: () => void;
  retry: () => void;
};

const STEPS = { here: ["Make the key", "Add it to your account"], invite: ["Share the link", "Approve"] };

/** A device as library-ui names it from its User-Agent, or none where it names none. */
const named = (userAgent = ""): string | undefined => deviceName(userAgent) || undefined;

/**
 * The one dialog for adding a key, its screens drawn from `state`. `backup` is an account holding one key, which the
 * title tells why it wants another and the first screen lets skip. `link` is the link `invite` shows; `now` the time a
 * request's age is told from. Closing it, by any of its ways out, is `onClose`.
 */
export function DialogScreens({
  open,
  onClose,
  state,
  backup,
  link,
  now,
  on,
}: {
  open: boolean;
  onClose: () => void;
  state: DialogState;
  backup: boolean;
  link?: string;
  now: Date;
  on: DialogActions;
}) {
  const step = stepOf(state);
  const way = state.at === "here" || (state.at === "stopped" && state.way === "here") ? "here" : "invite";
  const { body, row } = screen(state, link, now, on, onClose, backup);
  const title = backup ? "Add a backup key. If you lose this one, you can't log in." : "Add a key";
  return (
    <Dialog open={open} onClose={onClose} title={title} size="medium" busy={"prompting" in state && state.prompting} footer={row}>
      <div className="flex flex-col gap-4">
        {step && <Stepper label="Adding a key" steps={STEPS[way]} current={step.step - 1} />}
        {body}
      </div>
    </Dialog>
  );
}

function screen(
  state: DialogState,
  link: string | undefined,
  now: Date,
  on: DialogActions,
  onClose: () => void,
  backup: boolean
): { body: ReactNode; row: ReactNode } {
  const close = (words = "Cancel") => (
    <Button variant="text" onClick={onClose}>
      {words}
    </Button>
  );
  const status = (busyWords: string) =>
    "prompting" in state && (
      <StatusLine state={state.failed ? "failed" : state.prompting ? "busy" : "idle"}>
        {state.failed ?? (state.prompting ? busyWords : state.note)}
      </StatusLine>
    );
  switch (state.at) {
    case "choose":
      return {
        body: (
          <>
            <p>With a second key, you can still log in if you lose the device that holds this one.</p>
            <ChoiceRow icon={<KeyRound />} title="Use this browser" detail="Your browser asks where to keep the new key." onPress={on.here} />
            <ChoiceRow
              icon={<Link2 />}
              title="Use another device"
              detail="Open a link on it, or scan a code with its camera."
              onPress={on.invite}
            />
          </>
        ),
        row: <ButtonRow other={close(backup ? "Skip for now" : "Cancel")} />,
      };
    case "here": {
      const making = stepOf(state)?.step === 1;
      return {
        body: (
          <>
            <DeviceCue device="signedIn">{making && !state.keyRef ? "In your browser's prompt" : "On this device"}</DeviceCue>
            <p>
              {!making
                ? "Confirm once more to add the new key to your account."
                : state.keyRef
                  ? "Your browser will ask you to confirm once more, to sign for the key it made."
                  : "Your browser will ask where to keep the new key, then ask you to confirm it, twice."}
            </p>
            {status(`Confirm ${state.asked + 1} of ${HERE_PROMPTS}`)}
          </>
        ),
        row: (
          <ButtonRow
            other={close()}
            main={
              !making ? (
                <Button badges={badgesOf(ADD_SIGNATURES)} {...prompting("Add it to your account", state.prompting)} onClick={on.press}>
                  Add it to your account
                </Button>
              ) : state.keyRef ? (
                <Button badges={badgesOf(MAKE_SIGNATURES)} {...prompting("Sign for the key", state.prompting)} onClick={on.press}>
                  Sign for the key
                </Button>
              ) : (
                <Button badges={badgesOf(MAKE_SIGNATURES)} {...prompting("Make the key", state.prompting)} onClick={on.press}>
                  Make the key
                </Button>
              )
            }
          />
        ),
      };
    }
    case "invite":
      return { body: link && <Invite link={link} />, row: <ButtonRow other={close()} /> };
    case "approve": {
      const { request } = state;
      const name = named(request.userAgent);
      return {
        body: (
          <>
            <DeviceCue device="signedIn">On this device</DeviceCue>
            <p>
              <strong>A device is asking to add a key</strong>
              {name && (
                <>
                  : <DeviceChip name={name} />
                </>
              )}
              .{request.recorded && ` It asked ${formatDistanceStrict(new Date(request.recorded), now, { addSuffix: true })}.`}
            </p>
            {differentNetwork(request) ? (
              <Notice tone="caution" title="This request came from a different network">
                Approve it only if you just opened the link yourself.
              </Notice>
            ) : (
              <p>Approve it only if you just opened the link yourself.</p>
            )}
            {status("Confirm to approve")}
          </>
        ),
        row: (
          <ButtonRow
            other={
              <Button variant="secondary" danger onClick={onClose}>
                Not mine
              </Button>
            }
            main={
              <Button badges={badgesOf(APPROVE_SIGNATURES)} {...prompting("Approve", state.prompting)} onClick={on.press}>
                Approve
              </Button>
            }
          />
        ),
      };
    }
    case "done": {
      const name = named(state.userAgent);
      return {
        body: (
          <DonePanel title="Key added">
            {name ? `${name} can now log in to your account.` : "The new key can now log in to your account."}
          </DonePanel>
        ),
        row: <ButtonRow main={<Button onClick={onClose}>Done</Button>} />,
      };
    }
    case "stopped":
      return {
        body: <StopNotice stop={state.stop} />,
        row: (
          <ButtonRow
            other={close("Close")}
            main={
              state.stop === "halfway" ? (
                <Button onClick={on.retry}>Try again</Button>
              ) : state.stop === "expired" || state.stop === "used" ? (
                <Button onClick={on.invite}>Make a new link</Button>
              ) : undefined
            }
          />
        ),
      };
  }
}
