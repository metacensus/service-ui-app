import {
  apiPrefix as api,
  KeyRequest_State,
  Prop_Type,
  type PropList,
  type TopicList,
} from "@metacensus/library-api";
import { encodePublicKey } from "@metacensus/library-api/signing";
import type { Locator, Page } from "@playwright/test";
import { backupTitle, expect, json, recorded, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: false, tolerated: [`${api}/topic`] });

const statement = "Creatine improves short-term memory in adults.";

/** Where the screenshots of each scene go, when a person asks for them. */
const shots = process.env.SIGNING_SHOTS;
const shoot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : undefined);

/** The API as a member of topic t1 sees it, and a topic t2 the member is outside of. */
async function serve(page: Page) {
  const topics: TopicList = {
    items: ["t1", "t2", "t3"].map((id) => ({ id, recorded, authorId: "u1", content: { name: `Topic ${id}`, description: "A row." } })),
  };
  const props: PropList = {
    items: [{ id: "s1", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: statement } }],
  };
  await page.route(new RegExp(`${api}/topic(\\?.*)?$`), (route) => route.fulfill(json(topics)));
  await page.route(`**${api}/topic/t1/prop*`, (route) => route.fulfill(json(props)));
  await page.route(`**${api}/topic/t2/prop*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t3/prop*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/*/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/topic/*/member/*`, (route) => route.fulfill(json({ id: "u1", recorded })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded, content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
}

/**
 * The visible badges of `scope` that something cuts or covers: each must lie inside every ancestor that clips,
 * inside the viewport, be the topmost thing at its centre, and meet no text but its own button's.
 * A scene's badges are scrolled to the centre unless `recentre` is false, which judges the scroll position the caller left.
 */
const hidden = (scope: Locator, recentre = true) =>
  scope.evaluate((root, recentre) => {
    const faults: string[] = [];
    const badges = [...root.querySelectorAll<HTMLElement>(".mc-badge-strip .mc-badge")];
    for (const badge of badges) {
      // A button in a scrolling row or dialog is judged where it scrolls to.
      if (recentre) badge.scrollIntoView({ block: "center", inline: "center" });
      const box = badge.getBoundingClientRect();
      const name = badge.closest(".mc-button-badged")?.querySelector("button")?.textContent ?? "?";
      const inside = (outer: DOMRect) =>
        box.top >= outer.top - 0.5 && box.bottom <= outer.bottom + 0.5 && box.left >= outer.left - 0.5 && box.right <= outer.right + 0.5;
      if (!inside(new DOMRect(0, 0, innerWidth, innerHeight))) faults.push(`${name}: outside the viewport`);
      for (let el = badge.parentElement; el && el !== document.documentElement; el = el.parentElement) {
        const style = getComputedStyle(el);
        if ([style.overflowX, style.overflowY].every((overflow) => overflow === "visible")) continue;
        if (!inside(el.getBoundingClientRect())) faults.push(`${name}: clipped by ${el.tagName.toLowerCase()}.${el.className}`);
      }
      // Text a badge meets outside its own button, like the line above it on a phone.
      const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = words.nextNode(); node; node = words.nextNode()) {
        const own = node.parentElement?.closest(".mc-button-badged")?.contains(badge);
        if (!node.textContent?.trim() || own || node.parentElement?.closest(".mc-badge-panel")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const line of range.getClientRects()) {
          const across = Math.min(line.right, box.right) - Math.max(line.left, box.left);
          const down = Math.min(line.bottom, box.bottom) - Math.max(line.top, box.top);
          if (across > 0.5 && down > 0.5) faults.push(`${name}: meets the text "${node.textContent.trim().slice(0, 40)}"`);
        }
      }
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!top || !badge.closest(".mc-badge-strip")!.contains(top)) faults.push(`${name}: covered by ${top?.tagName.toLowerCase()}.${top?.className}`);
    }
    return { count: badges.length, faults };
  }, recentre);

type Scene = {
  name: string;
  /** Opens the scene and returns what holds its badged buttons, with how many badges the page shows. */
  open: (page: Page) => Promise<{ scope: Locator; badges: number }>;
};

const scenes: Scene[] = [
  {
    name: "create-topic",
    open: async (page) => {
      await page.goto("/topics");
      await page.getByRole("button", { name: "Create topic" }).first().click();
      return { scope: page.getByRole("dialog"), badges: 2 };
    },
  },
  {
    name: "propose-statement",
    open: async (page) => {
      await page.goto("/topics/t1/topic-consensus-statements");
      await page.getByRole("button", { name: "Propose a statement", exact: true }).click();
      return { scope: page.getByRole("dialog"), badges: 1 };
    },
  },
  {
    name: "vote",
    open: async (page) => {
      await page.goto("/topics/t1/topic-consensus-statements");
      await page.getByRole("button", { name: "Vote", exact: true }).click();
      return { scope: page.locator("#statement-s1"), badges: 1 };
    },
  },
  {
    name: "ask-to-join-row",
    open: async (page) => {
      await page.goto("/topics");
      await expect(page.getByRole("button", { name: "Ask to join" })).not.toHaveCount(0);
      // The table's own scroll area holds the rows.
      return { scope: page.locator(".mc-data-table-scroll"), badges: await page.getByRole("button", { name: "Ask to join" }).count() };
    },
  },
  {
    name: "sign-up",
    open: async (page) => {
      await page.goto("/sign-up");
      return { scope: page.getByRole("main"), badges: 1 };
    },
  },
  {
    name: "add-a-key",
    open: async (page) => {
      // The account holds its sign-up key alone here, so its Keys section offers the add-a-key dialog for a backup key.
      await page.route(`**${api}/self/key`, (route) => route.fulfill(json({ items: [] })));
      await page.route(`**${api}/self/credential`, (route) => route.fulfill(json({ items: [{ credentialId: "c2lnbi11cA", keyId: "s" }], userHandle: "dXNlcg" })));
      await page.goto("/account");
      await page.getByRole("button", { name: "Add a key", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: backupTitle });
      await dialog.getByRole("button", { name: /Use this browser/ }).click();
      await expect(dialog.getByRole("button", { name: "Make the key" })).toBeVisible();
      return { scope: dialog, badges: 1 };
    },
  },
  {
    name: "approve-a-key",
    open: async (page) => {
      const { publicKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      await page.route(`**${api}/key-request/*`, async (route) =>
        route.fulfill(
          json({
            id: decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!),
            recorded,
            userId: "u1",
            publicKey: await encodePublicKey(publicKey),
            credentialId: "AQID",
            possession: { time: recorded, assertion: { authenticatorData: "AA", clientDataJson: "AA", signature: "AA" } },
            userAgent: "",
            network: "",
            callerNetwork: "",
            state: KeyRequest_State.Pending,
          })
        )
      );
      await page.goto("/account");
      await page.getByRole("button", { name: "Add a key", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "Add a key" });
      await dialog.getByRole("button", { name: /Use another device/ }).click();
      await expect(dialog.getByRole("button", { name: "Approve" })).toBeVisible();
      return { scope: dialog, badges: 1 };
    },
  },
];

for (const width of [1200, 400]) {
  test.describe(`at ${width}px`, () => {
    for (const scene of scenes) {
      test(`${scene.name}: every badge shows its mark whole, uncut and uncovered`, async ({ context, page }) => {
        await page.setViewportSize({ width, height: 900 });
        await registerPasskey(context, page);
        await serve(page);
        // The sign-up scene is the page before an account exists; every other holds a session.
        if (scene.name !== "sign-up") await signUp(page);
        const { scope, badges } = await scene.open(page);
        await expect(scope.first()).toBeVisible();
        // A long page scrolls smoothly, and each badge is judged where it has scrolled to.
        await page.addStyleTag({ content: "html { scroll-behavior: auto !important; }" });
        await settled(page);
        await scope.first().evaluate((el) => el.querySelector(".mc-button-badged")?.scrollIntoView({ block: "center", inline: "center" }));
        await shoot(page, `${scene.name}-${width}`);
        const seen = await hidden(scope.first());
        expect(seen.count).toBe(badges);
        expect(seen.faults).toEqual([]);
      });
    }

    test("a dialog scrolling in a short window still shows its badges above the button", async ({ context, page }) => {
      await page.setViewportSize({ width, height: 420 });
      await registerPasskey(context, page);
      await serve(page);
      await signUp(page);
      const { scope } = await scenes[0].open(page);
      await settled(page);
      await scope.getByRole("button", { name: "Create topic" }).first().evaluate((el) => el.scrollIntoView({ block: "end" }));
      const seen = await hidden(scope, false);
      expect(seen.count).toBe(2);
      expect(seen.faults).toEqual([]);
      await shoot(page, `create-topic-short-${width}`);
    });

    test("Escape closes the panel and keeps the dialog and what was typed; a second Escape closes the dialog", async ({
      context,
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await registerPasskey(context, page);
      await serve(page);
      await signUp(page);
      const { scope: dialog } = await scenes[0].open(page);
      await dialog.getByLabel("Name").fill("Sleep");
      await dialog.getByLabel("Description").fill("How sleep shapes memory.");
      await dialog.getByLabel("Scientific question").fill("Does sleep help memory?");

      const create = dialog.getByRole("button", { name: "Create topic" });
      await create.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(create).toBeFocused();
      const panel = dialog.locator(".mc-badge-panel");
      await expect(panel).toBeVisible();
      await settled(page);
      await shoot(page, `create-topic-panel-${width}`);

      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel("Name")).toHaveValue("Sleep");
      await expect(dialog.getByLabel("Description")).toHaveValue("How sleep shapes memory.");
      await expect(dialog.getByLabel("Scientific question")).toHaveValue("Does sleep help memory?");

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    });
  });
}
