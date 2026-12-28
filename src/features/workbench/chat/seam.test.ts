import { AnalysisSpec_Part } from "@metacensus/library-api";
import { describe, expect, it, vi } from "vitest";
import { agentMessage as agents, memberMessage as mine, proposalOver, sampleFixture } from "../fake/fixtures";
import { replyOf, specMessages } from "./seam";

describe("the chat seam", () => {
  it("draws an agent's proposal as its whole update, an about as an explanation, and the rest as text", () => {
    const spec = sampleFixture().specs[0]!;
    const reasons = [{ part: AnalysisSpec_Part.Question, key: "", param: "", why: "The question reads better as a rate." }];
    const proposal = proposalOver(spec, { question: "Q" }, reasons);
    expect(replyOf(agents(2, "Renames it.", { proposal }))).toMatchObject({ kind: "proposal", effect: "Renames it.", patch: { question: "Q", plan: spec.plan }, seq: 2, baseRevision: proposal.baseRevision, reasons });
    expect(replyOf(agents(2, "Because…", { about: { analysisId: "", step: "", ref: "", quote: "Odds ratio" } }))).toEqual({
      kind: "explanation",
      quote: { element: "Canvas", text: "Odds ratio" },
      text: "Because…",
    });
    expect(replyOf(agents(2, "Hello"))).toEqual({ kind: "text", text: "Hello" });
  });

  it("sends an Explain this's quote as the message's about", async () => {
    const sendAnalysisChatMessage = vi.fn(async () => mine(1, "x"));
    const messages = specMessages({ sendAnalysisChatMessage, listAnalysisChatMessages: vi.fn() }, "t1", "as1");
    await messages.send({ text: "Explain this: “1.8”", quote: { element: "Study 1", text: "1.8" } });
    expect(sendAnalysisChatMessage).toHaveBeenCalledWith({
      topicId: "t1",
      analysisSpecId: "as1",
      text: "Explain this: “1.8”",
      about: { analysisId: "", step: "", ref: "", quote: "1.8" },
    });
  });

  it("sends the names of the element an Explain this asks about beneath its quote", async () => {
    const sendAnalysisChatMessage = vi.fn(async () => mine(1, "x"));
    const messages = specMessages({ sendAnalysisChatMessage, listAnalysisChatMessages: vi.fn() }, "t1", "as1");
    const quote = { element: "Pooled odds ratio", text: "1.8" };
    await messages.send({ text: "Explain this", quote: { ...quote, names: { analysisId: "a1", step: "s1", ref: "s1/estimate" } } });
    await messages.send({ text: "Explain this", quote: { ...quote, names: { cell: { rowId: "p1-0", field: "estimate" } } } });
    expect(sendAnalysisChatMessage).toHaveBeenNthCalledWith(1, expect.objectContaining({ about: { analysisId: "a1", step: "s1", ref: "s1/estimate", quote: "1.8" } }));
    expect(sendAnalysisChatMessage).toHaveBeenNthCalledWith(2, expect.objectContaining({ about: { analysisId: "", step: "", ref: "", cell: { rowId: "p1-0", field: "estimate" }, quote: "1.8" } }));
  });
});
