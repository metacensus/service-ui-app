import { PaperLink } from "@/features/papers";
import type { OpenLine as Line } from "@/features/topic-dashboard/model/open";
import type { LinkProps } from "@metacensus/library-ui";

type Link = (to: string) => { href: string; linkProps: LinkProps };

/** A line's count and unit open the entries it counts; its page's name leads to where they are done. */
export function OpenLine({ topicId, line, link }: { topicId: string; line: Line; link: Link }) {
  const page = link(line.to);
  return (
    <li className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer">
            <span className="text-lg font-semibold tabular-nums">{line.count}</span> {line.unit}
          </summary>
          <ul className="mt-1 flex flex-col gap-1 pl-4 text-sm [overflow-wrap:anywhere]">
            {line.entries.map((entry) => {
              const target = link(entry.to);
              return (
                <li key={entry.key}>
                  {entry.paperId ? (
                    <>
                      {entry.label}{" "}
                      <PaperLink topicId={topicId} paperId={entry.paperId} href={entry.to} />
                    </>
                  ) : (
                    <a href={target.href} {...target.linkProps}>
                      {entry.label}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
        <a href={page.href} {...page.linkProps} className="text-sm">
          Open {line.page}
        </a>
      </div>
    </li>
  );
}
