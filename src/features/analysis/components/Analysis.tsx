import type { ReactNode } from "react";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, SignedRecordMark } from "@metacensus/library-ui";
import ProposeQuestion from "@/components/forms/ProposeQuestion/ProposeQuestion";
import { useSelf } from "@/hooks/useGetUserId";
import { useRouterLink } from "@/lib/routerLink";
import { failureText } from "@/lib/failure";
import { useProps } from "@/hooks/useProps";
import { isMember, memberName, useTopicMembers } from "@/features/members";
import { questionOf } from "@/lib/topicQuestion";
import { useEvidenceQuestions } from "../hooks/useEvidenceQuestions";
import { useOpenQuestion, useScrollToAt } from "../hooks/useOpenQuestion";
import { usePlace, type SetPlace } from "../hooks/usePlace";
import type { AnalysisPlace } from "../model/place";
import { heldBy } from "../model/evidenceQuestion";
import { isRefusal, refusal } from "../model/refusal";
import AllQuestions from "./AllQuestions";
import Findings from "./Findings";
import GuidelineStatements from "./GuidelineStatements";
import MyQueue from "./MyQueue";
import { OpenQuestion } from "./shared";

const noop = () => {};

const UNAVAILABLE = "Evidence questions are not available yet.";

const readError = (error: unknown, fallback: string) =>
  isRefusal(error)
    ? refusal(error, {
        unavailable: UNAVAILABLE,
        fallback,
        notMember: "Only this topic's members can see its evidence questions.",
      })
    : failureText(error, {}, fallback);

type LoadedProps = {
  pending: boolean;
  fetching: boolean;
  failed: boolean;
  onRetry?: () => void;
  loading: string;
  error: string;
  children: ReactNode;
};

const Loaded = ({ pending, fetching, failed, onRetry, loading, error, children }: LoadedProps) => (
  <LoadingState label={loading} count={2} loading={pending || fetching}>
    {!pending && (failed ? <ErrorState onRetry={onRetry}>{error}</ErrorState> : children)}
  </LoadingState>
);

type PageProps = { topicId: string; place: AnalysisPlace; onPlace: SetPlace };

const AnalysisPage = ({ topicId, place, onPlace }: PageProps) => {
  const { data, isPending, isFetching, isError, refetch } = useProps(topicId);
  const question = data ? questionOf(data) : undefined;
  const questions = useEvidenceQuestions(topicId);
  useScrollToAt(place.at, questions.isSuccess);
  const { members } = useTopicMembers(topicId);
  const self = useSelf();
  const member = !!members && !!self.data && isMember(members, self.data.id);
  const link = useRouterLink();
  const workbench = link(`/topics/${topicId}/topic-workbench`);
  const review = link(`/topics/${topicId}/topic-review`);
  const none = questions.isSuccess && questions.data.length === 0;
  const { open: heldOpen, answered: heldDone } = heldBy(questions.data ?? [], self.data?.id);
  const holds = heldOpen.length + heldDone.length > 0;
  const people = (members ?? []).map((m) => ({ id: m.id, name: memberName(m) }));
  const retry = isRefusal(questions.error) ? undefined : () => void questions.refetch();
  const retryQueue =
    retry &&
    (() => {
      retry();
      void self.refetch();
    });

  return (
    <article className="mt-6 flex flex-col gap-6">
      <PageHeader title="Analysis" />
      <section aria-labelledby="analysis-question">
        <h2 id="analysis-question" className="text-lg font-bold">
          Scientific question
        </h2>
        <LoadingState label="Loading the scientific question" count={2} loading={isPending || isFetching}>
          {!isPending &&
            (isError ? (
              <ErrorState onRetry={() => void refetch()}>
                The scientific question could not be loaded.
              </ErrorState>
            ) : question ? (
              <p className="mt-2">
                {question.content.description}
                <SignedRecordMark record={question} readAs="metacensus.v1.Prop" className="ms-1.5" />
              </p>
            ) : (
              <div className="mt-2 max-w-xl">
                <p className="mb-2 text-sm text-muted-foreground">
                  This topic has no scientific question yet. Propose one to begin.
                </p>
                <ProposeQuestion
                  topicId={topicId}
                  setDrawerOpen={noop}
                />
              </div>
            ))}
        </LoadingState>
      </section>
      {none ? (
        <section aria-labelledby="analysis-none">
          <h2 id="analysis-none" className="text-lg font-bold">
            Evidence questions
          </h2>
          <EmptyState title="No evidence questions yet.">
            The members of the topic set them in its Review, and each is then claimed and
            answered here, paper by paper.
            {member && (
              <>
                {" "}
                <Button variant="secondary" href={review.href} {...review.linkProps}>
                  Open Review
                </Button>
              </>
            )}
          </EmptyState>
        </section>
      ) : (
        <>
          {(holds || questions.isPending || self.isPending || questions.isError || self.isError) && (
            <section aria-labelledby="analysis-queue">
              <h2 id="analysis-queue" className="text-lg font-bold">
                My queue
              </h2>
              <Loaded
                pending={questions.isPending || self.isPending}
                fetching={questions.isFetching || self.isFetching}
                failed={questions.isError || self.isError}
                onRetry={retryQueue}
                loading="Loading your queue"
                error={readError(questions.error, "Your queue could not be loaded.")}
              >
                <MyQueue topicId={topicId} questions={questions.data ?? []} userId={self.data?.id} />
              </Loaded>
            </section>
          )}
          <section aria-labelledby="analysis-all">
            <h2 id="analysis-all" className="text-lg font-bold">
              All questions
            </h2>
            <Loaded
              pending={questions.isPending}
              fetching={questions.isFetching}
              failed={questions.isError}
              onRetry={retry}
              loading="Loading the questions"
              error={readError(questions.error, "The evidence questions could not be loaded.")}
            >
              <AllQuestions
                topicId={topicId}
                questions={questions.data ?? []}
                people={people}
                userId={self.data?.id}
                place={place}
                onPlace={onPlace}
              />
            </Loaded>
          </section>
          <section aria-labelledby="analysis-found">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="analysis-found" className="text-lg font-bold">
                What the papers found
              </h2>
              <a href={workbench.href} {...workbench.linkProps}>
                Open the Workbench
              </a>
            </div>
            <Findings topicId={topicId} />
          </section>
          <section aria-labelledby="analysis-guidelines">
            <h2 id="analysis-guidelines" className="text-lg font-bold">
              Guideline statements
            </h2>
            <Loaded
              pending={questions.isPending}
              fetching={questions.isFetching}
              failed={questions.isError}
              onRetry={retry}
              loading="Loading the guideline statements"
              error={readError(questions.error, "The guideline statements could not be loaded.")}
            >
              <GuidelineStatements
                topicId={topicId}
                questions={questions.data ?? []}
                member={member}
                propose={place.propose}
              />
            </Loaded>
          </section>
        </>
      )}
    </article>
  );
};

const Analysis = ({ topicId }: { topicId: string }) => {
  const [place, setPlace] = usePlace();
  const openQuestion = useOpenQuestion(topicId, place.at, setPlace);
  return (
    <OpenQuestion.Provider value={openQuestion}>
      <AnalysisPage topicId={topicId} place={place} onPlace={setPlace} />
    </OpenQuestion.Provider>
  );
};

export default Analysis;
