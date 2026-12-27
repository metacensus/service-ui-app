import type { Answer, Grade } from "@metacensus/library-api";
import { describe, expect, it } from "vitest";
import { methodology, ordered } from "./fixtures";
import {
  ACROSS,
  choicesOf,
  choose,
  gradeFor,
  gradeOptions,
  nextPaper,
  over,
  paperDone,
  paperToGive,
  questionCriteria,
  saveState,
  settle,
  toGive,
  type Choices,
} from "./review";

const papers = ["papr:1", "papr:2"];

const done = (choices: Choices, paperId: string) =>
  ordered.reduce(
    (c, { criterion, options }) => choose(c, paperId, criterion.criterionId, { value: options[0]!.value, reason: "As read." }),
    choices,
  );

describe("the methodology's criteria", () => {
  it("asks each paper its Paper groups in order, and the question its Question groups", () => {
    expect(ordered.map(({ criterion }) => criterion.criterionId)).toEqual(["crit:bias", "crit:size", "crit:own"]);
    expect(ordered[0]!.group.title).toBe("Risk of bias");
    expect(questionCriteria(methodology).map(({ criterion }) => criterion.criterionId)).toEqual(["crit:consistent"]);
  });

  it("reads each criterion's options and the grades from their scales", () => {
    expect(ordered[0]!.options.map((o) => o.value)).toEqual(["low", "high", "na"]);
    expect(gradeOptions(methodology).map((o) => o.value)).toEqual(["strong", "weak"]);
  });
});

describe("nextPaper", () => {
  it("leads to the next paper not done, done or not itself", () => {
    expect(nextPaper(ordered, {}, papers, "papr:1")).toEqual({ to: "paper", paperId: "papr:2" });
    expect(nextPaper(ordered, done({}, "papr:1"), papers, "papr:1")).toEqual({ to: "paper", paperId: "papr:2" });
  });

  it("skips a paper done, and wraps round to one before", () => {
    const three = ["a", "b", "c"];
    expect(nextPaper(ordered, done({}, "b"), three, "a")).toEqual({ to: "paper", paperId: "c" });
    expect(nextPaper(ordered, done({}, "b"), three, "c")).toEqual({ to: "paper", paperId: "a" });
  });

  it("leads to the overall answer once every other paper is done", () => {
    expect(nextPaper(ordered, done(done({}, "papr:1"), "papr:2"), papers, "papr:2")).toEqual({ to: "overall" });
    expect(nextPaper(ordered, done({}, "papr:1"), papers, "papr:2")).toEqual({ to: "overall" });
  });
});

describe("paperDone", () => {
  const own = choose({}, "papr:1", "crit:own", { value: "yes", reason: "Table 2." });

  it("waits on a required answer and a required reason, not on an optional criterion", () => {
    expect(paperDone(ordered, {}, "papr:1")).toBe(false);
    expect(paperDone(ordered, choose({}, "papr:1", "crit:own", { value: "yes" }), "papr:1")).toBe(false);
    expect(paperDone(ordered, own, "papr:1")).toBe(true);
  });

  it("counts a not-applicable option as an answer", () => {
    const required = [{ ...ordered[0]!, criterion: { ...ordered[0]!.criterion, required: true } }, ...ordered.slice(1)];
    expect(paperDone(required, own, "papr:1")).toBe(false);
    expect(paperDone(required, choose(own, "papr:1", "crit:bias", { value: "na" }), "papr:1")).toBe(true);
  });
});

describe("paperToGive", () => {
  it("names each required answer missing, then each required reason", () => {
    expect(paperToGive(ordered, {}, "papr:1")).toEqual(["Changed response", "the reason for Changed response"]);
    expect(paperToGive(ordered, choose({}, "papr:1", "crit:own", { value: "yes" }), "papr:1")).toEqual([
      "the reason for Changed response",
    ]);
    expect(paperToGive(ordered, done({}, "papr:1"), "papr:1")).toEqual([]);
  });
});

describe("toGive", () => {
  it("names the papers, the question's own criteria, the grade and its reason", () => {
    expect(toGive(methodology, papers, {}, { grade: "", reason: "" })).toEqual([
      "answers on 2 papers",
      "Consistency",
      "Evidence level",
      "the reason for Evidence level",
    ]);
  });

  it("is empty once everything a submission needs is given", () => {
    const choices = choose(done(done({}, "papr:1"), "papr:2"), ACROSS, "crit:consistent", { value: "yes" });
    expect(toGive(methodology, papers, choices, { grade: "strong", reason: "Three trials agree." })).toEqual([]);
  });
});

const answer = (userId: string, value: string): Answer => ({
  topicId: "topc:1",
  questionId: "evq:1",
  paperId: "papr:1",
  criterionId: "crit:bias",
  userId,
  value,
  reason: "",
  anchors: [],
});

describe("choicesOf", () => {
  it("keys the member's answers by paper and criterion, and leaves out another member's", () => {
    expect(choicesOf([answer("u", "low"), answer("other", "high")], "u")).toEqual({
      "papr:1": { "crit:bias": { value: "low", reason: "", anchors: [] } },
    });
  });
});

describe("gradeFor", () => {
  it("keeps only the caller's grade", () => {
    const grade = (userId: string): Grade => ({ topicId: "topc:1", questionId: "evq:1", userId, grade: "weak", reason: "" });
    expect(gradeFor([grade("other")], "u")).toBeNull();
    expect(gradeFor([grade("other"), grade("u")], "u")?.userId).toBe("u");
  });
});

describe("over and settle", () => {
  const server = choose({}, "papr:1", "crit:bias", { value: "low" });

  it("shows a change over the server's answer until its save settles, then the server's", () => {
    const changes = choose({}, "papr:1", "crit:bias", { value: "high" });
    expect(over(server, changes)["papr:1"]!["crit:bias"]!.value).toBe("high");
    const settled = settle(changes, "papr:1", "crit:bias", { value: "high", reason: "" });
    expect(over(server, settled)["papr:1"]!["crit:bias"]!.value).toBe("low");
  });

  it("keeps a change made again while an earlier save was in flight", () => {
    const changes = choose({}, "papr:1", "crit:bias", { value: "na" });
    expect(settle(changes, "papr:1", "crit:bias", { value: "high", reason: "" })).toBe(changes);
  });
});

describe("saveState", () => {
  const none = { submitted: false, failed: false, pending: false, saved: false };

  it("names a refusal over a save under way, and nothing once submitted", () => {
    expect(saveState({ ...none, failed: true, pending: true })).toBe("failed");
    expect(saveState({ ...none, pending: true, saved: true })).toBe("busy");
    expect(saveState({ ...none, saved: true })).toBe("done");
    expect(saveState({ ...none, submitted: true, failed: true })).toBe("idle");
    expect(saveState(none)).toBe("idle");
  });
});
