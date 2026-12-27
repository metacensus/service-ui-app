import { codedFailure } from "@/test/codedFailure";
import { describe, expect, it } from "vitest";

import { saveError } from "./queries";

const answered = (status: number, code = "") =>
  codedFailure("POST", "/topic/t1/protocol", status, code);

describe("a protocol route's answer", () => {
  it("of 501, or 503 coded unavailable, says saving is not available yet", () => {
    expect(saveError(answered(501))).toBe("Saving protocols is not available yet.");
    expect(saveError(answered(503, "unavailable"))).toBe("Saving protocols is not available yet.");
  });

  it.each([
    [409, "Someone else created this topic's protocol first."],
    [400, "Reopen it and try again."],
    [403, "Only the topic's members"],
    [500, "We couldn't save the protocol."],
  ])("of %i says why the save failed", (status, text) => {
    expect(saveError(answered(status))).toContain(text);
  });
});
