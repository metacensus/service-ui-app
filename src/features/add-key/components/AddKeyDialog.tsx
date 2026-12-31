import { Button, Dialog, Notice, StatusLine, Stepper } from "@metacensus/library-ui";
import { formatDistanceStrict } from "date-fns";
import { KeyRound, Link2 } from "lucide-react";
import type { ReactNode } from "react";

import { badgesOf } from "@/components/shared/SignedWrite";
import { ADD_SIGNATURES, APPROVE_SIGNATURES, type DialogState, HERE_PROMPTS, MAKE_SIGNATURES, stepOf } from "../model/dialog";
import { Invite } from "./Invite";
import { ButtonRow, ChoiceRow, DeviceChip, DeviceCue, DonePanel, type KeyRowProps, prompting, StopNotice } from "./parts";

/** The presses each screen offers; the dialog's owner turns each into the machine's events and the work behind them. */
type DialogActions = {
  here: () => void;
  invite: () => void;
  press: () => void;
  retry: () => void;
};

const STEPS = { here: ["Make the key", "Add it to your account"], invite: ["Share the link", "Approve"] };

/**
 * The one dialog for adding a key, its screens drawn from `state`. `link` is the link `invite` shows; `keys` the
 * account's keys once one is added; `now` the time a request's age is told from.
 */
export function AddKeyDialog({
  open,
  onClose,
  state,
  link,
  keys,
  now,
  on,
}: {
  open: boolean;
  onClose: () => void;
  state: DialogState;
  link?: string;
  keys?: KeyRowProps[];
  now: Date;
  on: DialogActions;
}) {
  const step = stepOf(state);
  const way = state.at === "here" || (state.at === "stopped" && state.way === "here") ? "here" : "invite";
  const { body, row } = screen(state, link, keys, now, on, onClose);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add a key"
      size="medium"
      busy={"prompting" in state && state.prompting}
      footer={row}
    >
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
  keys: KeyRowProps[] | undefined,
  now: Date,
  on: DialogActions,
  onClose: () => void
): { body: ReactNode; row: ReactNode } {
  const close = (words = "Cancel") => (
    <Button variant="text" onClick={onClose}>
      {words}
    </Button>
  );
  switch (state.at) {
    case "choose":
      return {
        body: (
          <>
            <p>With a second key, you can still log in if you lose the device that holds this one.</p>
            <ChoiceRow
              icon={<KeyRound />}
              title="Use this browser"
              detail="Your browser asks where to keep the new key."
              onPress={on.here}
            />
            <ChoiceRow
              icon={<Link2 />}
              title="Use another device"
              detail="Open a link on it, or scan a code with its camera."
              onPress={on.invite}
            />
          </>
        ),
        row: <ButtonRow other={close()} />,
      };
    case "here": {
      const making = stepOf(state)?.step === 1;
      return {
        body: (
          <>
            <DeviceCue device="signedIn">{making ? "In your browser's prompt" : "On this device"}</DeviceCue>
            <p>
              {!making
                ? "Confirm once more to add the new key to your account."
                : state.keyRef
                  ? "Your browser will ask you to confirm once more, to sign for the key it made."
                  : "Your browser will ask where to keep the new key, then ask you to confirm it, twice."}
            </p>
            <StatusLine state={state.failed ? "failed" : state.prompting ? "busy" : "idle"}>
              {state.failed ?? (state.prompting ? `Confirm ${state.asked + 1} of ${HERE_PROMPTS}` : undefined)}
            </StatusLine>
          </>
        ),
        row: (
          <ButtonRow
            other={close()}
            main={
              making ? (
                <Button badges={badgesOf(MAKE_SIGNATURES)} {...prompting("Make the key", state.prompting)} onClick={on.press}>
                  Make the key
                </Button>
              ) : (
                <Button badges={badgesOf(ADD_SIGNATURES)} {...prompting("Add it to your account", state.prompting)} onClick={on.press}>
                  Add it to your account
                </Button>
              )
            }
          />
        ),
      };
    }
    case "invite":
      return { body: link && <Invite link={link} />, row: <ButtonRow other={close()} /> };
    case "approve":
      return {
        body: (
          <>
            <DeviceCue device="signedIn">On this device</DeviceCue>
            <p>
              <strong>A device is asking to add a key:</strong> <DeviceChip name={state.asked.deviceName} />. It asked{" "}
              {formatDistanceStrict(state.asked.requestedAt, now, { addSuffix: true })}.
            </p>
            {state.asked.differentNetwork ? (
              <Notice tone="caution" title="This request came from a different network">
                Approve it only if you just opened the link yourself.
              </Notice>
            ) : (
              <p>Approve it only if you just opened the link yourself.</p>
            )}
            <StatusLine state={state.failed ? "failed" : state.prompting ? "busy" : "idle"}>
              {state.failed ?? (state.prompting ? "Confirm to approve" : undefined)}
            </StatusLine>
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
    case "done":
      return {
        body: (
          <DonePanel title="Key added" keys={keys}>
            {state.deviceName ? `${state.deviceName} can now log in to your account.` : "This key can now log in to your account."}
          </DonePanel>
        ),
        row: <ButtonRow main={<Button onClick={onClose}>Done</Button>} />,
      };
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
