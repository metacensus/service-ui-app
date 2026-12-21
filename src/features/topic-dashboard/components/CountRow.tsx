import { useRouterLink } from "@/lib/routerLink";
import type { Tile } from "../model/counts";

/** One tile per page of the topic: its count and unit, and when it last moved, linking to the page. */
const CountRow = ({ tiles }: { tiles: Tile[] }) => {
  const routerLink = useRouterLink();
  return (
    <ul aria-label="The topic's pages" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {tiles.map((tile) => {
        const { href, linkProps } = routerLink(tile.to);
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
              <span className="text-xs text-muted-foreground">{tile.subline}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
};

export default CountRow;
