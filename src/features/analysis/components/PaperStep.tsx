import "@/features/pdf-reader";
import { fileSource, filesQuery } from "@/features/paper";
import { PaperLink, useTopicPapers } from "@/features/papers";
import { isUnserved } from "@/lib/apiClient";
import {
  Button,
  EmptyState,
  ErrorState,
  Excerpt,
  LoadingState,
  SplitView,
  StickyBar,
} from "@metacensus/library-ui";
import { PdfReader, type PdfMark, type PdfSource } from "@metacensus/library-ui/pdf";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  paperHeadingQuery,
  questionDataQuery,
  type PaperHeading,
} from "../data/review";
import {
  draftOf,
  nextPaper,
  paperCriteria,
  paperDone,
  paperToGive,
  type Asked,
  type Choices,
  type Draft,
  type QuestionData,
  type Step,
  type WalkQuestion,
} from "../model/review";
import { CriterionAnswer } from "./Criterion";
import { PaperRail } from "./PaperRail";
import { Saving, Submitted, useReview, useWalk, type SaveState } from "./QuestionReview";

const nextLabel = (step: Step, name: (paperId: string) => string) =>
  step.to === "paper" ? `Next paper: ${name(step.paperId)}` : "Answer the question overall";

/** The id of a criterion's place in the paper's form, which the address brings into view. */
const criterionAnchor = (criterionId: string) => `criterion-${criterionId}`;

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
      <h4 id="review-data" className="font-bold">
        Data elements
      </h4>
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
                    <Button type="button" variant="text" onClick={() => onShow(id)}>
                      Show in the PDF<span className="sr-only"> for {element.label}</span>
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
  /** The criterion the address names, brought into view and focused. */
  focus?: string;
  /** A paper's name, for the rail and the submit. */
  name: (paperId: string) => string;
  /** When the review was submitted; once it is, the answers show and no longer change. */
  submitted?: string;
  saving?: SaveState;
  onChoose: (criterionId: string, change: Partial<Draft>, save: boolean) => void;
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

/** One question on one paper: every criterion of the paper in one form on the
 *  left, under the rail of the question's papers, its submit the form's
 *  default; the paper's PDF on the right. */
export function PaperStep({
  topicId,
  question,
  paperId,
  heading,
  criteria,
  choices,
  focus,
  name,
  submitted,
  saving,
  onChoose,
  onStep,
  data,
  source,
  noSource = <EmptyState>This paper&rsquo;s PDF is not served yet.</EmptyState>,
  shown,
  onShow,
}: PaperStepProps) {
  const marks = useMemo(() => marksOf(data), [data]);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const paperIds = question.paperIds;
  const at = paperIds.indexOf(paperId);
  const done = paperDone(criteria, choices, paperId);
  const step = nextPaper(criteria, choices, paperIds, paperId);
  const missing = paperToGive(criteria, choices, paperId);

  // The address's criterion comes into view with its first choice focused;
  // with none, a paper opened by a submit, whose button is gone, lands focus on
  // the paper's name.
  useEffect(() => {
    if (focus) {
      const place = document.getElementById(criterionAnchor(focus));
      place?.scrollIntoView({ block: "center", behavior: "instant" });
      place?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    } else if (!document.activeElement || document.activeElement === document.body)
      headingRef.current?.focus({ preventScroll: true });
  }, [focus]);

  // A form's implicit submission clicks its default button, so Enter and a
  // click both arrive here.
  const go = (event: MouseEvent) => {
    event.preventDefault();
    if (done) onStep(step);
  };

  const start = (
    <div className="flex flex-col gap-6 p-4">
      <header className="flex flex-col gap-1">
        <h3 ref={headingRef} tabIndex={-1} className="text-lg font-bold">
          <PaperLink topicId={topicId} paperId={paperId} />
        </h3>
        <p className="text-sm">{heading?.title ?? "Loading the paper"}</p>
      </header>
      {at === -1 ? (
        <EmptyState>This paper is not among the question&rsquo;s papers.</EmptyState>
      ) : criteria.length === 0 ? (
        <EmptyState>This question&rsquo;s methodology asks nothing of its papers.</EmptyState>
      ) : (
        <form className="flex flex-col gap-6" onSubmit={(event) => event.preventDefault()}>
          {[...new Set(criteria.map((asked) => asked.group))].map((group) => (
            <section key={group.groupId} aria-label={group.title} className="flex flex-col gap-4">
              <h4 className="font-bold">{group.title}</h4>
              {criteria
                .filter((asked) => asked.group === group)
                .map(({ criterion, options }, i, all) => (
                  <div key={criterion.criterionId} id={criterionAnchor(criterion.criterionId)} className="flex flex-col gap-2">
                    {criterion.subgroup && criterion.subgroup !== all[i - 1]?.criterion.subgroup && (
                      <h5 className="font-semibold">{criterion.subgroup}</h5>
                    )}
                    <CriterionAnswer
                      name={criterion.criterionId}
                      criterion={criterion}
                      options={options}
                      draft={draftOf(choices, paperId, criterion.criterionId)}
                      disabled={submitted !== undefined}
                      onChange={(change, save) => onChoose(criterion.criterionId, change, save)}
                    />
                  </div>
                ))}
            </section>
          ))}
          <StickyBar side="bottom" className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!done} onClick={go}>
              {nextLabel(step, name)}
            </Button>
            {missing.length > 0 && <span>Still to give: {missing.join(", ")}.</span>}
            <Saving saving={saving} />
          </StickyBar>
        </form>
      )}
      {data && <DataElements data={data} marks={marks} onShow={onShow} />}
    </div>
  );

  return (
    <article className="my-6 flex flex-col gap-4">
      <header>
        <h2 className="text-lg font-bold">{question.text}</h2>
      </header>
      <PaperRail
        topicId={topicId}
        question={question}
        paperId={paperId}
        criteria={criteria}
        choices={choices}
        name={name}
      />
      <Submitted submitted={submitted} />
      <SplitView
        className="h-[80vh]"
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
    </article>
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

/** `criterion` is the id the address names, brought into view in the paper's form. */
export function PaperStepPage({ paperId, criterion }: { paperId: string; criterion?: string }) {
  const { topicId, questionId, choices, setChoice, submitted, saving } = useReview();
  const navigate = useNavigate();
  const { name } = useTopicPapers(topicId);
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

  return (
    <PaperStep
      topicId={topicId}
      question={walk.question}
      paperId={paperId}
      heading={heading.data}
      criteria={paperCriteria(walk.methodology)}
      choices={choices}
      focus={criterion}
      name={name}
      submitted={submitted}
      saving={saving}
      onChoose={(criterionId, change, save) => setChoice(paperId, criterionId, change, save)}
      onStep={(step) => {
        // Moving between papers adds a history entry.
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
