import { EmptyState } from "@metacensus/library-ui";
import { useLocation } from "@tanstack/react-router";
import { useRouterLink } from "@/lib/routerLink";
import type { NoRunWhy } from "./runModel";

const WORDS: Record<NoRunWhy, { title: string; body: string }> = {
  none: { title: "No run yet.", body: "A run appears here once the topic's papers are extracted." },
  unsealed: { title: "No sealed run yet.", body: "A run is shown here once it is sealed." },
  unknown: { title: "Unknown run.", body: "This topic has no run by the name in the address." },
};

/** What a page says when no run is selected; an unknown run offers this page, without its `run`, which reads the newest sealed run. */
export function NoRun({ why = "none" }: { why?: NoRunWhy }) {
  const here = useLocation({ select: (location) => ({ pathname: decodeURIComponent(location.pathname), searchStr: location.searchStr }) });
  const rest = new URLSearchParams(here.searchStr);
  rest.delete("run");
  const newest = useRouterLink()(here.pathname + (rest.size > 0 ? `?${rest}` : ""));
  const { title, body } = WORDS[why];
  return (
    <EmptyState title={title}>
      {body}
      {why === "unknown" && (
        <>
          {" "}
          <a href={newest.href} {...newest.linkProps} className="underline">
            Show the newest sealed run
          </a>
        </>
      )}
    </EmptyState>
  );
}
