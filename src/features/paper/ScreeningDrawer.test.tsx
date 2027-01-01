import { Identifier_Scheme, Prop_Type, PublicationVersion_Stage as Stage, type Publication, type PublicationFile } from "@metacensus/library-api";
import { PaperNames, publicationDateText, ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: { unsigned: {} },
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useRouter: () => ({ buildLocation: ({ to }: { to: string }) => ({ href: to }), navigate: vi.fn() }),
}));

import { memberListQuery, userQuery, usersQuery } from "@/features/members/queries";
import { papersQuery } from "@/features/papers";
import { paperScreeningQuery } from "@/features/papers/data/queries";
import { publicationsOf } from "@/features/papers/model/names";
import { selfQuery, topicVotesQuery } from "@/hooks/queries";
import { formatDateTime } from "@/lib/date";
import { filesQuery, versionsQuery } from "./queries";
import { ScreeningDrawer } from "./ScreeningDrawer";

const publication = (abstract: string): Publication => ({
  id: "pub1",
  identifiers: [{ scheme: Identifier_Scheme.Pmid, value: "12345678" }],
  title: "Sleep and memory",
  journal: "J Sleep",
  published: { year: "2021", month: "Mar", day: "4", season: "", medlineDate: "" },
  abstract,
  authors: [{ family: "Smith", given: "Jane", literal: "", orcid: "" }],
});

const file: PublicationFile = {
  id: "f1",
  recorded: "2026-01-02T09:00:00Z",
  publicationVersionId: "v1",
  sha256: "ab",
  name: "Smith 2021.pdf",
  authorId: "u2",
};

const render = ({
  member,
  abstract = "Sleep helps memory.",
  files = [],
  versionsFail = false,
}: {
  member: boolean;
  abstract?: string;
  files?: PublicationFile[];
  versionsFail?: boolean;
}) => {
  // A mounted query in error would refetch and read as pending; the failed read is held as it is.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const rows = [{ id: "p1", topicId: "t1", publicationId: "pub1", authorId: "u1", publication: publication(abstract) }];
  queryClient.setQueryData(papersQuery("t1").queryKey, rows);
  queryClient.setQueryData(selfQuery.queryKey, { id: "u1" } as never);
  queryClient.setQueryData(memberListQuery("t1").queryKey, [{ id: member ? "u1" : "u2" }]);
  queryClient.setQueryData(usersQuery().queryKey, [{ id: "u2", name: "Bo" }] as never);
  queryClient.setQueryData(userQuery("u2").queryKey, { id: "u2", name: "Bo" } as never);
  if (versionsFail) {
    queryClient.getQueryCache().build(queryClient, { queryKey: versionsQuery("pub1").queryKey }).setState({ status: "error", error: new Error("down"), fetchStatus: "idle" });
  } else {
    queryClient.setQueryData(versionsQuery("pub1").queryKey, [{ id: "v1", publicationId: "pub1", stage: Stage.VersionOfRecord, identifiers: [], published: "" }]);
  }
  queryClient.setQueryData(filesQuery("pub1").queryKey, files);
  queryClient.setQueryData(topicVotesQuery("t1").queryKey, []);
  queryClient.setQueryData(paperScreeningQuery("t1", "p1").queryKey, [
    { id: "s1", authorId: "u2", content: { topicId: "t1", type: Prop_Type.PaperScreen, description: "It fits.", subject: { paperId: "p1" } } },
  ]);
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <PaperNames papers={publicationsOf(rows)}>
        <ToastProvider>
          <ScreeningDrawer topicId="t1" paperId="p1" onClose={() => {}} />
        </ToastProvider>
      </PaperNames>
    </QueryClientProvider>
  );
};

describe("the screening drawer", () => {
  it("names the paper, then shows its title, journal, date, identifiers and abstract", () => {
    const markup = render({ member: true });

    expect(markup).toContain("2021\u00a0Smith");
    for (const text of ["Sleep and memory", "J Sleep", "PMID 12345678", "Sleep helps memory."]) expect(markup).toContain(text);
    expect(markup).toContain(publicationDateText(publication("").published)!);
    expect(markup).not.toContain("PubMed holds no abstract");
  });

  it("says PubMed holds no abstract when the paper has none", () => {
    expect(render({ member: true, abstract: "" })).toContain("PubMed holds no abstract for it.");
  });

  it("lists the files as the paper's page labels them, and links to read the paper", () => {
    const markup = render({ member: true, files: [file] });

    expect(markup).toContain("Full text");
    expect(markup).toContain(`Smith 2021.pdf · u2 · \u2068Bo\u2069 · ${formatDateTime("2026-01-02T09:00:00Z")}`);
    expect(markup).not.toContain("No PDF yet");
    expect(markup).toMatch(/href="\/topics\/t1\/topic-papers\/p1"[^>]*>Read the paper on its page</);
  });

  it("says there is no PDF yet, and offers a member the upload", () => {
    const markup = render({ member: true });

    expect(markup).toContain("No PDF yet");
    expect(markup).toContain("Upload a file");
  });

  it("says the versions could not be loaded, with a retry, in place of the absent Upload", () => {
    const markup = render({ member: true, versionsFail: true });

    expect(markup).toContain("The versions could not be loaded, so a file cannot be uploaded.");
    expect(markup).toContain("Try again");
    expect(markup).toContain("No PDF yet");
    expect(markup).not.toContain("Upload a file");
  });

  it("opens read-only for a non-member: the votes and the files, with no Propose, Vote or Upload", () => {
    const markup = render({ member: false, files: [file] });

    expect(markup).toContain("It fits.");
    expect(markup).toContain("Smith 2021.pdf");
    expect(markup).toContain("Read the paper on its page");
    for (const control of ["Upload a file", "Propose", "Cast vote", "Change your vote"]) expect(markup).not.toContain(control);
  });
});
