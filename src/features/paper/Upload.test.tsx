import { ToastProvider } from "@metacensus/library-ui";
import { ApiError } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ error: undefined as Error | undefined }));
// A server render runs no press, so a failed one is set on the mutation's result.
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useMutation: ((options) => {
      const result = actual.useMutation(options);
      return state.error ? { ...result, isError: true, error: state.error } : result;
    }) as typeof actual.useMutation,
  };
});

import { Upload } from "./Upload";

const render = () =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <Upload publicationId="pub1" versions={[]} />
      </ToastProvider>
    </QueryClientProvider>
  );

describe("Upload", () => {
  afterEach(() => {
    state.error = undefined;
  });

  it("shows the organization's seal its press makes, and no signature of the member's own", () => {
    const markup = render();
    expect(markup).toContain('data-badge="org-seal"');
    expect(markup).not.toContain('data-badge="user-signature"');
    expect(markup).toContain("An organization seals it");
  });

  it("says what was not saved, with the refusal's own words", () => {
    state.error = new ApiError("POST", "/publication-version/v1/file", 413, "x");
    expect(render()).toMatch(/role="alert".*The file was not saved\. The file is kept\. The file is larger than the server accepts\./);
  });

  it("says so when naming the version failed", () => {
    state.error = new ApiError("POST", "/api/publication/pub1/version", 404, "x");
    expect(render()).toMatch(/role="alert".*The file was not saved\. The file is kept\. This publication is no longer there\./);
  });
});
