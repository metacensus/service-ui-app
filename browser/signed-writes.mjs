import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { apiPrefix } from "@metacensus/library-api";

/** A security key, which answers the cross-platform prompt that this device's internal authenticator does not. */
const securityKey = {
  protocol: "ctap2",
  transport: "usb",
  hasResidentKey: true,
  hasUserVerification: true,
  isUserVerified: true,
  automaticPresenceSimulation: true,
};

/**
 * Routes the requests of one method to a URL through the test, which fetches each response, reads its JSON body
 * and fulfils the page with it, so the page never holds a response a navigation can discard.
 * Register it before the action that sends the request, and `await` the registration.
 * `done` resolves to the first request's response and its parsed body: the response answers `status()`, `url()` and `request()`.
 * A body that fails to read ends the wait with the cause when the status is 200; at any other status a body that does not parse is left undefined, for the caller's status assert to report first.
 * `hold` runs before a request is sent on; `accepts` filters the responses that resolve `done`, and the rest pass through.
 * `redact` leaves the parse error's cause out, for a body that carries credentials.
 * `done` rejects once `within` milliseconds pass with no wanted response, so a stalled page or passkey prompt fails by name.
 * `stop()` removes the route.
 */
async function routeJSON(page, urlMatch, { method = "GET", hold, accepts = () => true, redact = false, within = 60_000 } = {}) {
  let settle;
  const done = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  done.catch(() => {});
  let settled = false;
  const what = typeof urlMatch === "string" ? `${method} ${urlMatch}` : `the ${method} it routes`;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    settle.reject(new Error(`No response to ${what} within ${within / 1000} s`));
  }, within);
  done.finally(() => clearTimeout(timer)).catch(() => {});
  const handler = async (route) => {
    const request = route.request();
    if (request.method() !== method) return route.fallback();
    try {
      if (hold) await hold(request);
      const fetched = await route.fetch();
      const response = { status: () => fetched.status(), url: () => fetched.url(), request: () => request };
      const wanted = !settled && accepts(response);
      let body;
      let failure;
      if (wanted) {
        try {
          body = JSON.parse(await fetched.text());
        } catch (error) {
          if (fetched.status() === 200) {
            failure = new Error(`The body of ${method} ${fetched.url()} did not read as JSON`, redact ? undefined : { cause: error });
            failure.name = "UnreadableBody";
          }
        }
      }
      // The body is in hand, so the wait ends before the page's navigation can cancel the route.
      if (wanted) {
        settled = true;
        if (failure) settle.reject(failure);
        else settle.resolve([response, body]);
      }
      try {
        await route.fulfill({ response: fetched });
      } catch (error) {
        if (!String(error?.message).includes("Route is already handled")) throw error;
      }
    } catch (error) {
      if (settled) {
        console.error("routeJSON: after its wait settled,", error);
        return;
      }
      settled = true;
      settle.reject(error);
      throw error;
    }
  };
  await page.route(urlMatch, handler);
  return {
    done,
    stop: () => {
      clearTimeout(timer);
      return page.unroute(urlMatch, handler);
    },
  };
}

/** Writes one line of progress and waits for it to leave, so a run that stalls after it still shows how far it got. */
const progress = (line) => new Promise((resolve) => process.stdout.write(`${line}\n`, resolve));

/**
 * Goes to the dashboard and checks it is still there once the page has read the account's live keys, so a redirect
 * after load fails here rather than at the next step.
 */
async function toDashboard(page, origin) {
  const dashboard = new URL("/dashboard", origin).href;
  const credentials = new URL(`${apiPrefix}/self/credential`, origin).href;
  // Committed, the page being left has no request in flight, and the dashboard's scripts have yet to send theirs.
  await page.goto(dashboard, { waitUntil: "commit" });
  await page.waitForResponse((response) => response.url() === credentials && response.status() === 200);
  assert.equal(page.url(), dashboard, "the dashboard must keep the signed-in member once it reads their keys");
}

/** Routes the first 200 answer to GET /self, which carries the signed-in user. */
function routeSelf(page, origin) {
  const selfURL = new URL(`${apiPrefix}/self`, origin).href;
  return routeJSON(page, selfURL, { accepts: (response) => response.status() === 200 });
}

/** Signs up and enrols a security key as the second key, ending on the dashboard. */
async function createAccount(page, origin, cdp, internal) {
  const email = `topic-${randomUUID()}@example.test`;
  await page.goto(new URL("/sign-up", origin).href);
  await page.getByLabel("Name").fill("Browser Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Country").selectOption("US");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  try {
    await page.waitForURL("**/account?addKey=true#keys");
  } catch (error) {
    const notices = await page.locator('[role="alert"], [role="status"]').allTextContents();
    throw new Error("Sign-up failed. " + notices.join(" "), { cause: error });
  }
  // Sign-up opens the add-a-key dialog titled for a backup key; skipping it leaves every page open to a one-key account.
  const backup = "Add a backup key. If you lose this one, you can't log in.";
  await page.getByRole("dialog", { name: backup }).getByRole("button", { name: "Skip for now", exact: true }).click();
  const selfRoute = await routeSelf(page, origin);
  let self;
  try {
    [[, self]] = await Promise.all([
      selfRoute.done,
      toDashboard(page, origin),
    ]);
  } finally {
    await selfRoute.stop();
  }
  await page.goto(new URL("/account#keys", origin).href);
  const { authenticatorId: second } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: securityKey });
  // A security key that lacks the credential this device's prompt asks for refuses the whole prompt, so it gains a
  // copy, under a handle of its own, once it creates: a key already holding it is refused as the account's.
  const [signUpKey] = (await cdp.send("WebAuthn.getCredentials", { authenticatorId: internal })).credentials;
  let keyCopied;
  const copyReady = new Promise((resolve) => (keyCopied = resolve));
  cdp.on("WebAuthn.credentialAdded", ({ authenticatorId, credential }) => {
    if (authenticatorId === second && credential.credentialId !== signUpKey.credentialId)
      keyCopied(
        cdp
          .send("WebAuthn.addCredential", {
            authenticatorId: second,
            credential: { ...signUpKey, userHandle: Buffer.from("copy").toString("base64") },
          })
          .catch((error) => {
            throw new Error("Copying the sign-up passkey to the security key failed.", { cause: error });
          }),
      );
  });
  const dialog = page.getByRole("dialog", { name: backup });
  await page.getByRole("button", { name: "Add a key", exact: true }).click();
  await dialog.getByRole("button", { name: /Use this browser/ }).click();
  await dialog.getByRole("button", { name: "Make the key", exact: true }).click();
  // The next prompt asks for the copy, so it lands first.
  await copyReady;
  await dialog.getByRole("button", { name: "Add it to your account", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByText("2 keys", { exact: true }).waitFor();
  await toDashboard(page, origin);
  const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId: second });
  const enrolled = credentials.filter(({ credentialId }) => credentialId !== signUpKey.credentialId);
  assert.equal(enrolled.length, 1, "the Keys section must create one credential on the security key");
  assert.equal(self.content.email, email);
  assert.ok(self.id, "the signed-up user must have an ID");
  // The signed writes sign with this device's key, and count its assertions.
  await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: second });
  return { email, userId: self.id, credential: enrolled[0] };
}

/**
 * Logs out, removes the internal authenticator, which holds the sign-up key, and logs in with a security key holding the enrolled credential alone.
 * The login starts from a signed-out visit to the account page, and returns to it.
 */
async function logInWithSecondKey(page, origin, cdp, internal, { email, credential }) {
  await page.getByRole("button", { name: "Browser Tester" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.waitForURL("**/log-in");
  await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: internal });
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: securityKey });
  await cdp.send("WebAuthn.addCredential", { authenticatorId, credential });
  // A fresh load, so the login starts from a page that holds no session state from the first sign-up.
  await page.goto("about:blank");
  // Waits on the redirect's URL rather than the page's load, so a navigation that loses the return path fails here by name.
  await page.goto(new URL("/account", origin).href, { waitUntil: "commit" });
  await page.waitForURL("**/log-in?redirect=%2Faccount");
  const selfRoute = await routeSelf(page, origin);
  let self;
  try {
    [[, self]] = await Promise.all([
      selfRoute.done,
      page.getByRole("button", { name: "Sign in with a passkey", exact: true }).click(),
    ]);
  } finally {
    await selfRoute.stop();
  }
  await page.waitForURL("**/account");
  assert.equal(self.content.email, email);
  await progress("Logged in with the second key and returned to the account page.");
}

function parseRefreshPayload(text) {
  try {
    return JSON.parse(text);
  } catch {
    // Parser diagnostics can include fragments of a credential-bearing payload.
    throw new Error("Invalid JSON in the refresh exchange");
  }
}

async function checkReload(page, origin, userBeforeReload) {
  const refreshURL = new URL(`${apiPrefix}/refresh`, origin).href;
  const refreshRoute = await routeJSON(page, refreshURL, { method: "POST", redact: true });
  const selfRoute = await routeJSON(page, new URL(`${apiPrefix}/self`, origin).href);
  /** A response that never comes names its request; a 200 whose body did not parse keeps its own error. */
  async function sent(route, method, path) {
    try {
      return await route.done;
    } catch (error) {
      if (error?.name === "UnreadableBody") throw error;
      throw new Error(`Reload did not get a response to ${method} ${path}`, { cause: error });
    }
  }
  let refreshed, session, identified, user;
  try {
    [[refreshed, session], [identified, user]] = await Promise.all([
      sent(refreshRoute, "POST", `${apiPrefix}/refresh`),
      sent(selfRoute, "GET", `${apiPrefix}/self`),
      page.reload(),
    ]);
  } finally {
    await Promise.all([refreshRoute.stop(), selfRoute.stop()]);
  }
  const refresh = refreshed.request();
  const self = identified.request();
  const cookieSent = /(?:^|;\s*)mc_refresh=[^;\s]+/.test(await refresh.headerValue("cookie") ?? "");
  assert.ok(cookieSent, "reload must send mc_refresh on the refresh request");
  const body = parseRefreshPayload(refresh.postData() || "{}");
  assert.ok(!body?.refreshToken && !body?.refresh_token, "refresh must use the cookie as its credential");
  assert.equal(refreshed.status(), 200, "the real API must accept the refresh");
  assert.ok(session?.token && await self.headerValue("authorization") === `Bearer ${session.token}`,
    "the post-reload identity request must use the refreshed access token");
  assert.equal(identified.status(), 200, "the real API must identify the restored session");
  assert.equal(user?.id, userBeforeReload);
  await page.getByRole("button", { name: "Browser Tester", exact: true }).waitFor();
  assert.equal(page.url(), new URL("/dashboard", origin).href);
  await progress("Reload sent mc_refresh and restored the signed-in user.");
}

export async function checkWrites(browser, origin, api) {
  const page = await browser.newPage();
  page.setDefaultTimeout(30_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId: internal } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });
  const account = await createAccount(page, origin, cdp, internal);
  const { userId } = account;
  await checkReload(page, origin, userId);
  await page.getByRole("link", { name: "Topics", exact: true }).first().click();
  await page.getByRole("button", { name: "Create topic", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  const name = `Browser topic ${randomUUID()}`;
  const description = "Topic signed in Chromium and read back from Postgres.";
  const question = "Does the evidence support this topic?";
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByLabel("Description", { exact: true }).fill(description);
  await dialog.getByLabel("Scientific question").fill(question);

  async function credential() {
    const { credentials } = await cdp.send("WebAuthn.getCredentials", { authenticatorId: internal });
    assert.equal(credentials.length, 1, "sign-up must register one credential");
    return credentials[0];
  }

  // WebAuthn puts the four-byte signature counter after the RP ID hash and flags.
  const signedCount = (record) =>
    Buffer.from(record.userSignature.assertion.authenticatorData, "base64url").readUInt32BE(33);

  /** Checks one signed POST's response against the API's read of the record it wrote. */
  async function readBack({ created, record, path, content }) {
    const voteList = path.endsWith("/vote");
    assert.equal(created.status(), 200, `POST ${path} failed`);
    if (!voteList) assert.ok(record.id, "creation must return the minted ID");
    const authorization = await created.request().headerValue("authorization");
    assert.ok(authorization, "creation must use the logged-in session");

    const readPath = voteList ? path : path + "/" + encodeURIComponent(record.id);
    const readURL = new URL(readPath, api);
    const read = await page.request.get(readURL.href, { headers: { authorization }, maxRedirects: 0 });
    assert.equal(read.status(), 200, `GET ${readURL.pathname} failed`);
    const body = await read.json();
    if (voteList) assert.equal(body.items.length, 1, "the fresh proposal must have exactly one vote");
    const stored = voteList ? body.items[0] : body;
    assert.deepEqual(stored, record, "the API read must return the record just written");
    assert.deepEqual(stored.userSignature.assertion, created.request().postDataJSON().userSignature.assertion);
    assert.partialDeepStrictEqual(stored.content, content);
    return stored;
  }

  /** The POST is held until the dialog's notice says the prompt signed and the record is saving. */
  async function submitSignedRecord({ path, notice, button, content, scope = dialog }) {
    const url = new URL(path, origin).href;
    // The POST is held until the notice shows, and its body is read before the page gets the response.
    const route = await routeJSON(page, url, { method: "POST", hold: () => scope.getByText(notice, { exact: true }).waitFor() });
    const before = await credential();
    let created, record;
    try {
      [[created, record]] = await Promise.all([
        route.done,
        scope.getByRole("button", { name: button, exact: true }).click(),
      ]);
    } finally {
      await route.stop();
    }
    const stored = await readBack({ created, record, path, content });
    await scope.waitFor({ state: "hidden" });
    const after = await credential();
    assert.equal(after.credentialId, before.credentialId);
    assert.equal(after.signCount - before.signCount, 1, "one submit must produce exactly one passkey assertion");
    assert.equal(signedCount(stored), after.signCount, "stored signature must match the submitted assertion counter");
    await progress(`POST ${path} signed once (${before.signCount} → ${after.signCount}) and verified by GET`);
    return stored;
  }

  // One submit signs the topic, then proposes its question. Each POST is held
  // until the dialog's notice says its prompt signed.
  const topicPath = `${apiPrefix}/topic`;
  const before = await credential();
  const topicURL = new URL(topicPath, origin).href;
  const isQuestion = (url) => url.href.startsWith(`${topicURL}/`) && url.href.endsWith("/prop");
  const hold = (notice) => () => dialog.getByText(notice, { exact: true }).waitFor();
  const topicRoute = await routeJSON(page, topicURL, { method: "POST", hold: hold("Signed. Saving the topic…") });
  const questionRoute = await routeJSON(page, isQuestion, { method: "POST", hold: hold("Signed. Saving its question…") });
  let createdTopic, topicRecord, createdQuestion, questionRecord;
  try {
    [[createdTopic, topicRecord], [createdQuestion, questionRecord]] = await Promise.all([
      topicRoute.done,
      questionRoute.done,
      // A member's first press that signs a record opens its explanation before the device asks.
      (async () => {
        await dialog.getByRole("button", { name: "Create topic", exact: true }).click();
        await page.getByRole("alertdialog").getByRole("button", { name: "Continue", exact: true }).click();
      })(),
    ]);
  } finally {
    await Promise.all([topicRoute.stop(), questionRoute.stop()]);
  }
  const topic = await readBack({ created: createdTopic, record: topicRecord, path: topicPath, content: { name, description } });
  const questionPath = `${topicPath}/${encodeURIComponent(topic.id)}/prop`;
  assert.equal(new URL(createdQuestion.url()).pathname, questionPath, "the question must be proposed on the new topic");
  const topicQuestion = await readBack({
    created: createdQuestion, record: questionRecord, path: questionPath, content: { topicId: topic.id, type: "TopicQuestion", description: question },
  });
  await dialog.waitFor({ state: "hidden" });
  const after = await credential();
  assert.equal(after.credentialId, before.credentialId);
  assert.equal(after.signCount - before.signCount, 2, "creating a topic must produce exactly two passkey assertions");
  assert.equal(signedCount(topic), before.signCount + 1, "the topic's signature must be the first assertion");
  assert.equal(signedCount(topicQuestion), after.signCount, "the question's signature must be the second assertion");
  await progress(`POST ${topicPath} and its question signed twice (${before.signCount} → ${after.signCount}) and verified by GET`);

  const topicID = encodeURIComponent(topic.id);
  await page.goto(new URL(`/topics/${topicID}/topic-consensus-statements`, origin).href);
  await page.getByRole("button", { name: "Propose a statement", exact: true }).click();
  const statement = "Review the evidence for this topic.";
  await dialog.getByLabel("Statement", { exact: true }).fill(statement);
  const proposal = await submitSignedRecord({
    path: `${topicPath}/${topicID}/prop`, notice: "Signed. Saving the statement…",
    button: "Propose", content: { topicId: topic.id, type: "Statement", description: statement },
  });

  // The topic is new, so its one statement holds the page's one Vote button.
  await page.getByRole("button", { name: "Vote", exact: true }).click();
  const form = page.getByRole("form", { name: "Vote on the statement" });
  await form.getByRole("radio", { name: /^For\b/ }).check();
  const explanation = "I support this statement.";
  await form.getByLabel("Explanation", { exact: true }).fill(explanation);
  // A Windows double-click can select the trailing space. Drag just inside the word's edges.
  const cited = "evidence";
  const start = statement.indexOf(cited);
  const end = start + cited.length;
  await page.evaluate(() => document.fonts.ready);
  // The form opens inside the statement's card, which can sit below the fold: a drag only selects what is on screen.
  const quoted = form.getByText(statement, { exact: true });
  await quoted.scrollIntoViewIfNeeded();
  const { left, right, y } = await quoted.evaluate((node, { start, end }) => {
    const range = document.createRange();
    range.setStart(node.firstChild, start);
    range.setEnd(node.firstChild, end);
    const { left, right, top, height } = range.getBoundingClientRect();
    return { left, right, y: top + height / 2 };
  }, { start, end });
  await page.mouse.move(left + 1, y);
  await page.mouse.down();
  await page.mouse.move(right - 1, y, { steps: 5 });
  await page.mouse.up();
  await form.getByText(`Citing “${cited}”`, { exact: true }).waitFor();
  await submitSignedRecord({
    path: `${topicPath}/${topicID}/prop/${encodeURIComponent(proposal.id)}/vote`,
    notice: "Signed. Saving the vote…",
    button: "Cast vote",
    scope: form,
    content: {
      topicId: topic.id, propId: proposal.id, userId, position: "For", explanation,
      citations: [{ start, end }],
    },
  });

  // The member signed both with their sign-up key, so each mark proves the browser recovered that key from the
  // member's own record and verified the record as the API serves it.
  const mark = { name: "Protected: signed by its author", exact: true };
  const card = page.getByRole("listitem").filter({ hasText: statement });
  await card.getByRole("img", mark).waitFor();
  await card.getByRole("button", { name: "Change your vote", exact: true }).click();
  await card.getByRole("img", mark).nth(1).waitFor();
  await progress("The statement and the vote show the mark the browser verified.");
  await logInWithSecondKey(page, origin, cdp, internal, account);
}
