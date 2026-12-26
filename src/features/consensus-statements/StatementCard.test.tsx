// @vitest-environment jsdom
import { Prop_Type, type VoteSigned } from "@metacensus/library-api";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Prop } from "../../../types/Prop";
import { StatementCard } from "./StatementCard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const membersRead = vi.hoisted(() => ({ refetch: vi.fn() }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQuery: () => ({ status: "error", data: undefined, error: new Error("boom"), refetch: membersRead.refetch }),
}));

const statement: Prop = { id: "s1", authorId: "u1", recorded: "2026-01-01T00:00:00Z", content: { topicId: "t", type: Prop_Type.Statement, description: "A statement" } };

let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = host = undefined;
  vi.clearAllMocks();
});

describe("StatementCard", () => {
  it("retries only the reads that failed", () => {
    const votes = { status: "success" as const, data: [] as VoteSigned[], error: null, refetch: vi.fn() };
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() =>
      root!.render(
        <StatementCard topicId="t" statement={statement} votes={votes} userId="u1" canVote={false} open={false} onOpen={() => {}} onClose={() => {}} onCast={() => {}} />
      )
    );
    const retry = [...host.querySelectorAll("button")].find((button) => /try again/i.test(button.textContent ?? ""));
    expect(retry).toBeDefined();
    act(() => retry!.click());
    expect(membersRead.refetch).toHaveBeenCalledOnce();
    expect(votes.refetch).not.toHaveBeenCalled();
  });
});

