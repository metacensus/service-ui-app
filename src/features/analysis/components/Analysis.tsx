import type { ReactNode } from "react";
import { Button, ErrorState, LoadingState, PageHeader, SignedRecordMark } from "@metacensus/library-ui";
import CreateMetaAnalysisQuestion from "@/components/forms/CreateMetaAnalysisQuestion/CreateMetaAnalysisQuestion";
import { useSelf } from "@/hooks/useGetUserId";
import { useRouterLink } from "@/lib/routerLink";
import { useProps } from "@/hooks/useProps";
import { isMember, memberName, useTopicMembers } from "@/features/members";
import { questionOf } from "@/features/topic-dashboard";
import { useEvidenceQuestions } from "../hooks/useEvidenceQuestions";
import { useOpenQuestion, useScrollToAt } from "../hooks/useOpenQuestion";
import { usePlace } from "../hooks/usePlace";
import type { AnalysisPlace } from "../model/place";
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
    : fallback;

type LoadedProps = {
  pending: boolean;
  failed: boolean;
  onRetry?: () => void;
  loading: string;
  error: string;
  children: ReactNode;
};

const Loaded = ({ pending, failed, onRetry, loading, error, children }: LoadedProps) =>
  pending ? (
    <LoadingState label={loading} lines={2} />
  ) : failed ? (
    <ErrorState onRetry={onRetry}>{error}</ErrorState>
  ) : (
    children
  );

type PageProps = { topicId: string; place: AnalysisPlace; onPlace: (patch: Partial<AnalysisPlace>) => Promise<void> };

const AnalysisPage = ({ topicId, place, onPlace }: PageProps) => {
  const { data, isPending, isError, refetch } = useProps(topicId);
  const question = data ? questionOf(data) : undefined;
  const questions = useEvidenceQuestions(topicId);
  useScrollToAt(place.at, questions.isSuccess);
  const { members } = useTopicMembers(topicId);
  const self = useSelf();
  const member = !!members && !!self.data && isMember(members, self.data.id);
  const workbench = useRouterLink()(`/topics/${topicId}/topic-workbench`);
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
      <PageHeader
        title="Analysis"
        actions={
          <Button variant="secondary" href={workbench.href} {...workbench.linkProps}>
            Open the Workbench
          </Button>
        }
      />
      <section aria-labelledby="analysis-question">
        <h2 id="analysis-question" className="text-lg font-bold">
          The question
        </h2>
        {isPending ? (
          <LoadingState label="Loading the question" lines={2} />
        ) : isError ? (
          <ErrorState onRetry={() => void refetch()}>
            The question could not be loaded.
          </ErrorState>
        ) : question ? (
          <p className="mt-2">
            {question.content.description}
            <SignedRecordMark record={question} readAs="metacensus.v1.Prop" className="ms-1.5" />
          </p>
        ) : (
          <div className="mt-2 max-w-xl">
            <p className="mb-2 text-sm text-muted-foreground">
              This topic has no question yet. Propose one to begin.
            </p>
            <CreateMetaAnalysisQuestion
              topicId={topicId}
              setDrawerOpen={noop}
            />
          </div>
        )}
      </section>
      <section aria-labelledby="analysis-queue">
        <h2 id="analysis-queue" className="text-lg font-bold">
          My queue
        </h2>
        <Loaded
          pending={questions.isPending || self.isPending}
          failed={questions.isError || self.isError}
          onRetry={retryQueue}
          loading="Loading your queue"
          error={readError(questions.error, "Your queue could not be loaded.")}
        >
          <MyQueue topicId={topicId} questions={questions.data ?? []} userId={self.data?.id} />
        </Loaded>
      </section>
      <section aria-labelledby="analysis-all">
        <h2 id="analysis-all" className="text-lg font-bold">
          All questions
        </h2>
        <Loaded
          pending={questions.isPending}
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
      <section aria-labelledby="analysis-guidelines">
        <h2 id="analysis-guidelines" className="text-lg font-bold">
          Guideline statements
        </h2>
        <Loaded
          pending={questions.isPending}
          failed={questions.isError}
          onRetry={retry}
          loading="Loading the guideline statements"
          error={readError(questions.error, "The guideline statements could not be loaded.")}
        >
          <GuidelineStatements
            topicId={topicId}
            questions={questions.data ?? []}
            people={people}
            userId={self.data?.id}
            member={member}
          />
        </Loaded>
      </section>
      <section aria-labelledby="analysis-found">
        <h2 id="analysis-found" className="text-lg font-bold">
          What the papers found
        </h2>
        <Findings topicId={topicId} />
      </section>
    </article>
  );
};

/** The page holds its view, filters and the question last opened in the address. */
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
