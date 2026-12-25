import "@/features/pdf-reader";
import { fileSource, filesQuery } from "@/features/paper";
import { PaperLink } from "@/features/papers";
import { isUnserved } from "@/lib/apiClient";
import {
  Button,
  EmptyState,
  ErrorState,
  Excerpt,
  LoadingState,
  Menu,
  SplitView,
  StickyBar,
} from "@metacensus/library-ui";
import { PdfReader, type PdfMark, type PdfSource } from "@metacensus/library-ui/pdf";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import {
  paperHeadingQuery,
  questionDataQuery,
  type PaperHeading,
} from "../data/review";
import {
  draftOf,
  firstOpen,
  next,
  paperCriteria,
  type Asked,
  type Choices,
  type Draft,
  type QuestionData,
  type Step,
  type WalkQuestion,
} from "../model/review";
import { CriterionAnswer } from "./Criterion";
import { Saving, Submitted, useReview, useWalk, type SaveState } from "./QuestionReview";

const nextLabel = (step: Step | undefined) =>
  step?.to === "paper" ? "Next paper" : step?.to === "overall" ? "Answer the question overall" : step?.to === "criterion" ? "Next criterion" : "Next";

/** Each data element's evidence as the PDF's marks, by element. */
const marksOf = (data: QuestionData | null): Map<string, PdfMark[]> =>
  new Map(
    (data?.elements ?? []).map((element) => [
      element.elementId,
      (data?.values.find((v) => v.elementId === element.elementId)?.evidence ?? []).map(
        (anchor, i): PdfMark => ({ id: `${element.elementId}#${i}`, anchor, label: element.label }),
      ),
    ]),
  );

function DataElements({
  data,
  marks,
  onShow,
}: {
  data: QuestionData;
  marks: Map<string, PdfMark[]>;
  onShow: (mark: string) => void;
}) {
  if (data.elements.length === 0) return null;
  return (
    <section aria-labelledby="review-data" className="flex flex-col gap-3">
      <h3 id="review-data" className="font-bold">
        Data elements
      </h3>
      <dl className="flex flex-col gap-3">
        {data.elements.map((element) => {
          const value = data.values.find((v) => v.elementId === element.elementId);
          const named = (value?.values ?? []).map(
            (v) => element.options.find((option) => option.value === v)?.label ?? v,
          );
          return (
            <div key={element.elementId} className="flex flex-col gap-1">
              <dt className="text-sm text-muted-foreground">{element.label}</dt>
              <dd>{named.length > 0 ? named.join(", ") : "No value"}</dd>
              {(marks.get(element.elementId) ?? []).map(({ id, anchor }) => (
                <dd key={id}>
                  <Excerpt place={{ id, source: anchor.target.source.sha256, anchor }}>
                    <Button type="button" variant="text" aria-label={`Show ${element.label} in the PDF`} onClick={() => onShow(id)}>
                      Show in the PDF
                    </Button>
                  </Excerpt>
                </dd>
              ))}
            </div>
          );
        })}
      </dl>
    </section>
  );
}

type PaperStepProps = {
  topicId: string;
  question: WalkQuestion;
  paperId: string;
  heading?: PaperHeading;
  /** The methodology's criteria for each paper, in order. */
  criteria: Asked[];
  choices: Choices;
  /** The criterion under way, an index into `criteria`. */
  index: number;
  /** When the review was submitted; once it is, the answers show and no longer change. */
  submitted?: string;
  saving?: SaveState;
  onChoose: (criterionId: string, change: Partial<Draft>, save: boolean) => void;
  onJump: (index: number) => void;
  onStep: (step: Step) => void;
  data: QuestionData | null;
  source: PdfSource | null;
  /** What the pane shows while there is no source; by default, that the PDF is not served. */
  noSource?: ReactNode;
  /** The evidence mark the PDF shows; `jump` counts each request, so asking
   *  again for the same mark scrolls back to it. */
  shown?: { mark: string; jump: number };
  onShow: (mark: string) => void;
};

/** One question on one paper: its criteria one at a time on the left, Next
 *  the form's default; the paper's PDF on the right. */
export function PaperStep({
  topicId,
  question,
  paperId,
  heading,
  criteria,
  choices,
  index,
  submitted,
  saving,
  onChoose,
  onJump,
  onStep,
  data,
  source,
  noSource = <EmptyState>This paper&rsquo;s PDF is not served yet.</EmptyState>,
  shown,
  onShow,
}: PaperStepProps) {
  const marks = useMemo(() => marksOf(data), [data]);

  const paperIds = question.paperIds;
  const at = paperIds.indexOf(paperId);
  const asked = criteria[index];
  const step = next(criteria, choices, paperIds, paperId, index);

  // A form's implicit submission clicks its default button, so Enter and a
  // click both arrive here.
  const go = (event: MouseEvent) => {
    event.preventDefault();
    if (step) onStep(step);
  };

  const start = (
    <div className="flex flex-col gap-6 p-4">
      <p className="font-semibold">{question.text}</p>
      <header className="flex flex-col gap-1">
        {at >= 0 && (
          <p className="text-sm text-muted-foreground">
            Paper {at + 1} of {paperIds.length}
          </p>
        )}
        <h2 className="text-lg font-bold">
          <PaperLink topicId={topicId} paperId={paperId} />
        </h2>
        <p className="text-sm">{heading?.title ?? "Loading the paper"}</p>
      </header>
      <Submitted submitted={submitted} />
      {at === -1 ? (
        <EmptyState>This paper is not among the question&rsquo;s papers.</EmptyState>
      ) : !asked ? (
        <EmptyState>This question&rsquo;s methodology asks nothing of its papers.</EmptyState>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()}>
          <Menu
            trigger={`Criterion ${index + 1} of ${criteria.length}`}
            variant="text"
            items={criteria.map(({ criterion }, i) => ({
              id: String(i),
              label: `${i + 1}. ${criterion.label}${draftOf(choices, paperId, criterion.criterionId).value ? "" : " (unanswered)"}`,
            }))}
            onAction={(id) => onJump(Number(id))}
          />
          <p className="text-sm text-muted-foreground">
            {[asked.group.title, asked.criterion.subgroup].filter(Boolean).join(" · ")}
          </p>
          <CriterionAnswer
            key={asked.criterion.criterionId}
            name={asked.criterion.criterionId}
            criterion={asked.criterion}
            options={asked.options}
            draft={draftOf(choices, paperId, asked.criterion.criterionId)}
            disabled={submitted !== undefined}
            onChange={(change, save) => onChoose(asked.criterion.criterionId, change, save)}
          />
          <StickyBar side="bottom" className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!step} onClick={go}>
              {nextLabel(step)}
            </Button>
            {!step && <span>Answer this criterion to go on.</span>}
            <Saving saving={saving} />
          </StickyBar>
        </form>
      )}
      {data && <DataElements data={data} marks={marks} onShow={onShow} />}
    </div>
  );

  return (
    <SplitView
      className="my-6 h-[80vh]"
      start={start}
      end={
        source ? (
          <PdfReader
            source={source}
            marks={[...marks.values()].flat()}
            current={shown?.mark}
            target={shown ? { mark: shown.mark } : undefined}
            jump={shown?.jump}
            onMarkActivate={onShow}
            className="h-full"
          />
        ) : (
          noSource
        )
      }
      startLabel="Question"
      endLabel="Paper"
      storageKey="evidence-review"
    />
  );
}

/** The paper's PDF: the first file its publication lists,
 *  and what the pane shows while the list is read or when it fails. */
function usePaperSource(publicationId: string | undefined, headingPending: boolean) {
  const files = useQuery({ ...filesQuery(publicationId ?? ""), enabled: !!publicationId });
  const file = files.data?.[0];
  const source = useMemo(
    () => (publicationId && file ? fileSource(publicationId, file.id, file.sha256) : null),
    [publicationId, file],
  );
  const noSource =
    headingPending || files.isLoading ? (
      <LoadingState label="Loading the PDF" />
    ) : files.isError && !isUnserved(files.error) ? (
      <ErrorState onRetry={() => void files.refetch()}>The paper&rsquo;s files could not be loaded.</ErrorState>
    ) : undefined;
  return { source, noSource };
}

/** `criterion` is the id the address names; one the methodology does not ask opens the first open criterion. */
export function PaperStepPage({ paperId, criterion }: { paperId: string; criterion?: string }) {
  const { topicId, questionId, choices, setChoice, submitted, saving } = useReview();
  const navigate = useNavigate();
  const heading = useQuery(paperHeadingQuery(topicId, paperId));
  const walk = useWalk(topicId, questionId);
  const data = useQuery(questionDataQuery(topicId, questionId, paperId));
  const { source, noSource } = usePaperSource(heading.data?.publicationId, heading.isPending);
  const [shown, setShown] = useState<{ mark: string; jump: number }>();

  if (walk.gate !== null) return walk.gate;
  if (heading.isError)
    return (
      <ErrorState onRetry={() => void heading.refetch()}>The paper could not be loaded.</ErrorState>
    );
  const criteria = paperCriteria(walk.methodology);
  const named = criteria.findIndex((asked) => asked.criterion.criterionId === criterion);
  const current = named !== -1 ? named : firstOpen(criteria, choices, paperId);
  const setIndex = (to: number, keepFocus = false) => {
    const id = criteria[to]?.criterion.criterionId;
    if (!id) return;
    const held =
      keepFocus && document.activeElement instanceof HTMLInputElement && document.activeElement.type === "radio"
        ? document.activeElement
        : null;
    void navigate({
      to: "/topics/$topicId/topic-analysis/questions/$questionId/papers/$paperId",
      params: { topicId, questionId, paperId },
      search: { criterion: id },
      replace: true,
    }).then(() => {
      // The address change redraws the form; the control the member is on keeps focus.
      if (held && !held.isConnected && (!document.activeElement || document.activeElement === document.body))
        document
          .querySelector<HTMLInputElement>(`input[type="radio"][name="${CSS.escape(held.name)}"][value="${CSS.escape(held.value)}"]`)
          ?.focus();
    });
  };

  return (
    <PaperStep
      topicId={topicId}
      question={walk.question}
      paperId={paperId}
      heading={heading.data}
      criteria={criteria}
      choices={choices}
      index={current}
      submitted={submitted}
      saving={saving}
      onChoose={(criterionId, change, save) => {
        // The address holds the criterion under way, so answering it does not move on, and a reload returns to it.
        if (named === -1) setIndex(current, true);
        setChoice(paperId, criterionId, change, save);
      }}
      onJump={(to) => setIndex(to)}
      onStep={(step) => {
        // Moving between criteria replaces the entry; moving between papers adds one.
        if (step.to === "criterion") return setIndex(step.index);
        if (step.to === "paper")
          return void navigate({
            to: "/topics/$topicId/topic-analysis/questions/$questionId/papers/$paperId",
            params: { topicId, questionId, paperId: step.paperId },
          });
        void navigate({
          to: "/topics/$topicId/topic-analysis/questions/$questionId/answer",
          params: { topicId, questionId },
        });
      }}
      data={data.data ?? null}
      source={source}
      noSource={noSource}
      shown={shown}
      onShow={(mark) => setShown((last) => ({ mark, jump: (last?.jump ?? 0) + 1 }))}
    />
  );
}
