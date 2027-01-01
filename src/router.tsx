import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
  type AsyncRouteComponent,
} from "@tanstack/react-router";
import { DisplayControls } from "@metacensus/library-ui";
import { type ReactNode, Suspense } from "react";

import { Footer, FooterColumn } from "@/components/Footer";
import { KeyWarning } from "@/components/KeyWarning";
import Navbar, { APP_LINKS } from "@/components/Navbar";
import { SigningExplanation } from "@/components/shared/SignedWrite";
import { apiClient } from "@/lib/apiClient";
import Providers from "@/app/providers";
import { DocumentHead } from "@/components/DocumentHead";
import { topicsQuery } from "@/hooks/queries";
import { pageHead } from "@/lib/head";
import { routes } from "@/lib/routes";
import { extractionTabPath, readExtractionTab } from "@/lib/extractionTab";
import { getPasskey } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { returnSearch, toLogIn } from "@/lib/returnPath";
import { LOGIN_PATH } from "@/lib/session";

// The error and not-found pages stay in the entry, so a chunk that fails to
// load still has a page to show.
import NotFoundPage from "@/app/(marketing)/not-found/page";
import ErrorPage from "@/app/(marketing)/error/page";
import { papersSearch } from "@/features/papers/model/view";
import { analysisSearch, walkSearch } from "@/features/analysis/model/place";
import { sandboxOf } from "@/features/workbench/entry/model";
import { topicsSearch } from "@/features/topics/topicsSearch";
import { TABLE_STATE_PARAMS } from "@/features/reviewer-workspace/model/returnContext";
import {
  parseDataMode,
  readLastDataMode,
  resolveDataMode,
} from "@/features/reviewer-workspace/model/dataMode";

import TopicTabHeading from "@/components/partials/TopicTabHeading";

const LogIn = lazyRouteComponent(() => import("@/app/(marketing)/log-in/page"));
const SignUp = lazyRouteComponent(() => import("@/app/(marketing)/sign-up/page"));
const AddKeyPage = lazyRouteComponent(() => import("@/app/(marketing)/add-key/page"));
const Dashboard = lazyRouteComponent(() => import("@/app/(authenticated)/dashboard/page"));
const Account = lazyRouteComponent(() => import("@/app/(authenticated)/account/page"));
const TopicsPage = lazyRouteComponent(() => import("@/features/topics"), "TopicsPage");
const TopicLayout = lazyRouteComponent(() => import("@/components/partials/TopicLayout"));
const TopicDashboard = lazyRouteComponent(() => import("@/features/topic-dashboard"), "TopicDashboard");
const Papers = lazyRouteComponent(() => import("@/features/papers/page"), "Papers");
const ScreeningDrawer = lazyRouteComponent(() => import("@/features/paper/drawer"), "ScreeningDrawer");
const TopicPaper = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-papers/[paperId]/page"));
const MembersPage = lazyRouteComponent(() => import("@/features/members"), "MembersPage");
const ConsensusStatementsPage = lazyRouteComponent(() => import("@/features/consensus-statements"), "ConsensusStatementsPage");
const ProtocolPage = lazyRouteComponent(() => import("@/features/protocol"), "ProtocolPage");
const TopicResultsIndex = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-review/results/page"));
const TopicResults = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-review/results/[paperId]/page"));
const TopicReview = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-review/page"));
const TopicReviewUnit = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-review/units/[unitId]/page"));
const TopicReviewSchema = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-review/schema/page"));
const TopicReviewData = lazyRouteComponent(() => import("@/app/(authenticated)/topics/[topicId]/topic-review/data/page"));
const Analysis = lazyRouteComponent(() => import("@/features/analysis"), "Analysis");
const QuestionReview = lazyRouteComponent(() => import("@/features/analysis"), "QuestionReview");
const OpenWalkPage = lazyRouteComponent(() => import("@/features/analysis"), "OpenWalkPage");
const PaperStepPage = lazyRouteComponent(() => import("@/features/analysis"), "PaperStepPage");
const OverallStepPage = lazyRouteComponent(() => import("@/features/analysis"), "OverallStepPage");
const WorkbenchEntry = lazyRouteComponent(() => import("@/features/workbench"), "WorkbenchEntry");
const Workbench = lazyRouteComponent(() => import("@/features/workbench"), "Workbench");

/** A route component that reads its params and renders a lazy page: the router preloads the page as it would its own. */
const rendering = <C extends () => ReactNode>(component: C, page: Pick<AsyncRouteComponent<never>, "preload">) =>
  Object.assign(component, { preload: page.preload });

// ---------------------------------------------------------------------------
// Root route — ports `app/layout.tsx` + `app/providers.tsx`.
// ---------------------------------------------------------------------------
const rootRoute = createRootRoute({
  component: () => (
    <Providers>
      <DocumentHead />
      <Outlet />
      <DisplayControls />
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
  },
  component: () => (
    <>
      <Navbar />
      <div className="min-h-screen bg-background font-sans antialiased mx-6 xl:mx-24 my-8">
        <KeyWarning />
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
  component: rendering(function TopicRoute() {
    const { topicId } = topicLayoutRoute.useParams();
    return (
      <TopicLayout topicId={topicId}>
        <Outlet />
      </TopicLayout>
    );
  }, TopicLayout),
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

// The device being added opens the link here, `/add-key#<id>.<userId>`; no session is needed.
const addKeyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: routes.app.addKey,
  head: () => pageHead({ title: "Add a key" }),
  component: AddKeyPage,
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
  // `addKey` opens the add-a-key dialog, as sign-up's landing does.
  validateSearch: (search: Record<string, unknown>) => (search.addKey === true ? { addKey: true as const } : {}),
  head: () => pageHead({ title: "Account" }),
  component: Account,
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
  component: rendering(function TopicDashboardRoute() {
    const { topicId } = topicDashboardRoute.useParams();
    return <TopicDashboard topicId={topicId} />;
  }, TopicDashboard),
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
  // `view` picks the list or the search; `paper` opens that paper's screening drawer beside it.
  validateSearch: (search: Record<string, unknown>) => ({
    ...papersSearch(search),
    paper: typeof search.paper === "string" && search.paper ? search.paper : undefined,
  }),
  component: rendering(function TopicPapersRoute() {
    const { topicId } = topicPapersRoute.useParams();
    const { paper, view } = topicPapersRoute.useSearch();
    const navigate = topicPapersRoute.useNavigate();
    return (
      <>
        {topicPapersTab.heading}
        <Papers topicId={topicId} view={view} />
        {paper && (
          <Suspense fallback={null}>
            <ScreeningDrawer
              topicId={topicId}
              paperId={paper}
              onClose={() => void navigate({ search: (prev) => ({ ...prev, paper: undefined }), resetScroll: false })}
            />
          </Suspense>
        )}
      </>
    );
  }, Papers),
});

const topicPaperRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-papers/$paperId",
  head: topicHead("Paper"),
  component: rendering(function TopicPaperRoute() {
    const { topicId, paperId } = topicPaperRoute.useParams();
    return <TopicPaper params={{ topicId, paperId }} />;
  }, TopicPaper),
});

const topicMembersTab = topicTab("Members");
const topicMembersRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-members",
  head: topicMembersTab.head,
  component: rendering(function TopicMembersRoute() {
    const { topicId } = topicMembersRoute.useParams();
    return (
      <>
        {topicMembersTab.heading}
        <MembersPage topicId={topicId} />
      </>
    );
  }, MembersPage),
});

// The old Contributors address, which bookmarks and old links still use, opens Members.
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
  component: rendering(function TopicConsensusStatementsRoute() {
    const { topicId } = topicConsensusStatementsRoute.useParams();
    return (
      <>
        {topicConsensusStatementsTab.heading}
        <ConsensusStatementsPage topicId={topicId} />
      </>
    );
  }, ConsensusStatementsPage),
});

const topicProtocolTab = topicTab("Protocol");
const topicProtocolRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-protocol",
  head: topicProtocolTab.head,
  component: rendering(function TopicProtocolRoute() {
    const { topicId } = topicProtocolRoute.useParams();
    return (
      <>
        {topicProtocolTab.heading}
        <ProtocolPage topicId={topicId} />
      </>
    );
  }, ProtocolPage),
});

// The old Extraction addresses: `topic-extraction` opens the tab used last, and `topic-extraction/$paperId` opens that paper's result.
const topicExtractionIndexRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-extraction",
  beforeLoad: ({ params }) => {
    throw redirect({ to: extractionTabPath(params.topicId, readExtractionTab(params.topicId)), search: true, replace: true });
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
  component: rendering(function TopicResultsIndexRoute() {
    const { topicId } = topicResultsIndexRoute.useParams();
    return <TopicResultsIndex params={{ topicId }} />;
  }, TopicResultsIndex),
});

const topicResultsRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/results/$paperId",
  head: topicHead("Extraction"),
  component: rendering(function TopicResultsRoute() {
    const { topicId, paperId } = topicResultsRoute.useParams();
    return <TopicResults params={{ topicId, paperId }} />;
  }, TopicResults),
});

const topicReviewRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review",
  head: topicHead("Review"),
  component: rendering(function TopicReviewRoute() {
    const { topicId } = topicReviewRoute.useParams();
    return <TopicReview params={{ topicId }} />;
  }, TopicReview),
});

const topicReviewUnitRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/units/$unitId",
  head: topicHead("Review"),
  component: rendering(function TopicReviewUnitRoute() {
    const { topicId, unitId } = topicReviewUnitRoute.useParams();
    return <TopicReviewUnit params={{ topicId, unitId }} />;
  }, TopicReviewUnit),
});

const topicReviewSchemaTab = topicTab("Schema");
const topicReviewSchemaRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-review/schema",
  head: topicReviewSchemaTab.head,
  component: rendering(function TopicReviewSchemaRoute() {
    const { topicId } = topicReviewSchemaRoute.useParams();
    return (
      <>
        {topicReviewSchemaTab.heading}
        <TopicReviewSchema params={{ topicId }} />
      </>
    );
  }, TopicReviewSchema),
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
  component: rendering(function TopicReviewDataRoute() {
    const { topicId } = topicReviewDataRoute.useParams();
    return <TopicReviewData params={{ topicId }} />;
  }, TopicReviewData),
});

const topicAnalysisRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-analysis",
  validateSearch: analysisSearch,
  head: topicHead("Analysis"),
  component: rendering(function TopicAnalysisRoute() {
    const { topicId } = topicAnalysisRoute.useParams();
    return <Analysis topicId={topicId} />;
  }, Analysis),
});

// One evidence question, worked paper by paper and then answered overall; the
// layout holds the member's answers across its pages.
const topicAnalysisQuestionRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-analysis/questions/$questionId",
  head: topicHead("Analysis"),
  component: rendering(function TopicAnalysisQuestionRoute() {
    const { topicId, questionId } = topicAnalysisQuestionRoute.useParams();
    return (
      <QuestionReview key={questionId} topicId={topicId} questionId={questionId}>
        <Outlet />
      </QuestionReview>
    );
  }, QuestionReview),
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
  component: rendering(function TopicAnalysisPaperRoute() {
    const { questionId, paperId } = topicAnalysisPaperRoute.useParams();
    const { criterion } = topicAnalysisPaperRoute.useSearch();
    return <PaperStepPage key={`${questionId}/${paperId}`} paperId={paperId} criterion={criterion} />;
  }, PaperStepPage),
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
  component: rendering(function TopicWorkbenchRoute() {
    const { topicId } = topicWorkbenchRoute.useParams();
    return <WorkbenchEntry topicId={topicId} />;
  }, WorkbenchEntry),
});

const topicWorkbenchSpecRoute = createRoute({
  getParentRoute: () => topicLayoutRoute,
  path: "topic-workbench/$analysisSpecId",
  head: topicHead("Workbench"),
  validateSearch: (search: Record<string, unknown>) => ({ sandbox: sandboxOf(search.sandbox) }),
  component: rendering(function TopicWorkbenchSpecRoute() {
    const { topicId, analysisSpecId } = topicWorkbenchSpecRoute.useParams();
    const { sandbox } = topicWorkbenchSpecRoute.useSearch();
    return <Workbench key={analysisSpecId} topicId={topicId} analysisSpecId={analysisSpecId} sandbox={sandbox} />;
  }, Workbench),
});

// ---------------------------------------------------------------------------
const routeTree = rootRoute.addChildren([
  indexRoute,
  logInRoute,
  signUpRoute,
  addKeyRoute,
  authenticatedLayoutRoute.addChildren([
    dashboardRoute,
    accountRoute,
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
