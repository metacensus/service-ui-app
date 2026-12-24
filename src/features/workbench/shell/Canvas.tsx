import { useState } from "react";
import { flushSync } from "react-dom";
import { Analysis_Status, ApiError } from "@metacensus/library-api";
import { ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { isRefusal, refusal } from "@/features/analysis/model/refusal";
import Compare from "../compare/Compare";
import ModelSteps from "../model-steps/ModelSteps";
import { PlanFold } from "../result/PlanFold";
import Result from "../result/Result";
import { heldOf } from "../run/model";
import { RunButton } from "../run/RunButton";
import Shelf from "../shelf/Shelf";
import type { ShelfState } from "../shelf/useShelf";
import { useSources } from "../sources/Sourced";
import Studies from "../studies/Studies";
import type { Marks } from "../proposals/model";
import "../proposals/preview.css";
import { changesOf } from "../spec/changes";
import { contentOf } from "../spec/model";
import { UnusableRun, type SpecHandle } from "../spec/useSpec";
import type { Proposed, SectionChat } from "./section";
import YourData, { COUNTS_CONTROL } from "../your-data/YourData";

const missing = (error: unknown) => error instanceof ApiError && error.status === 404;

const final = (error: unknown) => isRefusal(error) || missing(error) || error instanceof UnusableRun;

const failure = (error: unknown) =>
  error instanceof UnusableRun
    ? error.message
    : missing(error)
    ? "This exploration does not exist in this topic."
    : refusal(error, {
        unavailable: "The Workbench is not available yet.",
        notMember: "Only this topic's members can open its explorations.",
        fallback: "The exploration could not be loaded.",
      });

/** The member's canvas: the spec in view, each section mounted from its own
 *  folder. While a proposal is previewed, each section is told what it changes
 *  from the latest revision, a held exploration having none to compare with,
 *  and the rest of the canvas dims. At rest, `marks` tells Your data, the
 *  Agent's model and the studies what the live proposal touches and what an
 *  Apply just wrote. With a finished result in view the plan folds to one
 *  line per half. While results are compared, the comparison takes the
 *  result's place. */
const Canvas = ({
  topicId,
  spec,
  chat,
  shelf,
  marks,
}: {
  topicId: string;
  spec: SpecHandle;
  chat: SectionChat;
  shelf: ShelfState;
  marks?: Marks;
}) => {
  const { view, latest } = spec;
  const proposed: Proposed | undefined = view?.proposed && latest ? changesOf(contentOf(latest), view.content) : undefined;
  // The result the plan was opened beside; another result in view folds it again.
  const [planShownFor, setPlanShownFor] = useState<string>();
  const folded = shelf.selected?.status === Analysis_Status.Complete && planShownFor !== shelf.selected.id;
  // Your data is not mounted while the plan is folded, so it is shown before its Counts trigger takes focus.
  const goToCounts = () => {
    if (folded) flushSync(() => setPlanShownFor(shelf.selected?.id));
    document.getElementById(COUNTS_CONTROL)?.querySelector("button")?.focus();
  };
  const source = useSources({ topicId, runId: view?.content.selection?.runId, schemaVersion: latest?.selection?.schemaVersion }, chat);
  return (
    <section
      aria-label="Canvas"
      data-wb-canvas=""
      data-previewing={proposed ? "" : undefined}
      className="flex min-w-0 flex-1 flex-col gap-8 px-4 py-6 md:overflow-y-auto md:px-8"
    >
      <h1 className="text-2xl font-semibold">{view?.content.question || "New exploration"}</h1>
      {spec.notice && <Notice tone="info">{spec.notice}</Notice>}
      {view ? (
        <>
          <Shelf topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} shelf={shelf} />
          {folded ? (
            <PlanFold content={view.content} onShow={() => setPlanShownFor(shelf.selected?.id)} />
          ) : (
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
              <YourData topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} marks={marks} />
              <ModelSteps topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} marks={marks} />
            </div>
          )}
          <Studies
            topicId={topicId}
            view={view}
            spec={spec}
            chat={chat}
            proposed={proposed}
            source={source}
            marks={marks}
            footer={(confirmation) =>
              confirmation &&
              latest && (
                <RunButton topicId={topicId} confirmation={confirmation} held={heldOf(latest)} onStarted={shelf.add} onGoToCounts={goToCounts} />
              )
            }
          />
          {shelf.comparing ? (
            <Compare topicId={topicId} shelf={shelf} />
          ) : (
            <Result topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} shelf={shelf} />
          )}
        </>
      ) : spec.error ? (
        <ErrorState onRetry={final(spec.error) ? undefined : spec.refetch}>{failure(spec.error)}</ErrorState>
      ) : (
        <LoadingState label="Loading the exploration" lines={4} />
      )}
    </section>
  );
};

export default Canvas;
