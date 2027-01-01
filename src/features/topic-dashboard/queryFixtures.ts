import type { UseQueryResult } from "@tanstack/react-query";
import { createElement } from "react";
import { vi } from "vitest";

// Fabricated query results for the cards' tests, one per state a card draws.

const result = <T,>(state: Partial<UseQueryResult<T, Error>>) =>
  ({ isPending: false, isFetching: false, isError: false, failureCount: 0, refetch: vi.fn(), ...state }) as UseQueryResult<T, Error>;

export const pending = <T,>() => result<T>({ isPending: true });
export const failed = <T,>() => result<T>({ isError: true, failureCount: 3 });
export const loaded = <T,>(data: T) => result<T>({ data });

/** `useRouterLink` without a router: the path as the href. */
export const routerLinkStub = () => ({
  useRouterLink: () => (to: string, search?: Record<string, string>) => ({ href: search ? `${to}?${new URLSearchParams(search)}` : to, linkProps: {} }),
});

export const paperNamesStub = (actual: object) => ({
  ...actual,
  useTopicPapers: () => ({ name: (id: string) => `Name of ${id}` }),
  PaperLink: ({ paperId, href }: { paperId: string; href?: string }) => createElement("a", { href }, `Name of ${paperId}`),
});
