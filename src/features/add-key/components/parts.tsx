import { Chip, longDate, Notice } from "@metacensus/library-ui";
import { ChevronRight, CircleCheck, Monitor, MonitorUp } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { type Stop, stops } from "../model/stops";

/**
 * A screen's bottom row: the other choice at the start and the main action at the end, on every screen alike.
 * library-ui's FormActions leads with the primary, so the row is the app's own.
 */
export function ButtonRow({ other, main }: { other?: ReactNode; main?: ReactNode }) {
  return <div className={cn("flex flex-wrap items-center gap-3", other ? "justify-between" : "justify-end")}>{other}{main}</div>;
}

/**
 * Names the device a screen asks the person to act on, in the ink of its role: the device signed in to the account,
 * or the one being added. Only a screen that asks for an act carries one.
 */
export function DeviceCue({ device, children }: { device: "signedIn" | "adding"; children: ReactNode }) {
  const Icon = device === "signedIn" ? Monitor : MonitorUp;
  return (
    <p className={cn("flex items-center gap-2 text-sm font-medium", device === "signedIn" ? "text-mc-ink-accent" : "text-mc-tint-gold-ink")}>
      <Icon aria-hidden className="size-4" />
      {children}
    </p>
  );
}

/**
 * What a Button that opens the browser's prompt adds to its badges: the same words while the prompt is open. Its
 * badges, `badgesOf` the signatures the press makes, sit on the Button itself.
 */
export const prompting = (words: string, busy: boolean) =>
  ({ state: busy ? "pending" : "idle", pendingLabel: words, doneLabel: words }) as const;

/** A large row that picks a way as soon as it is pressed. */
export function ChoiceRow({ icon, title, detail, onPress }: { icon: ReactNode; title: string; detail: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="flex w-full items-center gap-4 rounded-md border border-border px-4 py-3 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
    >
      <span aria-hidden className="size-6 shrink-0 [&>svg]:size-full">
        {icon}
      </span>
      <span className="flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-mc-ink-secondary">{detail}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0" />
    </button>
  );
}

/**
 * Where a flow stopped, laid over the screen it stopped on: red for a refusal, the caution tone for a stop. It is an
 * alert, since it replaces what the screen said when the stop came. Its buttons go in the screen's row.
 */
export function StopNotice({ stop }: { stop: Stop }) {
  const { tone, title, body } = stops[stop];
  return (
    <Notice role="alert" tone={tone === "refused" ? "problem" : "caution"} title={title}>
      {body}
    </Notice>
  );
}

/** A device as the server parsed its name, and nothing more. */
export const DeviceChip = ({ name }: { name: string }) => <Chip family="grey">{name}</Chip>;

/** One of the account's keys: its device, the day it was added, and whether this device holds it. */
export type KeyRowProps = { deviceName: string; added: Date; here: boolean };

function KeyRow({ deviceName, added, here }: KeyRowProps) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border py-2">
      <DeviceChip name={deviceName} />
      <span className="text-sm text-mc-ink-secondary">Added {longDate(added)}</span>
      {here && <Chip family="purple">This device</Chip>}
    </li>
  );
}

/** What a flow made, the account's keys where they changed, and room for the next step in the screen's row. */
export function DonePanel({ title, children, keys }: { title: string; children?: ReactNode; keys?: KeyRowProps[] }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="flex items-center gap-2 text-lg font-medium">
        <CircleCheck aria-hidden className="size-5 text-mc-tone-positive-ink" />
        {title}
      </p>
      {children && <p>{children}</p>}
      {keys && (
        <ul aria-label="Your keys">
          {keys.map((key) => (
            <KeyRow key={`${key.deviceName}${key.added.toISOString()}`} {...key} />
          ))}
        </ul>
      )}
    </div>
  );
}
