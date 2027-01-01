import AxeBuilder from "@axe-core/playwright";
import {
  apiPrefix as api,
  type CredentialList,
  type LogoutResponse,
  type Session,
  type TopicList,
  type TopicSigned,
  type UserList,
  type UserSigned,
} from "@metacensus/library-api";
import { decodePublicKey, keyId } from "@metacensus/library-api/signing";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

export const json = (body: unknown) => ({
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** An account as every screen names it: its tag, then its name isolated. */
export const tagged = (id: string, name: string) => `${id} · \u2068${name}\u2069`;

/** The time every record of a spec's doubles was recorded. */
export const recorded = "2026-01-01T00:00:00Z";

/** The add-a-key dialog's title for an account holding one key. */
export const backupTitle = "Add a backup key. If you lose this one, you can't log in.";

/** Closes the add-a-key dialog sign-up lands on: Skip for now for an account holding one key, Cancel for one holding more. */
export const closeAddKey = (page: Page) =>
  page.getByRole("dialog").getByRole("button", { name: /^(Skip for now|Cancel)$/ }).click();

const session: Session = { token: "t", expiresIn: 900, refreshToken: "" };
const self: UserSigned = {
  id: "u1",
  recorded: "2026-01-01T00:00:00Z",
  content: { name: "Test User", email: "test@example.com", country: "US" },
};
const topics: TopicList = { items: [] };
const users: UserList = { items: [] };
const loggedOut: LogoutResponse = {};

/** The API's doubles for `page`, every test's by default; a spec calls it for a page of a context of its own. */
export async function stubApi(page: Page, origin: string, signedIn: boolean, enrolled: boolean) {
  // Routes registered later run first, so this is the fallback for what the
  // doubles below leave alone.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === origin && !(url.pathname === api || url.pathname.startsWith(`${api}/`))
      ? route.continue()
      : route.abort();
  });
  const respond = (path: string, status: number, body: unknown) =>
    page.route(`${origin}${api}${path}`, (route) =>
      route.fulfill({ status, ...json(body) })
    );
  await respond("/refresh", signedIn ? 200 : 401, signedIn ? session : {});
  // As the API does, /self carries the signature the account signed up with.
  let signedUp: Pick<UserSigned, "userSignature"> = {};
  await page.route(`${origin}${api}/self`, (route) =>
    route.fulfill({ status: 200, ...json({ ...self, ...signedUp }) })
  );
  // `?memberId=` narrows the dashboard's read to the member's topics.
  await page.route(new RegExp(`${origin}${api}/topic(\\?.*)?$`), (route) =>
    route.fulfill({ status: 200, ...json(topics) })
  );
  await page.route(`${origin}${api}/topic/*`, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!);
    const topic: TopicSigned = {
      id,
      recorded: "2026-01-01T00:00:00Z",
      authorId: "u1",
      content: { name: "Sleep", description: "How sleep shapes memory." },
    };
    return route.fulfill({ status: 200, ...json(topic) });
  });
  // The upload forms read the server's file cap from its healthcheck.
  await respond("/healthcheck", 200, { status: "ok", ledger: false, maxFileBytes: 32 * 1024 * 1024 });
  // No topic has a run unless a spec serves one, nor a judgment or a member.
  await respond("/topic/*/run", 200, { items: [] });
  await respond("/topic/*/run/*/judgment", 200, { items: [] });
  // A run's page reads its vocabularies for the words of its values; a run has none unless a spec serves them.
  await respond("/topic/*/run/*/vocabulary", 200, { items: [] });
  await respond("/topic/*/member", 200, { items: [] });
  // Every topic page reads the topic's papers to name them; a topic has none unless a spec serves them.
  await respond("/topic/*/paper", 200, { items: [] });
  // Every topic page reads the topic's props to know whether the caller has asked to join; a topic has none unless a spec serves them.
  await page.route(new RegExp(`${origin}${api}/topic/[^/]+/prop(\\?.*)?$`), (route) => route.fulfill({ status: 200, ...json({ items: [] }) }));
  // The topic dashboard counts a topic's evidence questions and votes; a topic has none unless a spec serves them.
  await respond("/topic/*/question", 200, { items: [] });
  await page.route(new RegExp(`${origin}${api}/topic/[^/]+/vote(\\?.*)?$`), (route) => route.fulfill({ status: 200, ...json({ items: [] }) }));
  // No run has an approved version, nor a conversation, unless a spec serves one.
  await page.route(new RegExp(`${origin}${api}/topic/[^/]+/run/[^/]+/approved-run(\\?.*)?$`), (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, ...json({ topicId: "t", runId: "r", revision: 0, userId: "", removed: [] }) })
      : route.abort()
  );
  await page.route(new RegExp(`${origin}${api}/topic/[^/]+/run/[^/]+/message(\\?.*)?$`), (route) =>
    route.request().method() === "GET" ? route.fulfill({ status: 200, ...json({ items: [] }) }) : route.abort()
  );
  const key = { id: "key:1", recorded: "2026-02-03T00:00:00Z", content: { publicKey: "k", credentialId: "c", userId: self.id } };
  let keys = enrolled ? [key] : [];
  // As the API does, /self/credential lists the sign-up credential and each enrolled one, under the handle sign-up sent:
  // a sign-up takes the first place, and the enrolled keys a spec serves keep theirs.
  const credentials: CredentialList = {
    items: [{ credentialId: "c2lnbi11cA", keyId: "s" }, ...keys.map(() => ({ credentialId: "YWRkZWQ", keyId: "c" }))],
    userHandle: "dXNlcg",
  };
  await page.route(`${origin}${api}/self/credential`, (route) => route.fulfill({ status: 200, ...json(credentials) }));
  await page.route(`${origin}${api}/self/key`, async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 200, ...json({ items: keys }) });
    // The key the post carries, listed under its own id as the API lists it.
    const { content } = route.request().postDataJSON();
    const added = { ...key, content: { ...key.content, publicKey: content.publicKey, credentialId: content.credentialId } };
    keys = [added];
    credentials.items.push({ credentialId: content.credentialId, keyId: await keyId(await decodePublicKey(content.publicKey)) });
    return route.fulfill({ status: 200, ...json(added) });
  });
  // No key is revoked unless a spec serves a revocation.
  await respond("/self/key-revocation", 200, { items: [] });
  await respond("/user", 200, users);
  await respond("/logout", 200, loggedOut);
  // The log-in page holds a challenge from its first render.
  await respond("/login-challenge", 200, { challenge: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" });
  await page.route(`${origin}${api}/signup`, (route) => {
    const { userSignature, credentialId, userHandle } = route.request().postDataJSON();
    signedUp = { userSignature };
    Object.assign(credentials, { items: [{ credentialId, keyId: userSignature.keyId }, ...credentials.items.slice(1)], userHandle });
    return route.fulfill({ status: 200, ...json(session) });
  });
}

export const test = base.extend<{ app: void; signedIn: boolean; enrolled: boolean; tolerated: (string | RegExp)[] }>({
  signedIn: [false, { option: true }],
  // Whether the account holds a second key; a spec turns it off to meet the account page with one key.
  enrolled: [true, { option: true }],
  // A string is a path whose failed requests a spec provokes on purpose, such as the 409 the browser logs.
  // A pattern admits the console errors whose text it matches.
  tolerated: [[], { option: true }],
  app: [
    async ({ page, baseURL, signedIn, enrolled, tolerated }, use) => {
      const errors: string[] = [];
      page.on("console", (message) => {
        // A signed-out refresh answers 401 by design.
        const from = message.location().url;
        const refresh = from.endsWith(`${api}/refresh`);
        if (
          message.type() === "error" &&
          !(refresh && !signedIn) &&
          !tolerated.some((entry) => (typeof entry === "string" ? from.endsWith(entry) : message.text().search(entry) !== -1))
        )
          errors.push(message.text());
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await stubApi(page, new URL(baseURL!).origin, signedIn, enrolled);
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Marks the window, so `survived` can tell a client-side navigation from a document load. */
export const mark = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { marker: boolean }).marker = true;
  });

/** Whether the window still carries `mark`'s marker: no document load since. */
export const survived = (page: Page) =>
  page.evaluate(() => (window as unknown as { marker?: boolean }).marker === true);

/** Waits out the fades and slides of overlays, since axe reads a colour mid-fade; an animation that repeats forever, a spinner's, and one driven by a scroll position, which has no end of its own, is not waited on. */
export const settled = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every((a) => a.timeline !== document.timeline || a.effect?.getComputedTiming().iterations === Infinity || a.playState !== "running"),
  );

/** Waits `count` animation frames of the page. */
export const frames = (page: Page, count: number) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        const next = (left: number) => (left === 0 ? done() : requestAnimationFrame(() => next(left - 1)));
        next(count);
      }),
    count,
  );

class BothSchemes extends AxeBuilder {
  constructor(private readonly scanned: Page) {
    super({ page: scanned });
    // Only violations are read, and axe otherwise builds a selector and a report for every passing node, a quarter of a scan on a slow runner.
    // `options` replaces what `withTags` sets, so it comes first.
    this.options({ resultTypes: ["violations"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
  }

  override async analyze() {
    const was = await this.scanned.evaluate(() => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
    try {
      const light = await this.under("light");
      const dark = await this.under("dark");
      return { ...light, violations: [...light.violations, ...dark.violations] };
    } finally {
      await this.scanned.emulateMedia({ colorScheme: was });
      await settled(this.scanned);
    }
  }

  /** A scheme switch can start colour transitions, so the scan waits them out. */
  private async under(scheme: "light" | "dark") {
    await this.scanned.emulateMedia({ colorScheme: scheme });
    await settled(this.scanned);
    const results = await super.analyze();
    return { ...results, violations: results.violations.map((v) => ({ ...v, scheme })) };
  }
}

/**
 * An axe run against WCAG 2.0 to 2.2 A and AA, under `prefers-color-scheme: light` and then `dark` in the same load, each violation tagged with its scheme.
 * Axe checks both schemes, so a walk that does not depend on colour runs in light only.
 */
export const axe = (page: Page) => new BothSchemes(page);

/**
 * A write is signed, so signing up registers a passkey on this authenticator.
 * The member has seen the explanation of a first signing press unless `firstPress` is set, so a write's spec need not step through it.
 */
export async function registerPasskey(context: BrowserContext, page: Page, { firstPress = false } = {}) {
  if (!firstPress) await context.addInitScript(() => localStorage.setItem("mc.signing.explained", "1"));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

/** The API as a member of topic t1 sees it, with no statements and no votes. */
export async function asMember(page: Page) {
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded, content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
}

/** Signs up through the form, ending on the dashboard with the session refreshing across document loads. */
export async function signUp(page: Page) {
  await page.goto("/sign-up");
  await page.getByLabel("Name", { exact: true }).fill("Ada Lovelace");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Country").selectOption("GB");
  await page.getByRole("button", { name: "Register" }).click();
  // Sign-up lands on the account page with the add-a-key dialog open; this account goes on without adding a key.
  await expect(page).toHaveURL(/\/account\?addKey=true#keys$/);
  await closeAddKey(page);
  await expect(page).toHaveURL(/\/account#keys$/);
  await expect(page.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();
  const dashboard = page.getByRole("banner").getByRole("link", { name: "Dashboard" });
  // A narrow window folds the links behind the header's Menu.
  if (!(await dashboard.isVisible())) await page.getByRole("banner").getByText("Menu", { exact: true }).click();
  await dashboard.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.route(`**${api}/refresh`, (route) =>
    route.fulfill(json({ token: "t", expiresIn: 900, refreshToken: "" }))
  );
}

/**
 * Holds the device's answer to a signing prompt until the spec gives it: `answer` signs, `dismiss` is the member's cancel.
 * It holds the page's later document loads too, and the page it stands on now, so a spec can go from sign-up to a write without a reload.
 */
export async function holdDevice(page: Page) {
  type Ask = { answer: () => void; dismiss: () => void };
  const install = () => {
    const real = navigator.credentials.get.bind(navigator.credentials);
    const device = window as unknown as { ask?: Ask; gets?: number };
    navigator.credentials.get = (options) =>
      new Promise((resolve, reject) => {
        device.gets = (device.gets ?? 0) + 1;
        device.ask = {
          answer: () => real(options).then(resolve, reject),
          dismiss: () => reject(new DOMException("The prompt was dismissed.", "NotAllowedError")),
        };
      });
  };
  await page.addInitScript(install);
  if (page.url() !== "about:blank") await page.evaluate(install);
  /** Gives the held prompt `how`, once the page has asked, and forgets it. */
  const give = async (how: keyof Ask) => {
    await page.waitForFunction(() => (window as unknown as { ask?: Ask }).ask);
    await page.evaluate((how) => {
      const device = window as unknown as { ask?: Ask };
      device.ask![how]();
      device.ask = undefined;
    }, how);
  };
  /** How many times the page asked the device. */
  const gets = () => page.evaluate(() => (window as unknown as { gets?: number }).gets ?? 0);
  return { answer: () => give("answer"), dismiss: () => give("dismiss"), gets };
}
