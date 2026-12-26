import { AnalysisSandbox_Kind, AnalysisSession_State as State, apiPrefix } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { createFake } from "../fake/fake";
import { FixtureBuilder } from "../fake/fixtures";
import { presenceLabel, presenceOf } from "./SessionDot";

const session = (state: State, since?: string) => ({ topicId: "t1", analysisSpecId: "as1", state, since });

describe("the session dot", () => {
  it("reads Idle as Connected, Reading as Working, and Failed or no session as Not connected", () => {
    expect(presenceOf(session(State.Idle))).toBe("Connected");
    expect(presenceOf(session(State.Reading))).toBe("Working");
    expect(presenceOf(session(State.Failed))).toBe("Not connected");
    expect(presenceOf(undefined)).toBe("Not connected");
  });

  it("says since when only where the session sets since", () => {
    expect(presenceLabel("Working", undefined)).toBe("Working");
    expect(presenceLabel("Working", new Date(2026, 0, 2, 15, 4).toISOString())).toMatch(/^Working since 3:04\s?PM$/);
  });
});

describe("the fake's session route", () => {
  const read = (fake: ReturnType<typeof createFake>) => fake.handle("GET", `${apiPrefix}/topic/t1/analysis-spec/as2/session`);

  it("serves Idle with no since before any message, Reading after a member's message, and Idle after the reply", () => {
    const fake = createFake({ fixture: new FixtureBuilder().spec("as2", { sandbox: AnalysisSandbox_Kind.StatsPython }).build(), replies: [[{ text: "Hello" }]] });
    expect(read(fake)?.body).toMatchObject({ state: State.Idle, since: undefined });
    fake.handle("POST", `${apiPrefix}/topic/t1/analysis-spec/as2/message`, { text: "Hi" });
    expect(read(fake)?.body).toMatchObject({ state: State.Reading });
    fake.handle("GET", `${apiPrefix}/topic/t1/analysis-spec/as2/message?after=0`);
    expect(read(fake)?.body).toMatchObject({ state: State.Idle });
  });

  it("serves the state it is told to, and 501 while unavailable", () => {
    expect(read(createFake({ session: State.Failed }))?.body).toMatchObject({ state: State.Failed });
    expect(read(createFake({ unavailable: true }))?.status).toBe(501);
  });
});
