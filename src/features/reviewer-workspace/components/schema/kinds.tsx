import type { ReactNode } from "react";
import type { IconProps } from "@metacensus/library-ui";

/** What a schema's fields, wordings and values are, drawn from the objects they stand for. */
export type Kind = "field" | "wording" | "value";
/** What a rows grid's cell holds. */
export type Mark = "read" | "printed" | "waiting" | "gap" | "number" | "text";

/** The words a reader meets for each kind and mark. */
export const KIND_LABEL: Record<Kind, string> = { field: "field", wording: "printed wording", value: "value" };
export const MARK_LABEL: Record<Mark, string> = {
  read: "read into a value",
  printed: "printed, not read",
  waiting: "waiting for a value",
  gap: "gap with a reason",
  number: "number",
  text: "text",
};

/** Library-ui roles as Tailwind classes; `--mc-series-3` is the sticky note's ochre and only ever colours a glyph. */
export const KIND_CLASS: Record<Kind, string> = {
  field: "text-mc-ink",
  wording: "text-mc-code",
  value: "text-mc-ink-accent",
};
export const MARK_CLASS: Record<Mark, string> = {
  read: "text-mc-ink-accent",
  printed: "text-mc-code",
  waiting: "text-mc-series-2",
  gap: "text-mc-series-3",
  number: "text-mc-ink",
  text: "text-mc-ink",
};
/** A value's box, as a tag chip sits in a card. */
export const VALUE_BOX_CLASS = "bg-mc-tint-purple-fill";

/** The drawing grid is 16 with a 1.5 stroke, which library-ui's own icon base cannot be handed since the package does not export it; the markup and `label` semantics are the same. */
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
export const FieldIcon = glyph(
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
export const WordingIcon = glyph("WordingIcon", quote);
/** A luggage tag: a label with a hole. */
export const ValueIcon = glyph(
  "ValueIcon",
  <>
    <path d={TAG} />
    <circle cx="10.25" cy="8" r="1.5" />
  </>,
);
/** The tag filled, its hole cut clear. */
export const ReadIcon = glyph(
  "ReadIcon",
  <path
    fill="currentColor"
    fillRule="evenodd"
    d={`${TAG}M10.25 5.75a2.25 2.25 0 1 0 0 4.5a2.25 2.25 0 1 0 0-4.5z`}
  />,
);
/** The quotation mark with no tag. */
export const PrintedIcon = glyph("PrintedIcon", quote);
/** An hourglass with its sand running. */
export const WaitingIcon = glyph(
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
export const GapIcon = glyph(
  "GapIcon",
  <>
    <rect x="1.75" y="1.75" width="12.5" height="12.5" rx="1.5" strokeDasharray="2 2.25" />
    <path d="M6.25 6.25h4.5v2.5l-2 2h-2.5z" fill="currentColor" />
  </>,
);
/** The number sign. */
export const NumberIcon = glyph(
  "NumberIcon",
  <>
    <path d="M6.5 2.25 5 13.75" />
    <path d="M11 2.25 9.5 13.75" />
    <path d="M2.75 5.75h11" />
    <path d="M2.25 10.25h11" />
  </>,
);
/** A page of running type, its last line short. */
export const TextIcon = glyph(
  "TextIcon",
  <>
    <path d="M2.25 3.75h11.5" />
    <path d="M2.25 8h11.5" />
    <path d="M2.25 12.25h7" />
  </>,
);

export const KIND_ICON: Record<Kind, typeof FieldIcon> = { field: FieldIcon, wording: WordingIcon, value: ValueIcon };
export const MARK_ICON: Record<Mark, typeof FieldIcon> = {
  read: ReadIcon,
  printed: PrintedIcon,
  waiting: WaitingIcon,
  gap: GapIcon,
  number: NumberIcon,
  text: TextIcon,
};

/** A kind's icon, named and coloured. */
export function KindIcon({ kind, ...props }: { kind: Kind } & Omit<IconProps, "label">) {
  const Icon = KIND_ICON[kind];
  return <Icon {...props} label={KIND_LABEL[kind]} className={`${KIND_CLASS[kind]} ${props.className ?? ""}`.trim()} />;
}

/** A mark's icon, named and coloured. */
export function MarkIcon({ mark, ...props }: { mark: Mark } & Omit<IconProps, "label">) {
  const Icon = MARK_ICON[mark];
  return <Icon {...props} label={MARK_LABEL[mark]} className={`${MARK_CLASS[mark]} ${props.className ?? ""}`.trim()} />;
}
