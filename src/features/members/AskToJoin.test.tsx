import { ApiError } from "@metacensus/library-api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasskeyError } from "@/lib/passkey";
import { markSigned } from "@/lib/signingActivity";
import { badgesOn } from "@/test/badges";
import type { Standing } from "./hooks";

const state = vi.hoisted(() => ({
  standing: undefined as Standing | undefined,
  error: undefined as Error | undefined,
  readFailed: false,
  refetch: vi.fn(),
}));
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
const api = vi.hoisted(() => ({ createProp: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: api }));
vi.mock("@/hooks/useCanSign", () => ({ useCanSign: () => "yes" }));
vi.mock("@/hooks/useGetUserId", () => ({ useSelf: () => ({ data: { id: "u3", name: "Cy" } }) }));
vi.mock("./hooks", () => ({ useAdmissions: () => ({ standing: state.standing, isError: state.readFailed, refetch: state.refetch }) }));

import { AskToJoin } from "./AskToJoin";

const render = (inRow = false, withNote = false) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <AskToJoin topicId="t1" inRow={inRow} withNote={withNote} />
    </QueryClientProvider>
  );

describe("AskToJoin", () => {
  it("offers a non-member to ask to join, with the one badge its one signature earns", () => {
    state.standing = "outside";
    expect(render()).toContain("Ask to join");
    expect(badgesOn(render(), "Ask to join")).toBe(1);
    expect(badgesOn(render(true), "Ask to join")).toBe(1);
  });

  it("offers a note for the members only where asked, and the button stays one", () => {
    state.standing = "outside";
    expect(render()).not.toContain("Note for the members");
    const markup = render(false, true);
    expect(markup).toContain("Note for the members (optional)");
    expect(badgesOn(markup, "Ask to join")).toBe(1);
  });

  it("shows a pending request in place of the action", () => {
    state.standing = "asking";
    const markup = render();
    expect(markup).toContain("Request pending");
    expect(markup).not.toContain("Ask to join");
  });

  it("says a member is one, with no action", () => {
    state.standing = "member";
    const markup = render();
    expect(markup).toContain("Member");
    expect(markup).not.toContain("Ask to join");
  });

  it("shows nothing while standing is still being read", () => {
    state.standing = undefined;
    expect(render()).toBe("");
  });

  it("says when the reads behind standing failed, and offers to try again", () => {
    state.standing = undefined;
    state.readFailed = true;
    const markup = render();
    state.readFailed = false;
    expect(markup).toContain("Couldn&#x27;t check your membership");
    expect(markup).toContain("Try again");
    expect(markup).not.toContain("Ask to join");
  });

  describe("after a press", () => {
    afterEach(() => {
      state.error = undefined;
    });

    it("reads a dismissed prompt as the member's choice, with no alert", () => {
      state.standing = "outside";
      state.error = new PasskeyError("cancelled");
      const markup = render(true);
      expect(markup).toContain("Not signed. Nothing was saved.");
      expect(markup).not.toContain('role="alert"');
    });

    it("says what was not saved when the signature was made, and keeps nothing it has nothing to keep", () => {
      state.standing = "outside";
      markSigned();
      state.error = new ApiError("POST", "/topic/t1/prop", 500, "x");
      const markup = render(true);
      expect(markup).toMatch(/role="alert"[^>]*>Your signature was made, but your request was not saved\. Check your details and try again\./);
      expect(markup).not.toContain("is kept");
    });
  });

  it("says what the device will ask before the press on the topic's page, and says nothing in a table row", () => {
    state.standing = "outside";
    expect(render()).toContain("Your device will ask for your fingerprint, face or PIN.");
    expect(render(true)).not.toContain("fingerprint");
  });
});
