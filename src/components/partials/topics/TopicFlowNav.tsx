"use client";

import { cn } from "@/lib/utils";
import { readExtractionTab, useRunParam, type ExtractionTab } from "@/features/extraction";
import { useEffect, useRef } from "react";
import {
  activeStageIndex,
  readAnalysisList,
  stageState,
  topicFlowStages,
  type StageSearch,
  type TopicFlowState,
} from "./topicFlow";
import { Link, useLocation } from "@tanstack/react-router";

// Interlocking chevrons, after a pipeline-spine diagram:
// each segment points right and is notched on the left so the next one nests.
export const CHEVRON = "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%)";
export const CHEVRON_FIRST = "polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%)";

export const STATE_CLASSES: Record<TopicFlowState, string> = {
  past: "bg-mc-tint-purple-fill text-mc-tint-purple-ink",
  current: "bg-mc-fill-solid text-mc-ink-on-fill",
  future: "bg-secondary text-muted-foreground hover:text-foreground",
};

type TopicFlowNavViewProps = {
  topicId: string;
  pathname: string;
  /** The Analysis list's query to reopen. */
  analysis?: StageSearch;
  /** The run the address names, carried to the stages that read it. */
  run?: string;
  /** The Extraction tab last used on the topic, where its stage opens. */
  extraction?: ExtractionTab;
};

/** Pure view, so it renders in tests without a router. */
export const TopicFlowNavView = ({ topicId, pathname, analysis, run, extraction }: TopicFlowNavViewProps) => {
  const stages = topicFlowStages(topicId, analysis, run, extraction);
  const active = activeStageIndex(stages, pathname);
  const dashboardHref = `/topics/${topicId}/topic-dashboard`;
  const onDashboard = pathname === dashboardHref;
  const nav = useRef<HTMLElement>(null);

  // Only the bar scrolls, never the page.
  useEffect(() => {
    const bar = nav.current;
    const current = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar || !current) return;
    const reveal = () => {
      const c = current.getBoundingClientRect();
      const b = bar.getBoundingClientRect();
      if (c.left < b.left) bar.scrollLeft += Math.floor(c.left - b.left);
      else if (c.right > b.right) bar.scrollLeft += Math.ceil(c.right - b.right);
    };
    // A font swap can widen an earlier link and move the active one without resizing it.
    const observer = new ResizeObserver(reveal);
    observer.observe(bar);
    bar.querySelectorAll("a").forEach((link) => observer.observe(link));
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <nav
      ref={nav}
      aria-label="Topic stages"
      className="mt-6 flex items-center gap-3 overflow-x-auto py-1"
    >
      <Link
        to={dashboardHref}
        aria-current={onDashboard ? "page" : undefined}
        className={cn(
          "shrink-0 whitespace-nowrap rounded-md px-4 py-2 text-xs font-bold transition-colors",
          STATE_CLASSES[onDashboard ? "current" : "future"]
        )}
      >
        Dashboard
      </Link>
      {/* The final pixel lets the bar scroll past a fractional last edge. */}
      <ol className="flex min-w-[320px] flex-1 items-stretch gap-px">
        {stages.map((stage, index) => {
          const state = stageState(index, active);
          return (
            <li key={stage.href} className="flex flex-1 last:pr-px">
              <Link
                to={stage.href}
                search={stage.search}
                aria-current={state === "current" ? "page" : undefined}
                data-state={state}
                className={cn(
                  "flex w-full items-center justify-center whitespace-nowrap py-2 pl-4 pr-3 sm:px-6 text-center text-xs font-bold transition-colors hover:brightness-95",
                  STATE_CLASSES[state]
                )}
                style={{ clipPath: index === 0 ? CHEVRON_FIRST : CHEVRON }}
              >
                {stage.name}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

const TopicFlowNav = ({ topicId }: { topicId: string }) => {
  const pathname = useLocation({ select: (location) => decodeURIComponent(location.pathname) });
  return (
    <TopicFlowNavView
      topicId={topicId}
      pathname={pathname}
      analysis={readAnalysisList(topicId)}
      run={useRunParam()}
      extraction={readExtractionTab(localStorage, topicId)}
    />
  );
};

export default TopicFlowNav;
