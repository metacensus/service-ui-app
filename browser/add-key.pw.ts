import { createHash } from "node:crypto";
import { apiPrefix as api, KeyRequest_State } from "@metacensus/library-api";
import type { Page, Route } from "@playwright/test";
import { axe, expect, json, registerPasskey, settled, test } from "./app";

// The new device opens the link signed out; the API's refusals the stops answer, and the browser's line for each, are on purpose.
test.use({ tolerated: [/status of (40[149]|503)|ERR_FAILED/] });

const id = "q2Zp0wV9cS1hY4mK7tB3xN6eR8uJ5aL0fG2dH9iO1sQ";
const link = `/add-key#${id}.u1`;
const preview = { userId: "u1", name: "Jane Smith", email: "j…@example.org" };
const refuse = (route: Route, status: number, code: string) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ code, error: code }) });

/**
 * The key-request routes as the new device meets them. The request reads absent until `approve()`, then Approved in
 * its reduced form; the session is taken only with the secret whose SHA-256 was first posted. `post` stands in for the
 * post's answer; `unserved` counts the reads of the preview and the session trades that answer 503 before one is served.
 */
async function serve(
  page: Page,
  {
    post,
    expires = new Date(Date.now() + 600_000).toISOString(),
    unserved = { preview: 0, session: 0 },
  }: { post?: (route: Route) => Promise<void>; expires?: string; unserved?: { preview: number; session: number } } = {}
) {
  const unavailable = (route: Route) => route.fulfill({ status: 503, contentType: "text/plain", body: "unavailable" });
  await page.route(`**${api}/user/u1/preview`, (route) =>
    unserved.preview-- > 0 ? unavailable(route) : route.fulfill(json(preview))
  );
  let verifier = "";
  let approved = false;
  const posted: unknown[] = [];
  await page.route(`**${api}/key-request`, (route) => {
    const body = route.request().postDataJSON();
    posted.push(body);
    verifier ||= body.sessionVerifier;
    if (post) return post(route);
    return route.fulfill(json({ ...body, id: body.keyRequestId, expires, state: KeyRequest_State.Pending }));
  });
  await page.route(`**${api}/key-request/${id}`, (route) =>
    approved ? route.fulfill(json({ id, expires, state: KeyRequest_State.Approved })) : refuse(route, 404, "not_found")
  );
  const secrets: string[] = [];
  await page.route(`**${api}/key-request/${id}/session`, (route) => {
    const { sessionSecret } = route.request().postDataJSON();
    secrets.push(sessionSecret);
    if (unserved.session-- > 0) return unavailable(route);
    return createHash("sha256").update(Buffer.from(sessionSecret, "base64url")).digest("base64url") === verifier
      ? route.fulfill(json({ token: "t", expiresIn: 900, refreshToken: "" }))
      : refuse(route, 401, "unauthenticated");
  });
  return {
    posted,
    secrets,
    approve: () => {
      approved = true;
    },
  };
}

const main = (page: Page) => page.getByRole("main");

async function expectAccessible(page: Page) {
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
}

/** No screen makes a kind of device or a gesture a requirement. */
async function expectNeutral(page: Page) {
  expect(await main(page).innerText()).not.toMatch(/touch|phone|macbook|iphone|laptop|tablet|fingerprint|face id/i);
}

test("the link names the account, asks twice, waits for approval, survives a reload, and signs the device in", async ({ context, page }) => {
  await registerPasskey(context, page);
  const served = await serve(page);
  await page.goto(link);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Add a key to u1 · \u2068Jane Smith\u2069's account?");
  await expect(main(page).getByText("j…@example.org")).toBeVisible();
  await expect(main(page).getByText("Your browser will ask you to confirm, twice")).toBeVisible();
  await expectNeutral(page);
  await expectAccessible(page);

  await main(page).getByRole("button", { name: "Add the key" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve this device");
  expect(served.posted).toHaveLength(1);
  expect(served.posted[0]).toMatchObject({ keyRequestId: id, userId: "u1", possession: { assertion: expect.anything() } });
  await expect(main(page).getByText("If you cancel, the key this browser made goes unused.")).toBeVisible();
  await expectNeutral(page);
  await expectAccessible(page);

  // A reload returns to waiting from the tab's session storage, and posts nothing again.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve this device");
  expect(served.posted).toHaveLength(1);

  served.approve();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Key added");
  expect(served.secrets).toHaveLength(1);
  await expectAccessible(page);
  await main(page).getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("Cancel while waiting says the key this browser made goes unused", async ({ context, page }) => {
  await registerPasskey(context, page);
  await serve(page);
  await page.goto(link);
  await main(page).getByRole("button", { name: "Add the key" }).click();
  await main(page).getByRole("button", { name: "Cancel" }).click();

  await expect(main(page).getByRole("alert")).toContainText("The key this browser made goes unused.");
  await expectAccessible(page);
  // The tab keeps nothing: a reload reads the link afresh.
  await page.reload();
  await expect(main(page).getByRole("button", { name: "Add the key" })).toBeVisible();
});

test("Not my account before any prompt ends with nothing made", async ({ page }) => {
  await serve(page);
  await page.goto(link);
  await main(page).getByRole("button", { name: "Not my account" }).click();

  await expect(main(page).getByRole("alert")).toContainText("Nothing was added, and no key was made.");
  await expectAccessible(page);
});

test.describe("failures that stop nothing", () => {
  test("a preview read that fails says so, and Try again reads it", async ({ page }) => {
    await serve(page, { unserved: { preview: 1, session: 0 } });
    await page.goto(link);

    await expect(main(page).getByText("We couldn't read whose account this link is for.")).toBeVisible();
    await expectAccessible(page);
    await main(page).getByRole("button", { name: "Try again" }).click();
    await expect(main(page).getByRole("button", { name: "Add the key" })).toBeVisible();
  });

  test("a session trade that fails says so while waiting, and the next read trades again", async ({ context, page }) => {
    await registerPasskey(context, page);
    const served = await serve(page, { unserved: { preview: 0, session: 1 } });
    await page.goto(link);
    await main(page).getByRole("button", { name: "Add the key" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve this device");

    served.approve();
    await expect(main(page).getByText("We couldn't log this device in yet. Trying again.")).toBeVisible();
    await expectAccessible(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Key added");
    expect(served.secrets).toHaveLength(2);
    expect(served.secrets[1]).toBe(served.secrets[0]);
  });

  test("a post whose answer is lost goes again with the same secret, and its 409 waits for approval", async ({ context, page }) => {
    await registerPasskey(context, page);
    let answered = 0;
    // The first post lands but its answer is lost; the server then holds the request, so the second meets a 409.
    const served = await serve(page, {
      post: (route) => (answered++ === 0 ? route.abort("failed") : refuse(route, 409, "already_exists")),
    });
    await page.goto(link);
    await main(page).getByRole("button", { name: "Add the key" }).click();
    await expect(main(page).getByText("We couldn't add this key. Try again.")).toBeVisible();

    await main(page).getByRole("button", { name: "Add the key" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve this device");
    const [first, second] = served.posted as { sessionVerifier: string }[];
    expect(second.sessionVerifier).toBe(first.sessionVerifier);
    await expectAccessible(page);

    // The session takes the secret whose SHA-256 went up in the first post.
    served.approve();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Key added");
  });
});

test.describe("stops", () => {
  test("a request that expires while waiting", async ({ context, page }) => {
    await registerPasskey(context, page);
    await serve(page, { expires: new Date(Date.now() - 1_000).toISOString() });
    await page.goto(link);
    await main(page).getByRole("button", { name: "Add the key" }).click();

    await expect(main(page).getByRole("alert")).toContainText("This request has expired");
    await expectNeutral(page);
    await expectAccessible(page);
  });

  test("a link already used", async ({ context, page }) => {
    await registerPasskey(context, page);
    await serve(page, { post: (route) => refuse(route, 409, "already_exists") });
    await page.goto(link);
    await main(page).getByRole("button", { name: "Add the key" }).click();

    await expect(main(page).getByRole("alert")).toContainText("This link was already used");
    await expectAccessible(page);
  });

  test("an account that is gone", async ({ page }) => {
    await page.route(`**${api}/user/u1/preview`, (route) => refuse(route, 404, "account_not_found"));
    await page.goto(link);

    await expect(main(page).getByRole("alert")).toContainText("This account no longer exists");
    await expectAccessible(page);
  });

  test("stopped after the first prompt, and Try again asks only for the signature", async ({ context, page }) => {
    await registerPasskey(context, page);
    const served = await serve(page);
    // The second prompt, the key's signature, is refused once, as a person dismissing it would.
    await page.addInitScript(() => {
      const real = navigator.credentials.get.bind(navigator.credentials);
      let refused = false;
      navigator.credentials.get = (options) => {
        if (refused) return real(options);
        refused = true;
        return Promise.reject(new DOMException("dismissed", "NotAllowedError"));
      };
    });
    await page.goto(link);
    await main(page).getByRole("button", { name: "Add the key" }).click();

    await expect(main(page).getByRole("alert")).toContainText("Your key is made but not on your account yet");
    await expectAccessible(page);
    expect(served.posted).toHaveLength(0);

    await main(page).getByRole("button", { name: "Try again" }).click();
    await expect(main(page).getByText("Your browser will ask you to confirm once more")).toBeVisible();
    await main(page).getByRole("button", { name: "Add the key" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve this device");
    expect(served.posted).toHaveLength(1);
  });

  test("a browser that cannot make passkeys", async ({ page }) => {
    await serve(page);
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "credentials", { get: () => undefined }));
    await page.goto(link);
    await main(page).getByRole("button", { name: "Add the key" }).click();

    await expect(main(page).getByRole("alert")).toContainText("This browser can't make passkeys");
    await expectAccessible(page);
  });

  test("a link cut short", async ({ page }) => {
    await page.goto(`/add-key#${id.slice(4)}`);
    await expect(main(page).getByRole("alert")).toContainText("This link is incomplete");
    await expectAccessible(page);
  });
});
