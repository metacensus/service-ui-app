import { ProtocolElement_Type, type Protocol } from "@metacensus/library-api";
import { leaf } from "@metacensus/library-api/signing";
import { describe, expect, it } from "vitest";

import { codedFailure } from "@/test/codedFailure";
import { ProtocolChanged, registerError } from "./registrations";

const answered = (status: number, code = "") =>
  codedFailure("POST", "/topic/t1/protocol/p/registration", status, code);

describe("a registration's answer", () => {
  it("of 501, or 503 coded unavailable, says registering is not available yet", () => {
    expect(registerError(answered(501))).toBe("Registering protocols is not available yet.");
    expect(registerError(answered(503, "unavailable"))).toBe("Registering protocols is not available yet.");
  });

  it.each([
    [403, "Only the topic's members"],
    [404, "no longer exists"],
    [409, "already registered"],
    [422, "changed as you registered it"],
    [500, "Try again."],
  ])("of %i says why the registration failed", (status, text) => {
    expect(registerError(answered(status))).toContain(text);
  });

  it("names a save made since the page read the protocol", () => {
    expect(registerError(new ProtocolChanged())).toContain("Someone saved the protocol since you read it.");
  });
});

describe("a protocol's fingerprint", () => {
  const saved: Protocol = {
    id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480",
    recorded: "2026-01-01T00:00:00Z",
    topicId: "t1",
    sections: [
      {
        sectionId: "psec:0192a642-817d-7a3e-a282-d7a282ebd481",
        title: "Participants",
        elements: [
          {
            elementId: "pelm:0192a642-817d-7a3e-a282-d7a282ebd482",
            type: ProtocolElement_Type.Number,
            name: "enrolled",
            label: "Enrolled",
            placeholder: "",
            required: true,
            options: [],
          },
        ],
      },
    ],
  };
  const fingerprint = (protocol: Protocol) => leaf(protocol as unknown as Record<string, unknown>);

  it("is the same over the answer as parsed from the wire", async () => {
    expect(await fingerprint(JSON.parse(JSON.stringify(saved)))).toBe(await fingerprint(saved));
    expect(await fingerprint(saved)).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("changes when only `recorded` does, as every save mints it again", async () => {
    expect(await fingerprint({ ...saved, recorded: "2026-01-02T00:00:00Z" })).not.toBe(await fingerprint(saved));
  });
});
