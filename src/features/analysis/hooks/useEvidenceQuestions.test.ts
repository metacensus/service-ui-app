import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listQuestions, setHold } = vi.hoisted(() => ({ listQuestions: vi.fn(), setHold: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiClient: { unsigned: { listQuestions, setHold } } }));

import { claimEach } from "./useEvidenceQuestions";
import { evidenceQuestionsQuery } from "../queries";

describe("evidenceQuestionsQuery", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads the topic's questions from the Client", async () => {
    listQuestions.mockResolvedValue([{ id: "q1" }]);
    await expect(new QueryClient().fetchQuery(evidenceQuestionsQuery("t1"))).resolves.toEqual([{ id: "q1" }]);
    expect(listQuestions).toHaveBeenCalledWith({ topicId: "t1" });
  });
});

describe("claimEach", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requests every id and returns only the ones that failed, with why", async () => {
    const why = new Error("refused");
    setHold.mockImplementation(({ questionId }: { questionId: string }) => (questionId === "q2" ? Promise.reject(why) : Promise.resolve()));
    const failed = await claimEach("t1", ["q1", "q2", "q3"]);
    expect(setHold).toHaveBeenCalledTimes(3);
    expect(setHold).toHaveBeenCalledWith({ topicId: "t1", questionId: "q3", held: true });
    expect([...failed]).toEqual([["q2", why]]);
  });
});
