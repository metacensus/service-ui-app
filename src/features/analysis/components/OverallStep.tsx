import {
  Button,
  Choice,
  EmptyState,
  StickyBar,
} from "@metacensus/library-ui";
import type { Methodology } from "@metacensus/library-api";
import { Link } from "@tanstack/react-router";
import { useTopicPapers } from "@/features/papers";
import {
  ACROSS,
  asksReason,
  draftOf,
  gradeOptions,
  needsReason,
  paperCriteria,
  questionCriteria,
  toGive,
  type Choices,
  type Draft,
  type GradeDraft,
  type WalkQuestion,
} from "../model/review";
import { choicesFrom, CriterionAnswer, ReasonField } from "./Criterion";
import { Saving, Submitted, useReview, useWalk, type SaveState } from "./QuestionReview";

type OverallStepProps = {
  topicId: string;
  question: WalkQuestion;
  methodology: Methodology;
  choices: Choices;
  onChoose: (paperId: string, criterionId: string, change: Partial<Draft>, save: boolean) => void;
  grade: GradeDraft;
  onGrade: (grade: GradeDraft, save: boolean) => void;
  onSubmit: () => void;
  /** When the review was submitted; once it is, it shows and no longer changes. */
  submitted?: string;
  saving?: SaveState;
};

/** A question answered across its papers: the methodology's own criteria for
 *  the question, then its grade and the grade's reason, beside the member's
 *  answers on each paper, each open to revision until submitted. */
export function OverallStep({
  topicId,
  question,
  methodology,
  choices,
  onChoose,
  grade,
  onGrade,
  onSubmit,
  submitted,
  saving,
}: OverallStepProps) {
  const across = questionCriteria(methodology);
  const perPaper = paperCriteria(methodology);
  const overall = methodology.grade;
  const grades = gradeOptions(methodology);
  const missing = toGive(methodology, question.paperIds, choices, grade);
  const { name } = useTopicPapers(topicId);

  return (
    <article className="my-6 flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">The overall answer</p>
        <h2 className="text-lg font-bold">{question.text}</h2>
      </header>
      <Submitted submitted={submitted} />
      {methodology.groups
        .filter((group) => across.some((asked) => asked.group === group))
        .map((group) => (
          <section key={group.groupId} aria-label={group.title} className="flex max-w-2xl flex-col gap-4">
            <h3 className="font-bold">{group.title}</h3>
            {across
              .filter((asked) => asked.group === group)
              .map(({ criterion, options }, i, all) => (
                <div key={criterion.criterionId} className="flex flex-col gap-2">
                  {criterion.subgroup && criterion.subgroup !== all[i - 1]?.criterion.subgroup && (
                    <h4 className="font-semibold">{criterion.subgroup}</h4>
                  )}
                  <CriterionAnswer
                    name={criterion.criterionId}
                    criterion={criterion}
                    options={options}
                    draft={draftOf(choices, ACROSS, criterion.criterionId)}
                    disabled={submitted !== undefined}
                    onChange={(change, save) => onChoose(ACROSS, criterion.criterionId, change, save)}
                  />
                </div>
              ))}
          </section>
        ))}
      <section aria-labelledby="overall-grade" className="flex max-w-2xl flex-col gap-4">
        <h3 id="overall-grade" className="font-bold">
          From all its papers
        </h3>
        {!overall || grades.length === 0 ? (
          <EmptyState>The methodology&rsquo;s grades are not set.</EmptyState>
        ) : (
          <>
            <Choice
              look="cards"
              label={overall.prompt || overall.label}
              name="grade"
              options={choicesFrom(grades)}
              value={grade.grade || null}
              disabled={submitted !== undefined}
              onChange={(value) => onGrade({ ...grade, grade: value }, true)}
            />
            <ReasonField
              id="grade-reason"
              asks={asksReason(overall)}
              required={needsReason(overall, true, grade.grade)}
              value={grade.reason}
              disabled={submitted !== undefined}
              onChange={(reason, save) => onGrade({ ...grade, reason }, save)}
            />
          </>
        )}
      </section>
      <section aria-labelledby="overall-papers" className="flex flex-col gap-6">
        <h3 id="overall-papers" className="font-bold">
          Your answers, paper by paper
        </h3>
        {question.paperIds.map((paperId) => (
          <section key={paperId} aria-label={name(paperId)} className="flex flex-col gap-3">
            <h4 className="font-semibold">
              <Link
                to="/topics/$topicId/topic-analysis/questions/$questionId/papers/$paperId"
                params={{ topicId, questionId: question.id, paperId }}
              >
                {name(paperId)}
              </Link>
            </h4>
            {perPaper.map(({ criterion, options }) => (
              <CriterionAnswer
                key={criterion.criterionId}
                name={`${paperId}:${criterion.criterionId}`}
                criterion={criterion}
                options={options}
                draft={draftOf(choices, paperId, criterion.criterionId)}
                disabled={submitted !== undefined}
                onChange={(change, save) => onChoose(paperId, criterion.criterionId, change, save)}
              />
            ))}
          </section>
        ))}
      </section>
      {submitted === undefined && (
        <StickyBar side="bottom" className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={missing.length > 0} onClick={onSubmit}>
            Submit your review
          </Button>
          <p>{missing.length === 0 ? "Ready to submit." : `Still to give: ${missing.join(", ")}.`}</p>
          <Saving saving={saving} missing={missing} />
        </StickyBar>
      )}
    </article>
  );
}

export function OverallStepPage() {
  const { topicId, questionId, choices, setChoice, grade, setGrade, submit, submitted, saving } = useReview();
  const walk = useWalk(topicId, questionId);

  if (walk.gate !== null) return walk.gate;

  return (
    <OverallStep
      topicId={topicId}
      question={walk.question}
      methodology={walk.methodology}
      choices={choices}
      onChoose={setChoice}
      grade={grade}
      onGrade={setGrade}
      onSubmit={submit}
      submitted={submitted}
      saving={saving}
    />
  );
}
