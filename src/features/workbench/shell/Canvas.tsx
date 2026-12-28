import { ApiError } from "@metacensus/library-api";
import { ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { isRefusal, refusal } from "@/features/analysis/model/refusal";
import Compare from "../compare/Compare";
import ModelSteps from "../model-steps/ModelSteps";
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
import type { SpecHandle } from "../spec/useSpec";
import { Section, type Proposed, type SectionChat } from "./section";
import YourData, { COUNTS_CONTROL } from "../your-data/YourData";

const missing = (error: unknown) => error instanceof ApiError && error.status === 404;

const final = (error: unknown) => isRefusal(error) || missing(error);

const failure = (error: unknown) =>
  missing(error)
    ? "This exploration does not exist in this topic."
    : refusal(error, {
        unavailable: "The Workbench is not available yet.",
        notMember: "Only this topic's members can open its explorations.",
        fallback: "The exploration could not be loaded.",
      });

/** The member's canvas: the spec in view, each section mounted from its own
 *  folder, the Results section first, holding the open result or, while results
 *  are compared, the comparison in its place, then Your data and the Agent's model in one Data and model section. While a proposal is previewed, each section is told what it changes
 *  from the latest revision, and the rest of the canvas dims. At rest, `marks` tells Your data, the
 *  Agent's model and the studies what the live proposal touches, and Your data
 *  which chips the agent set. */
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
  const goToCounts = () => document.getElementById(COUNTS_CONTROL)?.querySelector("button")?.focus();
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
          <Shelf topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} shelf={shelf}>
            {shelf.comparing ? (
              <Compare topicId={topicId} shelf={shelf} />
            ) : (
              <Result topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} shelf={shelf} />
            )}
          </Shelf>
          <Section title="Data and model">
            <YourData topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} marks={marks} />
            <hr className="border-(--mc-hairline)" />
            <ModelSteps topicId={topicId} view={view} spec={spec} chat={chat} proposed={proposed} marks={marks} />
          </Section>
          <Studies
            topicId={topicId}
            view={view}
            spec={spec}
            chat={chat}
            proposed={proposed}
            source={source}
            marks={marks}
            onGoToCounts={goToCounts}
            footer={(confirmation) =>
              confirmation &&
              latest && (
                <RunButton topicId={topicId} confirmation={confirmation} held={heldOf(latest)} onStarted={shelf.add} onGoToCounts={goToCounts} />
              )
            }
          />
        </>
      ) : spec.error ? (
        <ErrorState onRetry={final(spec.error) ? undefined : spec.refetch}>{failure(spec.error)}</ErrorState>
      ) : (
        <LoadingState label="Loading the exploration" count={4} />
      )}
    </section>
  );
};

export default Canvas;
