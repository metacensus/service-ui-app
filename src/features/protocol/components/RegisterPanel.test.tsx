import type { Protocol, ProtocolRegistrationSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { formatDateTime } from "@/lib/date";

const sha = (c: string) => `sha256:${c.repeat(64)}`;
const state = vi.hoisted(() => ({
  registrations: [] as unknown[],
  shown: "",
  error: undefined as Error | undefined,
  ProtocolChanged: class extends Error {},
}));
vi.mock("../data/registrations", () => ({
  useRegistrations: () => ({ data: state.registrations, isPending: false, isError: false, error: null, refetch: vi.fn() }),
  useFingerprint: () => ({ data: state.shown }),
  useRegister: () => ({ mutate: vi.fn(), isPending: false, isError: !!state.error, isSuccess: false, error: state.error ?? null }),
  registerError: () => "",
  ProtocolChanged: state.ProtocolChanged,
}));
vi.mock("@/hooks/useCanSign", () => ({ useCanSign: () => "yes" }));
vi.mock("@/features/members", () => ({
  useUsers: () => ({ data: [{ id: "u1", name: "Ada" }] }),
}));
vi.mock("@/components/shared/SignedWrite", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  SignPrompt: () => <p role="status" />,
}));

import { RegisterPanel } from "./RegisterPanel";

const protocol: Protocol = { id: "p", topicId: "t1", sections: [] };
const registration = (id: string, c: string, recorded: string): ProtocolRegistrationSigned => ({
  id,
  recorded,
  authorId: "u1",
  content: { topicId: "t1", protocolId: "p", protocolSha256: sha(c) },
});
const older = registration("r1", "a", "2026-01-01T09:00:00Z");
const newer = registration("r2", "b", "2026-01-02T09:00:00Z");

const render = ({ member = true, dirty = false } = {}) =>
  renderToStaticMarkup(<RegisterPanel topicId="t1" protocol={protocol} member={member} dirty={dirty} />);

describe("RegisterPanel", () => {
  beforeEach(() => {
    state.registrations = [older, newer];
    state.shown = sha("b");
    state.error = undefined;
  });

  it("says the draft matches the standing registration, and why Register is off", () => {
    const html = render();
    expect(html).toContain(`Registered ${formatDateTime(newer.recorded!)} · matches the draft`);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>.*Register this version/);
    expect(html).toContain("This version is already registered.");
  });

  it("says the draft was edited since the standing registration", () => {
    state.shown = sha("c");
    expect(render()).toContain(`Draft · edited since ${formatDateTime(newer.recorded!)}`);
  });

  it("asks for a save before a draft with unsaved changes registers", () => {
    state.shown = sha("c");
    expect(render({ dirty: true })).toContain("Save the draft first");
  });

  it("offers a non-member no Register, and still lists the registrations", () => {
    const html = render({ member: false });
    expect(html).not.toContain("Register this version");
    // The registrations' hidden wait status is the only status region.
    expect(html).not.toMatch(/role="status"(?! class="mc-visually-hidden")/);
    expect(html).toContain("<ol");
  });

  it("offers a retry after a failure, but not after a changed draft, which shows the newer one", () => {
    state.error = new Error("500");
    expect(render()).toContain("Press Register this version to try again.");
    state.error = new state.ProtocolChanged();
    expect(render()).not.toContain("to try again");
  });

  it("lists the registrations newest first, the latest standing", () => {
    const items = render().split("<li").slice(1);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("Standing");
    expect(items[0]).toContain(formatDateTime(newer.recorded!));
    expect(items[0]).toContain("u1 · \u2068Ada\u2069");
    expect(items[1]).not.toContain("Standing");
  });
});
