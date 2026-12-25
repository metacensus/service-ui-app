"use client";

import { Tabs, type NavLink } from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import type { DataMode } from "@/features/reviewer-workspace/model/dataMode";
import { resultsIndexPath, runSearch, useResultsPapers, useRunParam, useSortParam } from "@/features/extraction";
import { reviewSearchFromData } from "@/features/reviewer-workspace/model/returnContext";
import { useLocation } from "@tanstack/react-router";

type ReviewSubNavProps = {
  topicId: string;
  dataMode?: DataMode | null;
};

const ReviewSubNav = ({ topicId, dataMode }: ReviewSubNavProps) => {
  const pathname = useLocation({ select: (location) => decodeURIComponent(location.pathname) });
  const searchParams = new URLSearchParams(useLocation({ select: (location) => location.searchStr }));
  const routerLink = useRouterLink();
  const base = `/topics/${topicId}/topic-review`;
  const reviewSearch = reviewSearchFromData(dataMode, searchParams);
  const hasResults = (useResultsPapers(topicId).data?.length ?? 0) > 0;
  const runParam = useRunParam();
  const run = runSearch(runParam);
  const results = runSearch(runParam, useSortParam());
  const withRun = (search: string) => (search && run ? `${search}&${run.slice(1)}` : search || run);
  const resultsPath = resultsIndexPath(topicId);
  const onResults = pathname === resultsPath || pathname.startsWith(`${resultsPath}/`);
  const sections = [
    { label: "Schema", path: `${base}/schema`, search: run },
    { label: "Data", path: `${base}/data`, search: run },
    { label: "Review", path: base, search: withRun(reviewSearch) },
    ...(hasResults || onResults ? [{ label: "Results", path: resultsPath, search: results }] : []),
  ];

  const activePath = sections
    .filter(({ path }) => pathname === path || pathname.startsWith(`${path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0]?.path;

  return (
    <Tabs
      label="Review sections"
      className="mt-6"
      links={sections.map(({ label, path, search }): NavLink => {
        const { href, linkProps } = routerLink(path + search);
        return { label, href, linkProps, current: activePath === path };
      })}
    />
  );
};

export default ReviewSubNav;
