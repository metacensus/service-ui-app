import { ApiError } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";

import { failureText } from "./failure";

const refused = (status: number, code?: string, requestId?: string) =>
  new ApiError(
    "POST",
    "/x",
    status,
    code ? JSON.stringify({ error: "words", code }) : "",
    requestId ? new Headers({ "X-Request-Id": requestId }) : undefined,
  );

describe("failureText", () => {
  it("says the sentence for the failure's code before the one for its status", () => {
    const sentences = { too_few_keys: "Keep two keys.", 409: "Already there." };
    expect(failureText(refused(409, "too_few_keys"), sentences, "Try again.")).toBe("Keep two keys.");
    expect(failureText(refused(409), sentences, "Try again.")).toBe("Already there.");
  });

  it("says the fallback for a failure with no sentence, and for an error that is not the API's", () => {
    expect(failureText(refused(500), { 409: "x" }, "Try again.")).toBe("Try again.");
    expect(failureText(new Error("down"), { 409: "x" }, "Try again.")).toBe("Try again.");
  });

  it("says the unserved sentence for a route the API does not serve", () => {
    expect(failureText(refused(501), { unserved: "Not yet." }, "Try again.")).toBe("Not yet.");
    expect(failureText(refused(503, "unavailable"), { unserved: "Not yet." }, "Try again.")).toBe("Not yet.");
  });

  it("appends the request id after the sentence when the response carried one", () => {
    expect(failureText(refused(404, undefined, "abc123"), { 404: "Gone." }, "Try again.")).toBe("Gone. (request id: abc123)");
    expect(failureText(refused(500, undefined, "abc123"), {}, "Try again.")).toBe("Try again. (request id: abc123)");
  });

  it("says nothing, with or without a request id, when nothing matched and the fallback is empty", () => {
    expect(failureText(refused(500, undefined, "abc123"), {}, "")).toBe("");
    expect(failureText(refused(500), {}, "")).toBe("");
  });
});
