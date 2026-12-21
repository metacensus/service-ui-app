import { Prop_Type } from "@metacensus/library-api";
import type { TopicRecords } from "./counts";
import { timeOf } from "./since";

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;

/** The weeks the chart reads, the newest being the one holding `now`. */
export const WEEKS = 16;

/** The feed's length. */
export const FEED = 9;

/** The kinds of record the dashboard reads dates from, in the order the chart stacks them. */
export const KINDS = ["paper", "proposition", "vote", "run", "member"] as const;
export type Kind = (typeof KINDS)[number];

/** What each kind counts, in the words a reader counts it by. */
export const UNITS: Record<Kind, { one: string; many: string; title: string }> = {
  paper: { one: "paper", many: "papers", title: "Papers" },
  proposition: { one: "proposition", many: "propositions", title: "Propositions" },
  vote: { one: "vote", many: "votes", title: "Votes" },
  run: { one: "run", many: "runs", title: "Runs" },
  member: { one: "member", many: "members", title: "Members" },
};

/** One thing that happened in the topic, at a time the API recorded. */
export type ActivityEvent = {
  key: string;
  kind: Kind;
  at: Date;
  /** The person who did it; the latest voter of a day's votes. */
  actorId: string | undefined;
  /** What the event stands for: a day's votes are one event of many. */
  count: number;
  /** How many different people acted; more than one only for a day's votes. */
  people: number;
  /** The page that holds what happened. */
  to: string;
  paperId?: string;
  propType?: Prop_Type;
};

/** An enum value's name as lower-case words: `PaperScreen` reads "paper screen". */
export const words = (value: string) => value.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** The page that holds each kind of proposition. */
function pageOfProp(type: Prop_Type | undefined, base: string) {
  switch (type) {
    case Prop_Type.Statement:
    case Prop_Type.GuidelineStatement:
      return `${base}/topic-consensus-statements`;
    case Prop_Type.UserAdmit:
    case Prop_Type.UserExpulse:
      return `${base}/topic-contributors`;
    case Prop_Type.TopicChange:
      return `${base}/topic-details`;
    case Prop_Type.TopicQuestion:
      return `${base}/topic-dashboard`;
    case undefined:
      return `${base}/topic-consensus-statements`;
    default:
      return `${base}/topic-papers`;
  }
}

/**
 * Every dated thing the dashboard reads, newest first: a paper added, a standing proposition made, a run recorded, a
 * member joined, and a day's standing votes folded into one event led by its latest voter. A record with no timestamp has
 * no place in time and is left out.
 */
export function activityEvents(topicId: string, records: TopicRecords): ActivityEvent[] {
  const base = `/topics/${topicId}`;
  const events: ActivityEvent[] = [];
  const add = (event: Omit<ActivityEvent, "at" | "count" | "people"> & { time: number; count?: number; people?: number }) => {
    if (Number.isNaN(event.time)) return;
    const { time, count = 1, people = 1, ...rest } = event;
    events.push({ ...rest, at: new Date(time), count, people });
  };

  for (const paper of records.papers)
    add({ key: `paper-${paper.id}`, kind: "paper", time: timeOf(paper.recorded), actorId: paper.authorId, to: `${base}/topic-papers`, paperId: paper.id });

  for (const prop of records.props) {
    const type = prop.content?.type;
    if (prop.removal || !type || type === Prop_Type.Unspecified) continue;
    add({ key: `prop-${prop.id}`, kind: "proposition", time: timeOf(prop.recorded), actorId: prop.authorId, to: pageOfProp(type, base), propType: type });
  }

  const typeOf = new Map(records.props.map((prop) => [prop.id, prop.content?.type]));
  const days = new Map<string, { time: number; actorId: string | undefined; propId: string | undefined; count: number; voters: Set<string | undefined> }>();
  for (const vote of records.votes) {
    const time = timeOf(vote.recorded);
    if (vote.removal || Number.isNaN(time)) continue;
    const day = new Date(time).toISOString().slice(0, 10);
    const held = days.get(day) ?? { time: -Infinity, actorId: undefined, propId: undefined, count: 0, voters: new Set() };
    held.count += 1;
    held.voters.add(vote.content?.userId);
    if (time >= held.time) Object.assign(held, { time, actorId: vote.content?.userId, propId: vote.content?.propId });
    days.set(day, held);
  }
  for (const [day, held] of days)
    add({
      key: `votes-${day}`,
      kind: "vote",
      time: held.time,
      actorId: held.actorId,
      count: held.count,
      people: held.voters.size,
      to: pageOfProp(held.propId ? typeOf.get(held.propId) : undefined, base),
    });

  for (const run of records.runs)
    add({ key: `run-${run.id}`, kind: "run", time: timeOf(run.recorded), actorId: run.userId, to: `${base}/topic-review/schema` });

  for (const member of records.members)
    add({ key: `member-${member.id}`, kind: "member", time: timeOf(member.joined), actorId: member.id, to: `${base}/topic-contributors` });

  return events.sort((a, b) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key));
}

/** The Monday, at 00:00 UTC, of the week holding `date`. */
export function weekStart(date: Date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY);
}

export type Bin = { start: Date; counts: Record<Kind, number> };

/** The last `weeks` weeks, oldest first, each with what its events count by kind; events outside them are not binned. */
export function weeklyBins(events: readonly ActivityEvent[], now: Date, weeks = WEEKS): Bin[] {
  const last = weekStart(now).getTime();
  const first = last - (weeks - 1) * WEEK;
  const bins: Bin[] = Array.from({ length: weeks }, (_, i) => ({
    start: new Date(first + i * WEEK),
    counts: { paper: 0, proposition: 0, vote: 0, run: 0, member: 0 },
  }));
  for (const event of events) {
    const bin = bins[Math.floor((weekStart(event.at).getTime() - first) / WEEK)];
    if (bin) bin.counts[event.kind] += event.count;
  }
  return bins;
}

/** A bar's segment: `count` of `kind` stacked from `from` to `to` in `bins[week]`. */
export type Segment = { week: number; kind: Kind; count: number; from: number; to: number };

/** Each non-empty segment of each bar, week by week, a bar's kinds stacked in `KINDS`' order from the bottom. */
export function segments(bins: readonly Bin[]): Segment[] {
  return bins.flatMap((bin, week) => {
    let from = 0;
    return KINDS.flatMap((kind) => {
      const count = bin.counts[kind];
      if (count === 0) return [];
      const segment = { week, kind, count, from, to: from + count };
      from += count;
      return [segment];
    });
  });
}

/** How long before `now` `at` was, as a reader says it. */
export function ago(at: Date, now: Date) {
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return rtf.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return rtf.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return rtf.format(-days, "day");
  if (days < 30) return rtf.format(-Math.floor(days / 7), "week");
  if (days < 365) return rtf.format(-Math.floor(days / 30), "month");
  return rtf.format(-Math.floor(days / 365), "year");
}
