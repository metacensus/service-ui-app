import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ standing: undefined as string | undefined }));
vi.mock("./hooks", () => ({ useAdmissions: () => ({ standing: state.standing }) }));
vi.mock("./AskToJoin", () => ({ AskToJoin: ({ withNote }: { withNote?: boolean }) => <button>Ask to join{withNote ? " with note" : ""}</button> }));

import { JoinBand } from "./JoinBand";

const render = (standing: string | undefined) => {
  state.standing = standing;
  return renderToStaticMarkup(<JoinBand topicId="t1" />);
};

describe("JoinBand", () => {
  it("offers a non-member the way in, with the note", () => {
    const markup = render("outside");
    expect(markup).toContain('aria-label="Join this topic"');
    expect(markup).toContain("Only the topic&#x27;s members vote on its statements and papers.");
    expect(markup).toContain("Ask to join with note");
  });

  it("stays while a request is pending, which AskToJoin says", () => {
    expect(render("asking")).toContain("Join this topic");
  });

  it("draws nothing for a member or while standing is unknown", () => {
    expect(render("member")).toBe("");
    expect(render(undefined)).toBe("");
  });
});
