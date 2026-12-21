import { useRouterLink } from "@/lib/routerLink";
import type { BandItem } from "../model/counts";

/** What is new in the topic since the reader last acted, each count linking to the page that holds it. */
const SinceBand = ({ label, items }: { label: string; items: BandItem[] }) => {
  const routerLink = useRouterLink();
  return (
    <section aria-label="New in this topic" className="flex flex-wrap items-baseline gap-x-4 gap-y-2 rounded-lg border border-border bg-card px-4 py-3">
      <h2 className="text-sm font-semibold">{label}</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No papers, propositions, votes, runs or members were added.</p>
      ) : (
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
        </ul>
      )}
    </section>
  );
};

export default SinceBand;
