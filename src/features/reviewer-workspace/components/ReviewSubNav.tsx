"use client";

import { EXTRACTION_TABS, extractionTabPath, tabOfPath, writeExtractionTab } from "@/lib/extractionTab";
import { useEffect } from "react";
import { Tabs, type NavLink } from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import type { DataMode } from "@/features/reviewer-workspace/model/dataMode";
import { RunControl, resultsIndexPath, runSearch, useResultsPapers, useRunParam, useSortParam } from "@/features/extraction";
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
  const searchOf = { review: withRun(reviewSearch), results, data: run, schema: run };
  const sections = EXTRACTION_TABS.filter(({ key }) => key !== "results" || hasResults || onResults).map(({ key, label }) => ({
    key,
    label,
    path: extractionTabPath(topicId, key),
    search: searchOf[key],
  }));

  const activeTab = tabOfPath(pathname, topicId);
  // The topic's Extraction entry reopens the tab used last.
  useEffect(() => {
    if (activeTab) writeExtractionTab(topicId, activeTab);
  }, [topicId, activeTab]);

  // A unit belongs to its run, so choosing another run returns to the Review landing.
  const runTarget = activeTab === "review" ? base : pathname;

  return (
    <div className="mt-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <Tabs
        label="Review sections"
        className="min-w-0 flex-1"
        links={sections.map(({ key, label, path, search }): NavLink => {
          const { href, linkProps } = routerLink(path + search);
          return { label, href, linkProps, current: activeTab === key };
        })}
      />
      <RunControl topicId={topicId} to={runTarget} />
    </div>
  );
};

export default ReviewSubNav;
