import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { SearchInput } from "@metacensus/library-ui";
import { LONG_LIST, listLabels } from "@/features/reviewer-workspace/model/labelList";
import {
  categoryCountOf,
  type CategoryCount,
  type CategoryDef,
  type PaperIndex,
  type TermColor,
} from "@/features/reviewer-workspace/model/schemaSelect";

/**
 * A selectable pill. Colored when it is itself a term (bubble color); dark outline when chosen but split into items.
 * Its count takes one of four shapes: held (the papers), not counted (a placeholder, pulsing while results arrive),
 * none (muted), elsewhere (muted, the papers outside scope ringed).
 */
function TermToggle({
  label,
  id,
  count: { papers, elsewhere },
  arriving,
  chosen,
  color,
  onClick,
}: {
  label: string;
  /** The entry's stored id. */
  id: string;
  count: CategoryCount;
  arriving: boolean;
  chosen: boolean;
  color?: TermColor;
  onClick: () => void;
}) {
  const muted = papers === 0;
  const others = `${elsewhere} ${elsewhere === 1 ? "other" : "others"}`;
  const [title, said] =
    papers === undefined
      ? ["Not counted yet", "not counted"]
      : papers > 0
        ? [`${papers} ${papers === 1 ? "paper" : "papers"} · stored as ${id}`, undefined]
        : elsewhere > 0
          ? // The ringed number follows the label in the name as on screen, which axe requires of a visible word.
            [`None in this paper · ${others}`, `${others}, none in this paper`]
          : ["None", "none"];
  const style = chosen && color ? { backgroundColor: color.soft, borderColor: color.dot, color: color.text } : undefined;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={said && `${label}, ${said}`}
      title={title}
      onClick={onClick}
      style={style}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
        muted ? "border-dashed border-muted-foreground/60" : ""
      } ${
        chosen
          ? color
            ? ""
            : "border-foreground bg-white text-foreground"
          : `bg-white hover:border-mc-ink-secondary hover:bg-secondary/50 ${muted ? "text-muted-foreground" : "text-foreground"}`
      }`}
    >
      {chosen && color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color.dot }} />}
      {chosen && !color && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0 truncate">{label}</span>
      {papers === undefined && (
        <span aria-hidden className={`h-2 w-4 shrink-0 rounded-sm bg-muted-foreground/30 ${arriving ? "motion-safe:animate-pulse" : ""}`} />
      )}
      {!!papers && <span className="shrink-0 text-xs tabular-nums opacity-60">{papers}</span>}
      {muted && elsewhere > 0 && (
        <>
          {/* A space between the label and the ring, so axe reads them as separate words; the flex row does not draw it. */}{" "}
          <span aria-hidden className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full border border-current px-1 text-xs tabular-nums">
            {elsewhere}
          </span>
        </>
      )}
    </button>
  );
}

/**
 * A category's chips. A long list leads with the categories some paper holds, most papers first, and
 * holds the rest behind a disclosure; its search lists the matches, held or not.
 */
export function CategoryChips({
  categories,
  group,
  allPapers,
  scoped,
  chosen,
  colorOf,
  readFailed,
  onToggle,
}: {
  categories: CategoryDef[];
  group: string;
  allPapers: PaperIndex[];
  scoped: PaperIndex[];
  chosen: string[];
  colorOf: (key: string) => TermColor | undefined;
  /** A paper's result could not be read, so its categories stay not counted. */
  readFailed: boolean;
  onToggle: (key: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const counts = useMemo(
    () => new Map(categories.map((category) => [category.key, categoryCountOf(allPapers, scoped, group, category.key)])),
    [categories, allPapers, scoped, group]
  );
  // Held in scope or outside it, or not known until a result is read.
  const uses = (category: CategoryDef) => {
    const { papers, elsewhere } = counts.get(category.key)!;
    return papers === undefined ? (elsewhere > 0 ? elsewhere : undefined) : papers + elsewhere;
  };
  const { lead, rest, matched, hidden, searching } = listLabels(categories.map((category) => ({ ...category, uses: uses(category) })), (category) => category.uses, { query, pinned: chosen });
  const searchable = categories.length > LONG_LIST;
  const unknown = rest.some((category) => category.uses === undefined);
  const chip = (category: CategoryDef) => (
    <TermToggle
      key={category.key}
      label={category.label}
      id={category.id}
      count={counts.get(category.key)!}
      arriving={!readFailed}
      chosen={chosen.includes(category.key)}
      color={colorOf(category.key)}
      onClick={() => onToggle(category.key)}
    />
  );
  return (
    <div className="flex flex-col gap-2">
      {searchable && (
        <SearchInput aria-label="Search categories" placeholder="Search categories" value={query} onChange={setQuery} className="md:w-64" />
      )}
      <div className="flex flex-wrap gap-2">
        {lead.map(chip)}
        {open && rest.map(chip)}
      </div>
      {searching && (matched === 0 || hidden > 0) && (
        <p role="status" className="text-xs text-muted-foreground">
          {matched === 0 ? "No category matches" : `${hidden} more match; type more to narrow`}
        </p>
      )}
      {rest.length > 0 && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="w-fit cursor-pointer border-b border-dotted border-mc-ink-secondary text-xs text-foreground hover:border-mc-blue-mid hover:text-mc-tint-blue-ink focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          {`${rest.length} ${unknown ? (readFailed ? "not counted" : "not counted yet") : "with no paper"}`}
        </button>
      )}
    </div>
  );
}
