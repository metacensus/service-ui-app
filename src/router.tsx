import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from "@tanstack/react-router";

import { Footer, FooterColumn } from "@/components/Footer";
import Navbar, { APP_LINKS } from "@/components/Navbar";
import { Toaster } from "@/components/ui/toaster";
import { SigningExplanation } from "@/components/shared/SignedWrite";
import { apiClient } from "@/lib/apiClient";
import Providers from "@/app/providers";
import { DocumentHead } from "@/components/DocumentHead";
import { topicsQuery } from "@/hooks/useTopics";
import { pageHead } from "@/lib/head";
import { routes } from "@/lib/routes";
import { gateKeys } from "@/lib/keys";
import { getPasskey } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { returnSearch, toLogIn } from "@/lib/returnPath";
import { LOGIN_PATH } from "@/lib/session";

// Auth pages. The public pages are a separate site.
import LogIn from "@/app/(marketing)/log-in/page";
import SignUp from "@/app/(marketing)/sign-up/page";
import AddDevicePage from "@/app/(marketing)/device/page";
import NotFoundPage from "@/app/(marketing)/not-found/page";
import ErrorPage from "@/app/(marketing)/error/page";

// Authenticated pages
import Dashboard from "@/app/(authenticated)/dashboard/page";
import Account from "@/app/(authenticated)/account/page";
import { ApproveDevice } from "@/features/device-link";
import { TopicDashboard } from "@/features/topic-dashboard";
import { Papers } from "@/features/papers";
import TopicPaper from "@/app/(authenticated)/topics/[topicId]/topic-papers/[paperId]/page";
import { ConsensusStatementsPage } from "@/features/consensus-statements";
import { ProtocolPage } from "@/features/protocol";
import TopicResultsIndex from "@/app/(authenticated)/topics/[topicId]/topic-review/results/page";
import TopicResults from "@/app/(authenticated)/topics/[topicId]/topic-review/results/[paperId]/page";
import TopicReview from "@/app/(authenticated)/topics/[topicId]/topic-review/page";
import TopicReviewUnit from "@/app/(authenticated)/topics/[topicId]/topic-review/units/[unitId]/page";
import TopicReviewSchema from "@/app/(authenticated)/topics/[topicId]/topic-review/schema/page";
import TopicReviewData from "@/app/(authenticated)/topics/[topicId]/topic-review/data/page";
import {
  Analysis,
  analysisSearch,
  walkSearch,
  OverallStepPage,
  PaperStepPage,
  OpenWalkPage,
  QuestionReview,
} from "@/features/analysis";
import { Workbench, WorkbenchEntry, sandboxOf } from "@/features/workbench";
import { TopicsPage, topicsSearch } from "@/features/topics";
import { MembersPage } from "@/features/members";
import { TABLE_STATE_PARAMS } from "@/features/reviewer-workspace/model/returnContext";
import {
  parseDataMode,
  readLastDataMode,
  resolveDataMode,
} from "@/features/reviewer-workspace/model/dataMode";

import TopicLayout from "@/components/partials/TopicLayout";
import TopicTabHeading from "@/components/partials/TopicTabHeading";

// ---------------------------------------------------------------------------
// Root route — ports `app/layout.tsx` + `app/providers.tsx`.
// ---------------------------------------------------------------------------
const rootRoute = createRootRoute({
  component: () => (
    <Providers>
      <DocumentHead />
      <Outlet />
      <Toaster />
    </Providers>
  ),
});

// ---------------------------------------------------------------------------
// Authenticated layout — ports `app/(authenticated)/layout.tsx`.
// ---------------------------------------------------------------------------
const authenticatedLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authenticated",
  beforeLoad: async ({ location }) => {
    if (!(await apiClient.resume())) {
      queryClient.clear();
      throw toLogIn(location.href);
    }
    await gateKeys(location.pathname, location.href);
  },
  component: () => (
    <>
      <Navbar />
      <div className="min-h-screen bg-background font-sans antialiased mx-6 xl:mx-24 my-8">
        <Outlet />
      </div>
      <SigningExplanation />
      <Footer>
        <FooterColumn title="App" links={APP_LINKS} />
      </Footer>
    </>
  ),
});

// A topic's pages share its layout. topicId arrives decoded: do not decode it again.
const topicLayoutRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: "/topics/$topicId",
  // Loads the topic's name for the tab title. A failed fetch only costs the
  // name: the page's own queries surface the error.
  loader: async ({ params }) => {
    const topics = await queryClient
      .ensureQueryData(topicsQuery)
      .catch(() => undefined);
    return { topicName: topics?.find((t) => t.id === params.topicId)?.content?.name };
  },
  component: function TopicRoute() {
    const { topicId } = topicLayoutRoute.useParams();
    return (
      <TopicLayout topicId={topicId}>
        <Outlet />
      </TopicLayout>
    );
  },
});

// A topic sub-page's head: "Papers · <topic name> | MetaCensus".
const topicHead =
  (section: string) =>
  ({ matches }: { matches: Array<{ routeId: string; loaderData?: unknown }> }) => {
    const topicName = (
      matches.find((m) => m.routeId === topicLayoutRoute.id)?.loaderData as
        | { topicName?: string }
        | undefined
    )?.topicName;
    return pageHead({ title: topicName ? `${section} · ${topicName}` : section });
  };

/** A topic tab with no heading of its own: its title in the document head and its h1, named once. */
const topicTab = (name: string) => ({
  head: topicHead(name),
  heading: <TopicTabHeading>{name}</TopicTabHeading>,
});

// --- Auth routes -----------------------------------------------------------
// The app's own hostname has no landing page: `/` goes to the dashboard, which
// sends a signed-out visitor on to log-in.
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});

const logInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: LOGIN_PATH,
  validateSearch: returnSearch,
  head: () =>
    pageHead({
      title: "Log in",
      description:
        "Log in to MetaCensus to work on your topics, extract evidence from papers, and vote on consensus statements.",
    }),
  component: LogIn,
});

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-up",
  head: () =>
    pageHead({
      title: "Sign up",
      description:
        "Create a MetaCensus account to start a topic, turn papers into source-linked evidence, and vote on consensus statements.",
    }),
  loader: () => getPasskey().catch(() => undefined),
  component: SignUp,
});

// A device with no key asks here; no session is needed.
const addDeviceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routes.app.device,
  head: () => pageHead({ title: "Add this device" }),
  component: AddDevicePage,
});

// --- Authenticated routes --------------------------------------------------
const dashboardRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: "/dashboard",
  head: () => pageHead({ title: "Dashboard" }),
  component: Dashboard,
});

const accountRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: routes.app.account,
  validateSearch: returnSearch,
  head: () => pageHead({ title: "Account" }),
  component: Account,
});

const approveDeviceRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: routes.app.approveDevice,
  head: () => pageHead({ title: "Approve a device" }),
  component: ApproveDevice,
});

const contributorsRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: "/contributors",
  beforeLoad: () => {
    throw redirect({ to: "/topics", replace: true });
  },
});

const topicsRoute = createRoute({
  getParentRoute: () => authenticatedLayoutRoute,
  path: "/topics",
  validateSearch: topicsSearch,
  head: () => pageHead({ title: "Topics" }),
  component: TopicsPage,
});

const topicDashboardRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-dashboard",
  head: topicHead("Dashboard"),
  component: function TopicDashboardRoute() {
    const { topicId } = topicDashboardRoute.useParams();
    return <TopicDashboard topicId={topicId} />;
  },
});

// The old Details address opens the dashboard, which holds what it showed.
const topicDetailsRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-details",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/topics/$topicId/topic-dashboard", params, replace: true });
  },
});

const topicPapersTab = topicTab("Papers");
const topicPapersRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-papers",
  head: topicPapersTab.head,
  component: function TopicPapersRoute() {
    const { topicId } = topicPapersRoute.useParams();
    return (
      <>
        {topicPapersTab.heading}
        <Papers topicId={topicId} />
      </>
    );
  },
});

const topicPaperRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-papers/$paperId",
  head: topicHead("Paper"),
  component: function TopicPaperRoute() {
    const { topicId, paperId } = topicPaperRoute.useParams();
    return <TopicPaper params={{ topicId, paperId }} />;
  },
});

const topicMembersTab = topicTab("Members");
const topicMembersRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-members",
  head: topicMembersTab.head,
  component: function TopicMembersRoute() {
    const { topicId } = topicMembersRoute.useParams();
    return (
      <>
        {topicMembersTab.heading}
        <MembersPage topicId={topicId} />
      </>
    );
  },
});

// The old Contributors address, which the dashboard's links still use, opens Members.
const topicContributorsRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-contributors",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/topics/$topicId/topic-members", params, search: true, replace: true });
  },
});

const topicConsensusStatementsTab = topicTab("Statements");
const topicConsensusStatementsRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-consensus-statements",
  head: topicConsensusStatementsTab.head,
  component: function TopicConsensusStatementsRoute() {
    const { topicId } = topicConsensusStatementsRoute.useParams();
    return (
      <>
        {topicConsensusStatementsTab.heading}
        <ConsensusStatementsPage topicId={topicId} />
      </>
    );
  },
});

const topicProtocolTab = topicTab("Protocol");
const topicProtocolRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-protocol",
  head: topicProtocolTab.head,
  component: function TopicProtocolRoute() {
    const { topicId } = topicProtocolRoute.useParams();
    return (
      <>
        {topicProtocolTab.heading}
        <ProtocolPage topicId={topicId} />
      </>
    );
  },
});

// The old Extraction addresses: `topic-extraction` opens Schema, and `topic-extraction/$paperId` opens that paper's result.
const topicExtractionIndexRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-extraction",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/topics/$topicId/topic-review/schema", params, search: true, replace: true });
  },
});

const topicExtractionRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-extraction/$paperId",
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/topics/$topicId/topic-review/results/$paperId", params, search: true, replace: true });
  },
});

const topicResultsIndexRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/results",
  head: topicHead("Extraction"),
  component: function TopicResultsIndexRoute() {
    const { topicId } = topicResultsIndexRoute.useParams();
    return <TopicResultsIndex params={{ topicId }} />;
  },
});

const topicResultsRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/results/$paperId",
  head: topicHead("Extraction"),
  component: function TopicResultsRoute() {
    const { topicId, paperId } = topicResultsRoute.useParams();
    return <TopicResults params={{ topicId, paperId }} />;
  },
});

const topicReviewRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review",
  head: topicHead("Review"),
  component: function TopicReviewRoute() {
    const { topicId } = topicReviewRoute.useParams();
    return <TopicReview params={{ topicId }} />;
  },
});

const topicReviewUnitRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/units/$unitId",
  head: topicHead("Review"),
  component: function TopicReviewUnitRoute() {
    const { topicId, unitId } = topicReviewUnitRoute.useParams();
    return <TopicReviewUnit params={{ topicId, unitId }} />;
  },
});

const topicReviewSchemaTab = topicTab("Schema");
const topicReviewSchemaRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/schema",
  head: topicReviewSchemaTab.head,
  component: function TopicReviewSchemaRoute() {
    const { topicId } = topicReviewSchemaRoute.useParams();
    return (
      <>
        {topicReviewSchemaTab.heading}
        <TopicReviewSchema params={{ topicId }} />
      </>
    );
  },
});

const topicReviewDataRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/data",
  head: topicHead("Data"),
  validateSearch: (search: Record<string, unknown>) => ({
    // The rest of the address (the run) rides through untouched.
    ...search,
    mode: parseDataMode(search.mode) ?? undefined,
    // Declared so TanStack Router preserves them through navigate/search.
    ...Object.fromEntries(
      TABLE_STATE_PARAMS.map((k) => [
        k,
        typeof search[k] === "string" ? search[k] : undefined,
      ])
    ),
  }),
  beforeLoad: ({ search }) => {
    if (search.mode) return;
    const stored = readLastDataMode(localStorage);
    throw redirect({
      to: ".",
      search: { ...search, mode: resolveDataMode(null, stored) },
    });
  },
  component: function TopicReviewDataRoute() {
    const { topicId } = topicReviewDataRoute.useParams();
    return <TopicReviewData params={{ topicId }} />;
  },
});

const topicAnalysisRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-analysis",
  validateSearch: analysisSearch,
  head: topicHead("Analysis"),
  component: function TopicAnalysisRoute() {
    const { topicId } = topicAnalysisRoute.useParams();
    return <Analysis topicId={topicId} />;
  },
});

// One evidence question, worked paper by paper and then answered overall; the
// layout holds the member's answers across its pages.
const topicAnalysisQuestionRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-analysis/questions/$questionId",
  head: topicHead("Analysis"),
  component: function TopicAnalysisQuestionRoute() {
    const { topicId, questionId } = topicAnalysisQuestionRoute.useParams();
    return (
      <QuestionReview key={questionId} topicId={topicId} questionId={questionId}>
        <Outlet />
      </QuestionReview>
    );
  },
});

const topicAnalysisOpenRoute = createRoute({
  getParentRoute: () => topicAnalysisQuestionRoute,
  path: "/",
  component: OpenWalkPage,
});

const topicAnalysisPaperRoute = createRoute({
  getParentRoute: () => topicAnalysisQuestionRoute,
  path: "papers/$paperId",
  validateSearch: walkSearch,
  component: function TopicAnalysisPaperRoute() {
    const { questionId, paperId } = topicAnalysisPaperRoute.useParams();
    const { criterion } = topicAnalysisPaperRoute.useSearch();
    return <PaperStepPage key={`${questionId}/${paperId}`} paperId={paperId} criterion={criterion} />;
  },
});

const topicAnalysisAnswerRoute = createRoute({
  getParentRoute: () => topicAnalysisQuestionRoute,
  path: "answer",
  component: OverallStepPage,
});

const topicWorkbenchRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-workbench",
  head: topicHead("Workbench"),
  component: function TopicWorkbenchRoute() {
    const { topicId } = topicWorkbenchRoute.useParams();
    return <WorkbenchEntry topicId={topicId} />;
  },
});

// A new exploration: the run and the sandbox ride in the address until its
// first run. Without a run there is nothing to explore, so it is the entry page.
const topicWorkbenchNewRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-workbench/new",
  head: topicHead("Workbench"),
  validateSearch: (search: Record<string, unknown>) => ({
    run: typeof search.run === "string" ? search.run : "",
    sandbox: sandboxOf(search.sandbox),
  }),
  beforeLoad: ({ search, params }) => {
    if (!search.run) throw redirect({ to: "/topics/$topicId/topic-workbench", params, replace: true });
  },
  component: function TopicWorkbenchNewRoute() {
    const { topicId } = topicWorkbenchNewRoute.useParams();
    const { run, sandbox } = topicWorkbenchNewRoute.useSearch();
    return <Workbench key={run} topicId={topicId} runId={run} sandbox={sandbox} />;
  },
});

const topicWorkbenchSpecRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-workbench/$analysisSpecId",
  head: topicHead("Workbench"),
  validateSearch: (search: Record<string, unknown>) => ({ sandbox: sandboxOf(search.sandbox) }),
  component: function TopicWorkbenchSpecRoute() {
    const { topicId, analysisSpecId } = topicWorkbenchSpecRoute.useParams();
    const { sandbox } = topicWorkbenchSpecRoute.useSearch();
    return <Workbench key={analysisSpecId} topicId={topicId} analysisSpecId={analysisSpecId} sandbox={sandbox} />;
  },
});

// ---------------------------------------------------------------------------
const routeTree = rootRoute.addChildren([
  indexRoute,
  logInRoute,
  signUpRoute,
  addDeviceRoute,
  authenticatedLayoutRoute.addChildren([
    dashboardRoute,
    accountRoute,
    approveDeviceRoute,
    contributorsRoute,
    topicsRoute,
    topicLayoutRoute.addChildren([
      topicDashboardRoute,
      topicDetailsRoute,
      topicPapersRoute,
      topicPaperRoute,
      topicMembersRoute,
      topicContributorsRoute,
      topicConsensusStatementsRoute,
      topicExtractionIndexRoute,
      topicExtractionRoute,
      topicResultsIndexRoute,
      topicResultsRoute,
      topicReviewRoute,
      topicReviewUnitRoute,
      topicReviewSchemaRoute,
      topicReviewDataRoute,
      topicProtocolRoute,
      topicAnalysisRoute,
      topicAnalysisQuestionRoute.addChildren([
        topicAnalysisOpenRoute,
        topicAnalysisPaperRoute,
        topicAnalysisAnswerRoute,
      ]),
      topicWorkbenchRoute,
      topicWorkbenchNewRoute,
      topicWorkbenchSpecRoute,
    ]),
  ]),
]);

// `root` mode renders the 404 at the root route instead of inside the deepest
// matched layout, so an unknown path under `/topics/$topicId` gets the
// not-found page rather than the page nested in the app shell.
export const router = createRouter({
  routeTree,
  notFoundMode: "root",
  defaultNotFoundComponent: NotFoundPage,
  defaultErrorComponent: ErrorPage,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
