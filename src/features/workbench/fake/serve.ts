import { apiPrefix } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import type { Fake, FakeResponse } from "./fake";

const SERVED = new RegExp(`^${apiPrefix}/(topic/[^/]+/(analysis(-spec)?|run|paper-filter-preview)(/|$)|analysis-call$)`);

const respond = ({ status, body }: FakeResponse) => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** A `fetch` for Vitest, for `vi.stubGlobal("fetch", …)`: the fake answers
 *  what it serves, and the rest is refused as a network failure. */
export const fakeFetch =
  (fake: Fake): typeof fetch =>
  async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const response = fake.handle(init?.method ?? "GET", url.pathname + url.search, body);
    if (!response) throw new TypeError(`the fake serves no ${url.pathname}`);
    const { status, headers, body: text } = respond(response);
    return new Response(text, { status, headers });
  };

/** Serves the fake to a browser page. Routes registered later run first, so
 *  call this after the spec's own doubles and it answers the paths it holds,
 *  passing the rest on. */
export async function serveFake(page: Page, fake: Fake): Promise<void> {
  await page.route(
    (url) => SERVED.test(url.pathname),
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const body = request.postData() ? JSON.parse(request.postData()!) : undefined;
      const response = fake.handle(request.method(), url.pathname + url.search, body);
      return response ? route.fulfill(respond(response)) : route.fallback();
    },
  );
}
