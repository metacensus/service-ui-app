import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ users: {} as Record<string, unknown> }));
vi.mock("@/features/members", () => ({ useUsers: () => state.users }));

import Contributors from "./page";

const ada = { id: "u1", name: "Ada", email: "ada@example.org", country: "GB" };

describe("Contributors", () => {
  beforeEach(() => {
    state.users = { isPending: false, isError: false, data: [ada], refetch: vi.fn() };
  });

  it("lists each user's name and country, and never an email", () => {
    state.users = { ...state.users, data: [ada, { id: "u2", name: "", email: "bo@example.org", country: "FR" }] };
    const markup = renderToStaticMarkup(<Contributors />);
    expect(markup).toContain("Contributors");
    expect(markup).toContain("Search contributors.");
    for (const text of ["u1 · \u2068Ada\u2069", "GB", ">u2<", "FR"]) expect(markup).toContain(text);
    expect(markup).not.toMatch(/@example\.org|Email/);
  });

  it("tells apart two users who share a name", () => {
    state.users = { ...state.users, data: [ada, { ...ada, id: "u3" }] };
    const markup = renderToStaticMarkup(<Contributors />);
    expect(markup).toContain("u1 · \u2068Ada\u2069");
    expect(markup).toContain("u3 · \u2068Ada\u2069");
  });

  it("offers a retry when the users did not load", () => {
    state.users = { isPending: false, isError: true, data: undefined, refetch: vi.fn() };
    const markup = renderToStaticMarkup(<Contributors />);
    expect(markup).toContain("did not load");
    expect(markup).toContain("Try again");
  });

  it("says when there are no users", () => {
    state.users = { isPending: false, isError: false, data: [], refetch: vi.fn() };
    expect(renderToStaticMarkup(<Contributors />)).toContain("No contributors yet.");
  });
});
