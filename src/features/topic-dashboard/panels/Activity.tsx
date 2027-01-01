import { useExtractionTab } from "@/features/extraction";
import { memberName, useUsers } from "@/features/members";
import { PaperLink } from "@/features/papers";
import { useRouterLink } from "@/lib/routerLink";
import {
  Axis,
  Button,
  Card,
  ChartFrame,
  ChartMark,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  ReferenceLine,
  counted,
  longDate,
  scaleLinear,
  scaleTime,
  shortDate,
} from "@metacensus/library-ui";
import { useId, useState, type ReactNode } from "react";
import { useTopicRecords } from "../data/frame";
import {
  activityEvents,
  ago,
  FEED,
  KINDS,
  segments,
  UNITS,
  WEEKS,
  weeklyBins,
  type ActivityEvent,
  type Bin,
  type Kind,
} from "../model/activity";
import { DATED_READS, PROP_KINDS, RECORD_NAMES } from "../model/counts";
import { pagesOf } from "../model/pages";
import { isNewer, type Since } from "../model/since";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const count = (n: number, kind: Kind) => counted(n, UNITS[kind].one, UNITS[kind].many);

/** How each kind is drawn: a series colour, and the members' bars also hatched so five kinds read apart in four inks. */
const DRAWN: Record<Kind, { series: 1 | 2 | 3 | "ink"; hatched?: boolean }> = {
  paper: { series: 1 },
  proposition: { series: 2 },
  vote: { series: 3 },
  run: { series: "ink" },
  member: { series: "ink", hatched: true },
};

const Swatch = ({ kind, pattern }: { kind: Kind; pattern: string }) => (
  <svg width="12" height="12" aria-hidden="true" focusable="false">
    <rect width="12" height="12" {...fill(kind, pattern)} />
  </svg>
);

/** The attributes that paint a kind's bar, its outline in the surface colour so that neighbours stay apart. */
function fill(kind: Kind, pattern: string) {
  const { series, hatched } = DRAWN[kind];
  return hatched
    ? { className: "mc-chart-series-ink", fill: `url(#${pattern})`, style: { stroke: "currentColor", strokeWidth: 1.5 } }
    : { className: `mc-chart-point mc-chart-series-${series}`, style: { stroke: "var(--mc-surface)", strokeWidth: 1 } };
}

/** The last weeks' events by kind, each bar stacked by kind, with a dashed line where the reader last acted. */
const Chart = ({ bins, since }: { bins: Bin[]; since: Since | null }) => {
  const pattern = `hatch${useId().replace(/\W/g, "")}`;
  const parts = segments(bins);
  const peak = Math.max(...bins.map((bin) => KINDS.reduce((sum, kind) => sum + bin.counts[kind], 0)));
  const present = KINDS.filter((kind) => parts.some((part) => part.kind === kind));
  const marks = parts.map((part) => `${count(part.count, part.kind)}, week of ${longDate(bins[part.week].start)}`);
  const first = bins[0].start;
  const end = new Date(bins[bins.length - 1].start.getTime() + WEEK);

  return (
    <ChartFrame
      label={`Events per week, last ${WEEKS} weeks`}
      height={240}
      marks={marks}
      legend={
        <ul aria-label="Kinds of event" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {present.map((kind) => (
            <li key={kind} className="flex items-center gap-1.5">
              <Swatch kind={kind} pattern={pattern} />
              {UNITS[kind].title}
            </li>
          ))}
        </ul>
      }
      table={
        <table>
          <thead>
            <tr>
              <th>Week of</th>
              {KINDS.map((kind) => (
                <th key={kind}>{UNITS[kind].title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bins.map((bin) => (
              <tr key={bin.start.toISOString()}>
                <td>{longDate(bin.start)}</td>
                {KINDS.map((kind) => (
                  <td key={kind}>{bin.counts[kind]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      {(plot) => {
        const x = scaleTime([first, end], [0, plot.width]);
        const y = scaleLinear([0, peak], [plot.height, 0], { nice: true });
        const step = x(new Date(first.getTime() + WEEK)) - x(first);
        const gap = Math.min(3, step / 4);
        return (
          <>
            <defs>
              <g className="mc-chart-series-ink">
                <pattern id={pattern} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="2" />
                </pattern>
              </g>
            </defs>
            <Axis scale={y} side="left" ticks={y.ticks().filter(Number.isInteger)} grid />
            <Axis scale={x} side="bottom" format={(date: Date) => shortDate(date)} plot={plot} />
            {parts.map((part, i) => {
              const left = x(bins[part.week].start) + gap / 2;
              const top = y(part.to);
              const rect = { x: left, y: top, width: step - gap, height: y(part.from) - top };
              return (
                <ChartMark key={`${part.week}-${part.kind}`} index={i} hit={rect}>
                  <rect {...rect} {...fill(part.kind, pattern)} />
                </ChartMark>
              );
            })}
            {since && since.at >= first && since.at <= end && <ReferenceLine x={x(since.at)} label="Since" />}
          </>
        );
      }}
    </ChartFrame>
  );
};

/** What an event says, from the person who did it; the thing done is a link to where it is. */
function Sentence({ topicId, event, who, to }: { topicId: string; event: ActivityEvent; who: string; to: ReactNode }) {
  switch (event.kind) {
    case "paper":
      return (
        <>
          {who} added <PaperLink topicId={topicId} paperId={event.paperId ?? ""} />
        </>
      );
    case "proposition":
      return (
        <>
          {who} made {to}
        </>
      );
    case "vote": {
      const others = event.people - 1;
      return (
        <>
          {who}
          {others > 0 && ` and ${counted(others, "other", "others")}`} cast {to}
        </>
      );
    }
    case "run":
      return (
        <>
          {who} recorded {to}
        </>
      );
    case "member":
      return (
        <>
          {who} joined the {to}
        </>
      );
  }
}

/** The label of an event's link: the thing, counted where it is many. */
const objectOf = (event: ActivityEvent) =>
  ({
    paper: "",
    proposition: `a ${event.propType ? PROP_KINDS[event.propType as keyof typeof PROP_KINDS].one : "proposition"}`,
    vote: count(event.count, "vote"),
    run: "a run",
    member: "group",
  })[event.kind];

/** The newest events, each the actor, what they did and how long ago, those since the reader last acted marked. */
const Feed = ({ topicId, events, since, now, nameOf }: { topicId: string; events: ActivityEvent[]; since: Since | null; now: Date; nameOf: (id: string | undefined) => string }) => {
  const routerLink = useRouterLink();
  return (
    <ol aria-label="Recent events" className="flex min-w-0 flex-col gap-3 text-sm [overflow-wrap:anywhere]">
      {events.slice(0, FEED).map((event) => {
        const link = event.to ? routerLink(event.to) : undefined;
        const to = link ? (
          <a href={link.href} {...link.linkProps} className="underline underline-offset-2">
            {objectOf(event)}
          </a>
        ) : (
          objectOf(event)
        );
        return (
          <li key={event.key} className="flex flex-wrap items-baseline gap-x-2">
            <span>
              <Sentence topicId={topicId} event={event} who={nameOf(event.actorId)} to={to} />
            </span>
            <time dateTime={event.at.toISOString()} title={longDate(event.at)} className="text-xs text-muted-foreground">
              {ago(event.at, now)}
            </time>
            {since && isNewer(event.at.toISOString(), since) && <Chip family="purple">New</Chip>}
          </li>
        );
      })}
    </ol>
  );
};

/** The topic's activity by week and its newest events, both from the dates its records carry; a read that failed leaves its events out and says so, with a retry. */
const Activity = ({ topicId }: { topicId: string }) => {
  const { records, since, userId, reads, retry } = useTopicRecords(topicId);
  const extraction = useExtractionTab(topicId);
  const users = useUsers();
  const routerLink = useRouterLink();
  const [now] = useState(() => new Date());
  const papers = routerLink(pagesOf(topicId).papers);

  const nameOf = (id: string | undefined) =>
    id === undefined ? "Someone" : id === userId ? "You" : memberName({ id, user: users.data?.find((user) => user.id === id), userPending: users.isPending });

  const lost = DATED_READS.filter((kind) => reads[kind].isError);
  const pending = DATED_READS.some((kind) => reads[kind].isPending);
  const view = () => {
    const events = activityEvents(topicId, records, extraction);
    const bins = weeklyBins(events, now);
    return (
      <div className="flex flex-col gap-4">
        {lost.map((kind) => (
          <ErrorState key={kind} onRetry={retry([kind])}>
            Could not load the {RECORD_NAMES[kind]}, so their events are left out.
          </ErrorState>
        ))}
        {events.length === 0 ? (
          lost.length === 0 && (
            <EmptyState
              action={
                <Button variant="secondary" href={papers.href} {...papers.linkProps}>
                  Go to papers
                </Button>
              }
             title="Activity starts once papers are added to this topic." />
          )
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-2">
              {segments(bins).length > 0 ? (
                <Chart bins={bins} since={since} />
              ) : (
                <EmptyState title={`Nothing was added, made, voted or recorded in the last ${WEEKS} weeks.`} />
              )}
            </div>
            <Feed topicId={topicId} events={events} since={since} now={now} nameOf={nameOf} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="lg:col-span-2">
      <Card title="Activity" level={2}>
        <LoadingState
          label="Loading the topic's activity"
          loading={pending || DATED_READS.some((kind) => reads[kind].isFetching)}
        >
          {!pending && view()}
        </LoadingState>
      </Card>
    </div>
  );
};

export default Activity;
