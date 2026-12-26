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
 * Waits for the first response the predicate accepts and reads its JSON body while the response is live,
 * since a navigation discards a body that has not been read. Resolves to the response and its parsed body.
 * A body that fails to read ends the wait with the cause when the status is 200; any other status leaves the body undefined, for the caller's status assert to report first.
 */
async function waitForJSON(page, predicate) {
  const bodies = new WeakMap();
  const response = await page.waitForResponse(async (candidate) => {
    if (!predicate(candidate)) return false;
    try {
      bodies.set(candidate, await candidate.json());
    } catch (error) {
      if (candidate.status() === 200) {
        throw new Error(`The body of ${candidate.request().method()} ${candidate.url()} did not read as JSON`, { cause: error });
      }
    }
    return true;
  });
  return [response, bodies.get(response)];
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
    await page.waitForURL("**/account#keys");
  } catch (error) {
    const notices = await page.locator('[role="alert"], [role="status"]').allTextContents();
    throw new Error("Sign-up failed. " + notices.join(" "), { cause: error });
  }
  // The authenticated layout holds a one-key account on the account page, whatever page it asks for.
  const selfURL = new URL(`${apiPrefix}/self`, origin);
  const [[, self]] = await Promise.all([
    waitForJSON(page, response => response.url() === selfURL.href && response.status() === 200),
    page.goto(new URL("/dashboard", origin).href),
  ]);
  await page.waitForURL("**/account?redirect=%2Fdashboard#keys");
  const { authenticatorId: second } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: securityKey });
  // A security key that lacks the credential this device's prompt asks for refuses the whole prompt, so it holds a copy.
  const [signUpKey] = (await cdp.send("WebAuthn.getCredentials", { authenticatorId: internal })).credentials;
  await cdp.send("WebAuthn.addCredential", { authenticatorId: second, credential: signUpKey });
  await page.getByRole("button", { name: "Add a key on another device", exact: true }).click();
  await page.waitForURL("**/dashboard");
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
 * The login starts from a signed-out visit to the approval page, and returns to it with the code from its hash filled in.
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
  await page.goto(new URL("/device/approve#BCDFGHJK", origin).href, { waitUntil: "commit" });
  await page.waitForURL("**/log-in?redirect=%2Fdevice%2Fapprove%23BCDFGHJK");
  const selfURL = new URL(`${apiPrefix}/self`, origin);
  const [[, self]] = await Promise.all([
    waitForJSON(page, response => response.url() === selfURL.href && response.status() === 200),
    page.getByRole("button", { name: "Sign in with a passkey", exact: true }).click(),
  ]);
  await page.waitForURL("**/device/approve#BCDFGHJK");
  assert.equal(self.content.email, email);
  assert.equal(await page.getByLabel("Code").inputValue(), "BCDF-GHJK");
  console.log("Logged in with the second key and returned to the approval page with its code.");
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
  async function waitForRequest(method, path) {
    const url = new URL(path, origin).href;
    try {
      return await page.waitForRequest(req => req.method() === method && req.url() === url);
    } catch (error) {
      throw new Error(`Reload did not send ${method} ${path}`, { cause: error });
    }
  }
  const [refresh, self] = await Promise.all([
    waitForRequest("POST", `${apiPrefix}/refresh`),
    waitForRequest("GET", `${apiPrefix}/self`),
    page.reload(),
  ]);
  const cookieSent = /(?:^|;\s*)mc_refresh=[^;\s]+/.test(await refresh.headerValue("cookie") ?? "");
  assert.ok(cookieSent, "reload must send mc_refresh on the refresh request");
  const body = parseRefreshPayload(refresh.postData() || "{}");
  assert.ok(!body?.refreshToken && !body?.refresh_token, "refresh must use the cookie as its credential");
  const refreshed = await refresh.response();
  assert.equal(refreshed?.status(), 200, "the real API must accept the refresh");
  const session = parseRefreshPayload(await refreshed.text());
  assert.ok(session.token && await self.headerValue("authorization") === `Bearer ${session.token}`,
    "the post-reload identity request must use the refreshed access token");
  const identified = await self.response();
  assert.equal(identified?.status(), 200, "the real API must identify the restored session");
  const userAfterReload = (await identified.json()).id;
  assert.equal(userAfterReload, userBeforeReload);
  await page.getByRole("button", { name: "Browser Tester", exact: true }).waitFor();
  assert.equal(page.url(), new URL("/dashboard", origin).href);
  console.log("Reload sent mc_refresh and restored the signed-in user.");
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

  const posted = (url) => (response) => response.url() === url && response.request().method() === "POST";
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
    await page.route(url, async (route) => {
      if (route.request().method() === "POST") await scope.getByText(notice, { exact: true }).waitFor();
      await route.continue();
    });
    const before = await credential();
    const [[created, record]] = await Promise.all([
      waitForJSON(page, posted(url)),
      scope.getByRole("button", { name: button, exact: true }).click(),
    ]);
    await page.unroute(url);
    const stored = await readBack({ created, record, path, content });
    await scope.waitFor({ state: "hidden" });
    const after = await credential();
    assert.equal(after.credentialId, before.credentialId);
    assert.equal(after.signCount - before.signCount, 1, "one submit must produce exactly one passkey assertion");
    assert.equal(signedCount(stored), after.signCount, "stored signature must match the submitted assertion counter");
    console.log(`POST ${path} signed once (${before.signCount} → ${after.signCount}) and verified by GET`);
    return stored;
  }

  // One submit signs the topic, then proposes its question. Each POST is held
  // until the dialog's notice says its prompt signed.
  const topicPath = `${apiPrefix}/topic`;
  const before = await credential();
  const topicURL = new URL(topicPath, origin).href;
  const isQuestion = (url) => url.href.startsWith(`${topicURL}/`) && url.href.endsWith("/prop");
  for (const [matches, notice] of [[(url) => url.href === topicURL, "Signed. Saving the topic…"], [isQuestion, "Signed. Saving its question…"]]) {
    await page.route(matches, async (route) => {
      if (route.request().method() === "POST") await dialog.getByText(notice, { exact: true }).waitFor();
      await route.continue();
    });
  }
  const [[createdTopic, topicRecord], [createdQuestion, questionRecord]] = await Promise.all([
    waitForJSON(page, posted(topicURL)),
    waitForJSON(page, (response) =>
      response.request().method() === "POST" && response.url().startsWith(`${topicURL}/`) && response.url().endsWith("/prop")),
    // A member's first press that signs a record opens its explanation before the device asks.
    (async () => {
      await dialog.getByRole("button", { name: "Create topic", exact: true }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Continue", exact: true }).click();
    })(),
  ]);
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
  await page.unrouteAll();
  console.log(`POST ${topicPath} and its question signed twice (${before.signCount} → ${after.signCount}) and verified by GET`);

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
  console.log("The statement and the vote show the mark the browser verified.");
  await logInWithSecondKey(page, origin, cdp, internal, account);
}
