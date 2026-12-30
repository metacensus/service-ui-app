import { useId, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { listLabels } from "@/features/reviewer-workspace/model/labelList";
import { ListDisclosure, ListSearch, MoreMatches } from "../LongListControls";
import {
  categoryCountOf,
  type CategoryCount,
  type CategoryDef,
  type CategoryList,
  type PaperIndex,
  type TermColor,
} from "@/features/reviewer-workspace/model/schemaSelect";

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
            : "border-foreground bg-card text-foreground"
          : `bg-card hover:border-mc-ink-secondary hover:bg-secondary/50 ${muted ? "text-muted-foreground" : "text-foreground"}`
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
 * A group's lists, each under a heading naming the fields that hold it where the group holds two or more.
 * The headings sit one level below the page's `h1`, which heads the Category step; each list's section is
 * labelled by its heading through an id of this instance and the list's position, whatever the names hold.
 */
export function CategoryChips({ lists, ...rest }: { lists: CategoryList[] } & Omit<ListChipsProps, "categories">) {
  const base = useId();
  if (lists.length < 2) return <ListChips categories={lists[0]?.categories ?? []} {...rest} />;
  return (
    <div className="flex flex-col gap-4">
      {lists.map((list, index) => (
        <section key={list.vocabulary} aria-labelledby={`${base}-list-${index}`} className="flex flex-col items-start gap-2">
          <h2 id={`${base}-list-${index}`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {list.fields.join(", ")}
          </h2>
          <ListChips categories={list.categories} {...rest} />
        </section>
      ))}
    </div>
  );
}

type ListChipsProps = {
  categories: CategoryDef[];
  group: string;
  allPapers: PaperIndex[];
  scoped: PaperIndex[];
  chosen: string[];
  colorOf: (key: string) => TermColor | undefined;
  /** A paper's result could not be read, so its categories stay not counted. */
  readFailed: boolean;
  onToggle: (key: string) => void;
};

/**
 * One list's chips. A long list leads with the categories some paper holds, most papers first, and
 * holds the rest behind a disclosure; its search lists the matches, held or not.
 */
function ListChips({
  categories,
  group,
  allPapers,
  scoped,
  chosen,
  colorOf,
  readFailed,
  onToggle,
}: ListChipsProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const counts = useMemo(
    () => new Map(categories.map((category) => [category.key, categoryCountOf(allPapers, scoped, group, category.key)])),
    [categories, allPapers, scoped, group]
  );
  const uses = (category: CategoryDef) => {
    const { papers, elsewhere } = counts.get(category.key)!;
    return papers === undefined ? (elsewhere > 0 ? elsewhere : undefined) : papers + elsewhere;
  };
  const { lead, rest, long, hidden } = listLabels(categories, uses, { query, pinned: chosen });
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
    <div className="flex flex-col items-start gap-2">
      {long && <ListSearch what="categories" query={query} onChange={setQuery} />}
      <div className="flex flex-wrap gap-2">
        {lead.map(chip)}
        {open && rest.map(chip)}
      </div>
      {hidden > 0 && <MoreMatches hidden={hidden} />}
      {rest.length > 0 && (
        <ListDisclosure
          held={rest.length}
          open={open}
          unsettled={rest.some((category) => uses(category) === undefined)}
          onToggle={() => setOpen(!open)}
        />
      )}
    </div>
  );
}
