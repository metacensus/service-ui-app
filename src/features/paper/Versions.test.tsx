import {
  ApiError,
  Identifier_Scheme,
  PublicationVersion_Stage as Stage,
  type PublicationFileSigned,
  type PublicationVersion,
} from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { formatDateTime } from "@/lib/date";
import { codedFailure } from "@/test/codedFailure";
import { createHash } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  token: "the-token",
  resume: vi.fn(),
  listPublicationFilesSigned: vi.fn(),
  createPublicationFile: vi.fn(),
  getPublicationFile: vi.fn(),
  unsigned: { listPublicationVersions: vi.fn(), createPublicationVersion: vi.fn() },
}));
const sessionHeaders = vi.hoisted(() => vi.fn());
vi.mock("@/lib/apiClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apiClient")>()),
  apiClient: client,
  is4xx: () => false,
  sessionHeaders,
}));

import { fileSource, filesQuery, uploadFile, uploadReason, versionsQuery } from "./files";
import { Versions } from "./Versions";

const versions: PublicationVersion[] = [
  { id: "v1", publicationId: "pub1", stage: Stage.VersionOfRecord, identifiers: [], published: "2021 Mar 4" },
  {
    id: "v2",
    publicationId: "pub1",
    stage: Stage.AuthorsOriginal,
    identifiers: [{ scheme: Identifier_Scheme.Arxiv, value: "2101.00001v2" }],
    published: "2020 Dec 1",
  },
];
const files: PublicationFileSigned[] = [
  {
    id: "f1",
    recorded: "2026-01-02T09:00:00Z",
    content: { publicationVersionId: "v1", sha256: "ab", name: "Smith 2021.pdf" },
    authorId: "u2",
  },
  { id: "f3", recorded: "2026-01-02T15:30:00Z", content: { publicationVersionId: "v1", sha256: "ef" }, authorId: "" },
  { id: "f2", recorded: "2026-01-03T00:00:00Z", authorId: "", removal: { userId: "u1", recorded: "2026-01-04T00:00:00Z" } },
];

const asMember = (queryClient: QueryClient, member = true) => {
  queryClient.setQueryData(["user-self"], { id: "u1" });
  queryClient.setQueryData(["member-list", "t1"], member ? [{ id: "u1" }] : [{ id: "u2" }]);
  queryClient.setQueryData(["user", "u1"], { id: "u1", name: "Ada" });
  queryClient.setQueryData(["user", "u2"], { id: "u2", name: "Bo" });
  queryClient.setQueryData(["users"], [{ id: "u1", name: "Ada" }, { id: "u2", name: "Bo" }]);
};

/** The API's 503 for a route with no store behind it. */
const unavailable = (method: string, url: string) =>
  codedFailure(method, url, 503, "unavailable", "no file store");

const render = (queryClient: QueryClient, member = true) => {
  asMember(queryClient, member);
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <Versions topicId="t1" publicationId="pub1" />
    </QueryClientProvider>
  );
};

beforeEach(() => vi.clearAllMocks());

describe("the versions section", () => {
  it("lists each version with its files beneath it", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(versionsQuery("pub1").queryKey, versions);
    queryClient.setQueryData(filesQuery("pub1").queryKey, files);

    const markup = render(queryClient);

    // Each version's card, holding its own files.
    const [record, original] = markup.split('<article class="mc-card">').slice(1);
    expect(record).toContain("Version of record");
    expect(record).toContain("Published 2021 Mar 4");
    expect(formatDateTime("2026-01-02T09:00:00Z")).not.toBe(formatDateTime("2026-01-02T15:30:00Z"));
    expect(record).toContain(`Smith 2021.pdf · u2 · \u2068Bo\u2069 · ${formatDateTime("2026-01-02T09:00:00Z")}`);
    expect(record).toContain(`PDF · ${formatDateTime("2026-01-02T15:30:00Z")}`);
    expect(record).not.toContain(formatDateTime("2026-01-03T00:00:00Z"));
    expect(record.match(/<button/g)).toHaveLength(2);
    expect(original).toContain("Author&#x27;s original");
    expect(original).toContain("arXiv 2101.00001v2");
    expect(original).toContain("No file of this version yet.");
    expect(markup).toContain("Upload a file");
  });

  it("says files are not available yet when the file routes answer unavailable, and offers no upload", async () => {
    // A mount would read again what failed; a server render shows the failure instead.
    const queryClient = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    queryClient.setQueryData(versionsQuery("pub1").queryKey, versions);
    client.listPublicationFilesSigned.mockRejectedValue(unavailable("GET", "/publication/pub1/file"));
    await queryClient.prefetchQuery(filesQuery("pub1"));

    const markup = render(queryClient);

    expect(client.listPublicationFilesSigned).toHaveBeenCalledTimes(1);
    expect(markup).toContain("Files are not available yet.");
    expect(markup).toContain("Version of record");
    expect(markup).not.toContain("Upload a file");
    expect(markup).not.toContain("PDF ·");
  });

  it.each([
    ["a 503", new ApiError("GET", "/publication/pub1/file", 503, "")],
    ["a network error", new TypeError("Failed to fetch")],
  ])("says the files could not be loaded on %s, not that they are unavailable", async (_, error) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
    queryClient.setQueryData(versionsQuery("pub1").queryKey, versions);
    client.listPublicationFilesSigned.mockRejectedValue(error);
    await queryClient.prefetchQuery({ ...filesQuery("pub1"), retry: false });

    const markup = render(queryClient);

    expect(markup).toContain("The files could not be loaded.");
    expect(markup).not.toContain("not available yet");
  });

  it("picks the version of record for an upload, wherever it is listed", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(versionsQuery("pub1").queryKey, [...versions].reverse());
    queryClient.setQueryData(filesQuery("pub1").queryKey, []);

    expect(render(queryClient)).toContain('<option value="v1" selected="">');
  });

  it("asks for a version when none is the version of record", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(versionsQuery("pub1").queryKey, versions.slice(1));
    queryClient.setQueryData(filesQuery("pub1").queryKey, []);

    const markup = render(queryClient);
    expect(markup).toContain('<option value="" disabled="" selected="">Choose</option>');
    expect(markup).not.toContain('<option value="v2" selected="">');
  });

  it("offers no upload to a caller who is not a member", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(versionsQuery("pub1").queryKey, versions);
    queryClient.setQueryData(filesQuery("pub1").queryKey, files);

    const markup = render(queryClient, false);

    expect(markup).not.toContain("Upload a file");
    expect(markup).toContain("PDF ·");
  });

  it("says when the publication has no versions", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(versionsQuery("pub1").queryKey, []);
    queryClient.setQueryData(filesQuery("pub1").queryKey, []);

    expect(render(queryClient)).toContain("No version of this publication has been named yet.");
  });
});

describe("uploadFile", () => {
  const pdf = new File(["%PDF-1.4"], "Smith 2021.pdf");

  beforeEach(() => client.createPublicationFile.mockResolvedValue({}));

  it("posts the bytes as a file of the version picked, named by their lowercase hex digest", async () => {
    await uploadFile("pub1", { id: "v1" }, pdf);

    expect(client.unsigned.createPublicationVersion).not.toHaveBeenCalled();
    const [{ publicationVersionId, content, bytes }] = client.createPublicationFile.mock.calls[0];
    expect(publicationVersionId).toBe("v1");
    expect(content).toEqual({
      publicationVersionId: "v1",
      sha256: createHash("sha256").update("%PDF-1.4").digest("hex"),
      name: "Smith 2021.pdf",
    });
    expect(new TextDecoder().decode(bytes)).toBe("%PDF-1.4");
  });

  it("finds or creates the version named by stage and date first", async () => {
    client.unsigned.createPublicationVersion.mockResolvedValue({ id: "v3" });

    await uploadFile("pub1", { stage: Stage.AcceptedManuscript, published: "2021 Jan" }, pdf);

    expect(client.unsigned.createPublicationVersion).toHaveBeenCalledWith({
      publicationId: "pub1",
      stage: Stage.AcceptedManuscript,
      identifiers: [],
      published: "2021 Jan",
    });
    expect(client.createPublicationFile.mock.calls[0][0].publicationVersionId).toBe("v3");
  });
});

describe("uploadReason", () => {
  const failed = (status: number) => new ApiError("POST", "/publication-version/v1/file", status, "");

  it.each([
    [400, "it is not a PDF"],
    [404, "That version is no longer there."],
    [413, "larger than 32 MiB"],
  ])("says what a %i means", (status, text) => {
    expect(uploadReason(failed(status))).toContain(text);
  });

  it("says uploading is not available yet when the API answers unavailable", () => {
    expect(uploadReason(unavailable("POST", "/publication-version/v1/file"))).toContain("not available yet");
  });

  it("tells an unknown publication from an unknown version", () => {
    expect(uploadReason(new ApiError("POST", "/api/publication/pub1/version", 404, ""))).toBe(
      "This publication is no longer there."
    );
  });

  it.each([500, 503])("has no words of its own for a %i, which leaves the screen to the signed write's", (status) => {
    expect(uploadReason(failed(status))).toBeUndefined();
  });
});

describe("fileSource", () => {
  it("reads the file's URL with the session's token", () => {
    client.getPublicationFile.mockReturnValue("/api/publication/pub1/file/f1");

    const source = fileSource("pub1", "f1", "ab");

    expect(client.getPublicationFile).toHaveBeenCalledWith({ publicationId: "pub1", publicationFileId: "f1" });
    expect(source).toEqual({ url: "/api/publication/pub1/file/f1", sha256: "ab", headers: sessionHeaders });
  });
});
