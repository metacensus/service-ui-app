import { Fragment, type ReactNode } from "react";
import { Tooltip, type IconProps } from "@metacensus/library-ui";

import { cn } from "@/lib/utils";
import type { ColumnKind } from "../../model/schemaColumns";

/** What a schema's fields, wordings and values are, drawn from the objects they stand for. */
export type Kind = "field" | "wording" | "value";
/** What a rows grid's cell holds. */
export type Mark = "read" | "printed" | "waiting" | "gap" | "number" | "text";

/** Same markup as library-ui's icon, on a 16 grid. */
function glyph(name: string, paths: ReactNode) {
  function Glyph({ label, className, ...props }: IconProps) {
    return (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
        {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
        className={className ? `mc-icon ${className}` : "mc-icon"}
      >
        {paths}
      </svg>
    );
  }
  Glyph.displayName = name;
  return Glyph;
}

const TAG = "M1.75 4.5A1.5 1.5 0 0 1 3.25 3h6.6a1.5 1.5 0 0 1 1.06.44l3.6 3.6a1.36 1.36 0 0 1 0 1.92l-3.6 3.6a1.5 1.5 0 0 1-1.06.44h-6.6a1.5 1.5 0 0 1-1.5-1.5z";

const quote = (
  <>
    <circle cx="4.75" cy="10.25" r="2.25" fill="currentColor" />
    <path d="M2.5 10.25C2.5 7 4 4.75 6.75 3.75" />
    <circle cx="11.25" cy="10.25" r="2.25" fill="currentColor" />
    <path d="M9 10.25C9 7 10.5 4.75 13.25 3.75" />
  </>
);

/** A ruled table with one head cell filled in. */
const FieldIcon = glyph(
  "FieldIcon",
  <>
    <rect x="1.75" y="2.25" width="12.5" height="11.5" rx="1.5" />
    <path d="M6 2.25h4v3.5H6z" fill="currentColor" />
    <path d="M1.75 5.75h12.5" />
    <path d="M1.75 9.75h12.5" />
    <path d="M6 2.25v11.5" />
    <path d="M10 2.25v11.5" />
  </>,
);
/** The printed opening quotation mark. */
const WordingIcon = glyph("WordingIcon", quote);
/** A luggage tag: a label with a hole. */
const ValueIcon = glyph(
  "ValueIcon",
  <>
    <path d={TAG} />
    <circle cx="10.25" cy="8" r="1.5" />
  </>,
);
/** The tag filled, its hole cut clear. */
const ReadIcon = glyph(
  "ReadIcon",
  <path
    fill="currentColor"
    fillRule="evenodd"
    d={`${TAG}M10.25 5.75a2.25 2.25 0 1 0 0 4.5a2.25 2.25 0 1 0 0-4.5z`}
  />,
);
/** An hourglass with its sand running. */
const WaitingIcon = glyph(
  "WaitingIcon",
  <>
    <path d="M3.5 1.75h9" />
    <path d="M3.5 14.25h9" />
    <path d="M4.75 1.75c0 3.25 3.25 4.25 3.25 6.25s-3.25 3-3.25 6.25" />
    <path d="M11.25 1.75c0 3.25-3.25 4.25-3.25 6.25s3.25 3 3.25 6.25" />
    <path d="M5.75 13.5 8 11l2.25 2.5z" fill="currentColor" />
  </>,
);
/** An empty dashed slot with a sticky note left in it. */
const GapIcon = glyph(
  "GapIcon",
  <>
    <rect x="1.75" y="1.75" width="12.5" height="12.5" rx="1.5" strokeDasharray="2 2.25" />
    <path d="M6.25 6.25h4.5v2.5l-2 2h-2.5z" fill="currentColor" />
  </>,
);
/** The number sign. */
const NumberIcon = glyph(
  "NumberIcon",
  <>
    <path d="M6.5 2.25 5 13.75" />
    <path d="M11 2.25 9.5 13.75" />
    <path d="M2.75 5.75h11" />
    <path d="M2.25 10.25h11" />
  </>,
);
/** A page of running type, its last line short. */
const TextIcon = glyph(
  "TextIcon",
  <>
    <path d="M2.25 3.75h11.5" />
    <path d="M2.25 8h11.5" />
    <path d="M2.25 12.25h7" />
  </>,
);

type Entry = { label: string; className: string; Icon: ReturnType<typeof glyph>; box?: string };

/** Each kind and mark: its words, its library-ui role as a Tailwind class, its icon, and a box where it sits in one. */
export const KINDS: Record<Kind | Mark, Entry> = {
  field: { label: "field", className: "text-mc-ink", Icon: FieldIcon, box: "border border-mc-tint-grey-ink bg-mc-tint-grey-fill text-mc-tint-grey-ink" },
  wording: { label: "printed wording", className: "text-mc-code", Icon: WordingIcon, box: "border border-mc-tint-blue-ink bg-mc-tint-blue-fill text-mc-tint-blue-ink" },
  value: { label: "value", className: "text-mc-ink-accent", Icon: ValueIcon, box: "border border-mc-tint-purple-ink bg-mc-tint-purple-fill text-mc-tint-purple-ink" },
  read: { label: "read into a value", className: "text-mc-ink-accent", Icon: ReadIcon },
  printed: { label: "printed, not read", className: "text-mc-code", Icon: WordingIcon },
  waiting: { label: "waiting for a value", className: "text-mc-series-2", Icon: WaitingIcon },
  gap: { label: "gap", className: "text-mc-series-3", Icon: GapIcon },
  number: { label: "number", className: "text-mc-ink", Icon: NumberIcon },
  text: { label: "text", className: "text-mc-ink", Icon: TextIcon },
};

/** A kind's or mark's icon, named and coloured. */
export function KindIcon({ of, ...props }: { of: Kind | Mark } & Omit<IconProps, "label">) {
  const { label, className, Icon } = KINDS[of];
  return <Icon {...props} label={label} className={`${className} ${props.className ?? ""}`.trim()} />;
}

/** A mark with no button of its own: its icon, with its word on hover and focus, and no Tab stop. */
export function KindTip({ of }: { of: Kind | Mark }) {
  return (
    <Tooltip label={KINDS[of].label}>
      <KindIcon of={of} tabIndex={-1} />
    </Tooltip>
  );
}

/** One line of a preview's facts: its key, then its value. */
export type Row = [key: ReactNode, value: ReactNode];

/**
 * Every preview's shape on the Schema page: the thing's whole `name`, then its
 * facts as key and value rows. `of` is a kind or mark of `KINDS`, or `column`,
 * a column kind of `COLUMN_KINDS`, drawn as its strip's swatch; it makes the
 * first row, "Kind". `rows` follow it, and `children` follow the rows for what
 * is not a fact. A thing with no kind, a table, goes straight from its name to
 * its rows.
 */
export function Details({ name, of, column, rows = [], children }: { name: ReactNode; rows?: Row[]; children?: ReactNode } & ({ of: Kind | Mark; column?: never } | { column: ColumnKind; of?: never } | { of?: never; column?: never })) {
  const kind = of ? KINDS[of] : column ? COLUMN_KINDS[column] : undefined;
  const Icon = of && KINDS[of].Icon;
  return (
    <div className="flex max-w-sm flex-col gap-1.5 text-sm" data-details="">
      <span className="text-xs font-medium break-words">{name}</span>
      {(kind || rows.length > 0) && (
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs" data-details-rows="">
          {kind && (
            <>
              <dt className="text-muted-foreground">Kind</dt>
              <dd className="m-0 flex items-center gap-1.5 [--mc-icon-size:14px]" data-details-kind="">
                {Icon ? <Icon className={kind.className} /> : <span aria-hidden="true" className={`inline-block h-3 w-[3px] bg-current ${kind.className}`} />}
                {kind.label}
              </dd>
            </>
          )}
          {rows.map(([key, value], i) => (
            <Fragment key={i}>
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="m-0 break-words">{value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {children}
    </div>
  );
}

/**
 * What a column of a table card's strip holds: its words, for the strip's
 * legend, and its library-ui role as a Tailwind class. Number takes the
 * lightest blue that clears 3:1 on the light card, `--mc-blue-mid` (3.08:1),
 * which is also the dark series colour; the others clear 3:1 as roles.
 */
export const COLUMN_KINDS: Record<ColumnKind, { label: string; className: string }> = {
  key: { label: "key field", className: "text-mc-ink" },
  term: { label: "vocabulary field", className: "text-mc-line-accent" },
  computed: { label: "computed field", className: "text-mc-series-3" },
  number: { label: "number", className: "text-mc-blue-mid" },
  text: { label: "text", className: "text-mc-line-input" },
};

/** A tick's classes: its kind's colour, tall and solid where filled, short and hollow where not. */
export const tickClass = (kind: ColumnKind, filled: boolean) =>
  cn("shrink-0", COLUMN_KINDS[kind].className, filled ? "h-3 bg-current" : "h-2 bg-current/25 shadow-[inset_0_0_0_1px_currentColor]");
