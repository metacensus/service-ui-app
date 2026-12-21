import { SearchInput } from "@metacensus/library-ui";

const count = (n: number) => n.toLocaleString("en-US");

/** The search of a long list of labels; `what` names the list. */
export function ListSearch({ what, query, onChange }: { what: string; query: string; onChange: (query: string) => void }) {
  return (
    <div data-obstacle>
      <SearchInput aria-label={`Search ${what}`} placeholder={`Search ${what}`} value={query} onChange={onChange} className="md:w-64" />
    </div>
  );
}

/** Opens what a long list holds back: `unsettled` when it is not yet counted, and otherwise unused. */
export function ListDisclosure({
  held,
  unsettled,
  open,
  onToggle,
}: {
  held: number;
  unsettled: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      aria-expanded={open}
      className="cursor-pointer border-b border-dotted border-mc-ink-secondary bg-transparent p-0 text-xs text-foreground hover:border-mc-blue-mid hover:text-mc-tint-blue-ink focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      data-obstacle
      type="button"
      onClick={onToggle}
    >
      {`Show ${count(held)} ${unsettled ? "not counted" : "unused"}`}
    </button>
  );
}

/** What a search's cap left out. */
export function MoreMatches({ hidden }: { hidden: number }) {
  return (
    <p className="text-xs text-muted-foreground" data-obstacle>
      {`${count(hidden)} more match; type more to narrow`}
    </p>
  );
}
