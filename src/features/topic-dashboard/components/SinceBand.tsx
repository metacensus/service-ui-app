import { useRouterLink } from "@/lib/routerLink";
import { Button } from "@metacensus/library-ui";
import { RECORD_NAMES, type BandItem, type RecordKind } from "../model/counts";

type Props = {
  /** When the reader last acted; absent until the votes and members it comes from have arrived. */
  label: string | undefined;
  items: BandItem[];
  /** The reads the band still lacks, each marked failed or still arriving. */
  unread: { kind: RecordKind; failed: boolean }[];
  /** Asks again for the failed read of `kind`. */
  retry: (kind: RecordKind) => () => void;
};

/** What is new in the topic since the reader last acted, each count linking to the page that holds it; a count whose read failed says so in its own place, with a retry. */
const SinceBand = ({ label, items, unread, retry }: Props) => {
  const routerLink = useRouterLink();
  const arriving = unread.filter(({ failed }) => !failed);
  return (
    <section aria-label="New in this topic" className="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-4 py-3">
      <h2 className="text-sm font-semibold">{label ?? "New in this topic"}</h2>
      {label !== undefined && items.length === 0 && unread.length === 0 && (
        <p className="text-sm text-muted-foreground">No papers, propositions, votes, runs or members were added.</p>
      )}
      <ul className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm [overflow-wrap:anywhere]">
        {items.map((item) => {
          const { href, linkProps } = routerLink(item.to);
          return (
            <li key={item.key}>
              <a href={href} {...linkProps} className="underline underline-offset-2">
                {item.text}
              </a>
            </li>
          );
        })}
        {unread
          .filter(({ failed }) => failed)
          .map(({ kind }) => (
            <li key={kind} className="flex items-baseline gap-1">
              Could not load the {RECORD_NAMES[kind]}.
              <Button variant="text" onClick={retry(kind)}>
                Try again
              </Button>
            </li>
          ))}
        {arriving.length > 0 && <li className="text-muted-foreground">Loading the {arriving.map(({ kind }) => RECORD_NAMES[kind]).join(", ")}</li>}
      </ul>
    </section>
  );
};

export default SinceBand;
