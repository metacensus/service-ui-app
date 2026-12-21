import { useRouterLink } from "@/lib/routerLink";
import { Button } from "@metacensus/library-ui";
import { RECORD_NAMES, type RecordKind, type Tile } from "../model/counts";

type Props = {
  tiles: Tile[];
  /** Whether the read of `kind` failed, as against one still arriving. */
  failed: (kind: RecordKind) => boolean;
  /** Asks again for the failed reads among `kinds`. */
  retry: (kinds: readonly RecordKind[]) => () => void;
};

/** One tile per page of the topic: its count and unit, and when it last moved, linking to the page; a tile whose read failed says so in its own place, with a retry. */
const CountRow = ({ tiles, failed, retry }: Props) => {
  const routerLink = useRouterLink();
  return (
    <ul aria-label="The topic's pages" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {tiles.map((tile) => {
        const { href, linkProps } = routerLink(tile.to);
        const lost = tile.missing.filter(failed);
        return (
          <li key={tile.to}>
            <a
              href={href}
              {...linkProps}
              className="flex h-full flex-col gap-1 rounded-lg border border-border bg-card px-4 py-3 hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="text-sm font-semibold [overflow-wrap:anywhere]">{tile.name}</span>
              {tile.count !== null && (
                <span className="text-2xl font-semibold tabular-nums leading-tight">
                  {tile.count} <span className="text-sm font-normal text-muted-foreground">{tile.unit}</span>
                </span>
              )}
              <span className="text-xs text-muted-foreground">
                {tile.missing.length === 0 ? tile.subline : lost.length > 0 ? `Could not load the ${lost.map((kind) => RECORD_NAMES[kind]).join(" or ")}` : "Loading"}
              </span>
            </a>
            {lost.length > 0 && (
              <Button variant="text" onClick={retry(lost)}>
                Try again
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default CountRow;
