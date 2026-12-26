import {
  apiPrefix as api,
  Prop_Type,
  Vote_Position,
  type PropList,
  type VoteList,
} from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { axe, expect, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: true });

const recorded = "2026-01-01T00:00:00Z";
const statement = "Creatine improves short-term memory in adults.";
const props: PropList = {
  items: [
    { id: "s1", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: statement } },
  ],
};
const votes: VoteList = { items: [] };
const stubStatements = async (page: Page, origin: string) => {
  await page.route(`${origin}${api}/topic/t1/prop`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(props) })
  );
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(votes) })
  );
};
const user = { id: "u1", recorded, content: { name: "Test User", email: "test@example.com", country: "US" } };
const stubMembers = async (page: Page, origin: string, items: { id: string }[]) => {
  await page.route(`${origin}${api}/topic/t1/member`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items }) })
  );
  if (items.length > 0)
    await page.route(`${origin}${api}/user/u1`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) })
    );
};

/** Where `words` start within the element's text, in the viewport. */
const startOf = (element: Locator, words: string) =>
  element.evaluate((node, words) => {
    const text = node.firstChild!;
    const range = document.createRange();
    range.setStart(text, text.textContent!.indexOf(words));
    const { x, y, height } = range.getBoundingClientRect();
    return { x: x + 1, y: y + height / 2 };
  }, words);

test("a drag past the statement's edge highlights the words it selected, whatever the position", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubStatements(page, origin);
  await stubMembers(page, origin, [{ id: "u1" }]);
  await page.goto("/topics/t1/topic-consensus-statements");
  await page.getByRole("button", { name: "Vote", exact: true }).click();

  const card = page.locator("#statement-s1");
  const forVote = card.getByRole("radio", { name: /^For\b/ });
  await forVote.check();

  const quoted = card.getByText(statement);
  const start = await startOf(quoted, "short-term");
  const box = (await quoted.boundingBox())!;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 8, start.y, { steps: 5 });
  await page.mouse.up();

  const mark = card.locator("mark");
  await expect(mark).toHaveText("short-term memory in adults.");
  const [highlight, ground] = await mark.evaluate((node) => [
    getComputedStyle(node).backgroundColor,
    getComputedStyle(node.closest("li")!).backgroundColor,
  ]);
  expect(highlight).not.toBe("rgba(0, 0, 0, 0)");
  expect(highlight).not.toBe(ground);
  await expect(card.getByText("Citing “short-term memory in adults.”")).toBeVisible();
  await expect(forVote).toBeChecked();

  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

/** Opens the vote form in the statement's card and returns the card with the statement's paragraph. */
const openVote = async (page: Page, origin: string) => {
  await stubStatements(page, origin);
  await stubMembers(page, origin, [{ id: "u1" }]);
  await page.goto("/topics/t1/topic-consensus-statements");
  await page.getByRole("button", { name: "Vote", exact: true }).click();
  const card = page.locator("#statement-s1");
  return { card, quoted: card.getByText(statement) };
};

/** Where the character at `index` of the statement starts, in the viewport. */
const pointAt = (element: Locator, index: number) =>
  element.evaluate((node, index) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let at = 0, text = walker.nextNode(); text; text = walker.nextNode()) {
      const length = text.textContent!.length;
      if (index < at + length) {
        const range = document.createRange();
        range.setStart(text, index - at);
        range.setEnd(text, index - at + 1);
        const { x, y, height } = range.getBoundingClientRect();
        return { x: x + 1, y: y + height / 2 };
      }
      at += length;
    }
    throw new Error("index past the text");
  }, index);

const dragWords = async (page: Page, element: Locator, from: number, to: { x: number; y: number }) => {
  const start = await pointAt(element, from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
};

test.describe("a drag released outside the card cites the words it crossed", () => {
  const from = statement.indexOf("short-term");
  const cases = {
    right: { text: "short-term memory in adults.", to: (d: Box, y: number) => ({ x: d.x + d.width + 30, y }) },
    below: { text: "short-term memory in adults.", to: (d: Box, y: number, x: number) => ({ x, y: d.y + d.height + 30 }) },
    left: { text: "Creatine improves ", to: (d: Box, y: number) => ({ x: d.x - 30, y }) },
    above: { text: "Creatine improves ", to: (d: Box, y: number, x: number) => ({ x, y: d.y - 10 }) },
  };
  type Box = { x: number; y: number; width: number; height: number };

  for (const [side, { text, to }] of Object.entries(cases)) {
    test(side, async ({ page, baseURL }) => {
      const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
      const box = (await card.boundingBox())!;
      const start = await pointAt(quoted, from);
      await dragWords(page, quoted, from, to(box, start.y, start.x));
      await expect(card.locator("mark")).toHaveText(text);
    });
  }
});

test("a drag between two points inside a highlight replaces it", async ({ page, baseURL }) => {
  const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
  const box = (await quoted.boundingBox())!;
  const end = { x: box.x + box.width + 8, y: (await pointAt(quoted, 0)).y };
  const selected = () => page.evaluate(() => String(getSelection()));

  await dragWords(page, quoted, statement.indexOf("short-term"), end);
  await expect(card.locator("mark")).toHaveText("short-term memory in adults.");
  expect(await selected()).toBe("");

  await dragWords(page, quoted, statement.indexOf("memory"), await pointAt(quoted, statement.indexOf("adults")));
  await expect(card.locator("mark")).toHaveText("memory in ");
  expect(await selected()).toBe("");
});

test("a drag that starts just left of the statement cites the words it crossed", async ({ page, baseURL }) => {
  const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
  const box = (await quoted.boundingBox())!;
  const first = await pointAt(quoted, 0);
  await page.mouse.move(box.x - 6, first.y);
  await page.mouse.down();
  await page.mouse.move((await pointAt(quoted, statement.indexOf(" short"))).x, first.y, { steps: 8 });
  await page.mouse.up();
  await expect(card.locator("mark")).toHaveText("Creatine improves");
});

test("a drag inside a highlight whose word was double-clicked replaces it", async ({ page, baseURL }) => {
  const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
  const memory = statement.indexOf("memory");
  const word = await pointAt(quoted, memory + 2);
  await page.mouse.dblclick(word.x, word.y);
  await expect(card.locator("mark")).toHaveText("memory");
  const inside = await pointAt(quoted, memory + 2);
  await page.mouse.dblclick(inside.x, inside.y);
  await dragWords(page, quoted, memory + 1, await pointAt(quoted, memory + 4));
  await expect(card.locator("mark")).toHaveText("emo");
});

/** Selects the statement's characters [from, to) with no pointer. */
const selectWords = (element: Locator, from: number, to: number) =>
  element.evaluate((node, [from, to]) => {
    const text = node.firstChild!;
    window.getSelection()!.setBaseAndExtent(text, from, text, to);
  }, [from, to]);

test("a selection changed without a pointer is cited once it settles, and extends with Shift+Arrow", async ({ page, baseURL }) => {
  const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
  await quoted.focus();
  await selectWords(quoted, 10, 18);
  await expect(card.locator("mark")).toHaveText(statement.slice(10, 18));
  await page.keyboard.press("Shift+ArrowRight");
  await expect(card.locator("mark")).toHaveText(statement.slice(10, 19));
  await page.keyboard.press("Shift+ArrowRight");
  await expect(card.locator("mark")).toHaveText(statement.slice(10, 20));
});

/** The mark's exact text: `toHaveText` trims spaces. */
const markText = (card: Locator) => expect.poll(() => card.locator("mark").evaluate((node) => node.textContent));

test("a settled selection keeps its direction when adjusted", async ({ page, baseURL }) => {
  await page.clock.install();
  const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
  await quoted.focus();
  await selectWords(quoted, 9, 17);
  await page.keyboard.press("Shift+ArrowRight");
  await markText(card).toBe("improves ");
  await page.clock.runFor(400);
  await page.keyboard.press("Shift+ArrowLeft");
  await markText(card).toBe("improves");
});

test("a settled backward selection keeps its direction when adjusted", async ({ page, baseURL }) => {
  await page.clock.install();
  const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
  await quoted.focus();
  await selectWords(quoted, 17, 9);
  await markText(card).toBe("improves");
  await page.clock.runFor(400);
  await page.keyboard.press("Shift+ArrowLeft");
  await markText(card).toBe(statement.slice(8, 17));
});

for (const touch of [false, true]) {
  test.describe(touch ? "by touch" : "by mouse", () => {
    test.use({ hasTouch: touch });
    const tap = async (page: Page, target: Locator) => {
      // The open card is taller than the window, so a control may lie below it.
      await target.scrollIntoViewIfNeeded();
      const box = (await target.boundingBox())!;
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      if (touch) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
    };

    test("pressing another control leaves a settled citation as it was", async ({ page, baseURL }) => {
      const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
      await selectWords(quoted, 10, 18);
      await expect(card.locator("mark")).toHaveText(statement.slice(10, 18));
      await tap(page, card.getByText("For", { exact: true }).first());
      await expect(card.getByRole("radio", { name: /^For\b/ })).toBeChecked();
      await expect(card.locator("mark")).toHaveText(statement.slice(10, 18));
    });

    test("pressing Cast vote leaves a settled citation as it was", async ({ page, baseURL }) => {
      await page.clock.install();
      const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
      await card.getByRole("radio", { name: /^For\b/ }).check();
      await selectWords(quoted, 10, 18);
      await expect(card.locator("mark")).toHaveText(statement.slice(10, 18));
      await tap(page, card.getByRole("button", { name: "Cast vote" }));
      // Past the selection's settle timer on the page's clock, so a delayed re-capture shows.
      await page.clock.runFor(400);
      await expect(card.locator("mark")).toHaveText(statement.slice(10, 18));
      await expect(card.getByText(`Citing “${statement.slice(10, 18)}”`)).toBeVisible();
    });

    test("Clear citation clears a settled citation", async ({ page, baseURL }) => {
      const { card, quoted } = await openVote(page, new URL(baseURL!).origin);
      await selectWords(quoted, 10, 18);
      await expect(card.locator("mark")).toHaveText(statement.slice(10, 18));
      await tap(page, card.getByRole("button", { name: "Clear citation" }));
      await expect(card.locator("mark")).toHaveCount(0);
    });
  });
}

const propose = (page: Page) => page.getByRole("button", { name: "Propose a statement", exact: true });
const vote = (page: Page) => page.getByRole("button", { name: "Vote", exact: true });

test("a non-member is told how to join and is offered no Vote", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubStatements(page, origin);
  await stubMembers(page, origin, []);
  const read = page.waitForResponse(`${origin}${api}/topic/t1/member`);
  await page.goto("/topics/t1/topic-consensus-statements");
  await read;
  await expect(page.getByRole("region", { name: "Join this topic" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask to join" })).toHaveCount(1);
  await expect(vote(page)).toHaveCount(0);
  await expect(propose(page)).toHaveCount(0);
});

test("a member can propose a statement after the list, and can vote", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await stubStatements(page, origin);
  await stubMembers(page, origin, [{ id: "u1" }]);
  await page.goto("/topics/t1/topic-consensus-statements");
  await expect(propose(page)).toBeVisible();
  await expect(vote(page)).toBeVisible();
  await expect(page.locator("#statement-s1").getByText("Statement", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waiting on your vote (1)" })).toBeVisible();
  const [voteBox, proposeBox] = await Promise.all([vote(page).boundingBox(), propose(page).boundingBox()]);
  expect(proposeBox!.y).toBeGreaterThan(voteBox!.y);
});

const two: PropList = {
  items: [
    ...props.items,
    { id: "s2", recorded: "2026-01-02T00:00:00Z", authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: "Creatine improves sprint time." } },
  ],
};

test.describe("signed out until it signs up", () => {
  test.use({ signedIn: false });

  test("a vote moves focus to the next waiting statement, and the draft survives closing", async ({ browserName, context, page, baseURL }) => {
    test.skip(browserName !== "chromium", "Signing needs Chromium's virtual authenticator.");
    await registerPasskey(context, page);
    const origin = new URL(baseURL!).origin;
    const cast: VoteList = {
      items: [{ recorded, content: { topicId: "t1", propId: "s2", userId: "u2", position: Vote_Position.For, explanation: "Strong trials.", citations: [] } }],
    };
    await page.route(`${origin}${api}/topic/t1/prop`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(two) })
    );
    await page.route(`${origin}${api}/topic/t1/vote*`, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cast) })
    );
    // A cast vote is read back with the next read of the topic's votes.
    await page.route(`${origin}${api}/topic/t1/prop/*/vote`, (route) => {
      const body = route.request().postDataJSON();
      cast.items.push({ recorded, content: body.content });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ recorded, content: body.content }) });
    });
    await stubMembers(page, origin, [{ id: "u1" }]);
    await signUp(page);
    // A short window puts the second card below the fold, so the link has to scroll to it.
    await page.setViewportSize({ width: 1280, height: 320 });
    await page.goto("/topics/t1/topic-consensus-statements#statement-s1");
    await expect(page.getByRole("heading", { name: "Waiting on your vote (2)" })).toBeVisible();
    await settled(page);
    await expect(page.locator("#statement-s1")).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY > 0)).toBe(true);
    expect((await axe(page).analyze()).violations).toEqual([]);
    await page.setViewportSize({ width: 375, height: 800 });
    await settled(page);
    expect((await axe(page).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.setViewportSize({ width: 1280, height: 800 });
    // Newest first: s2, then s1.
    const waiting = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Vote", exact: true }) });
    await expect(waiting.first()).toContainText("sprint time");

    const card = page.locator("#statement-s2");
    await waiting.first().getByRole("button", { name: "Vote", exact: true }).click();
    // The vote opens in the card, with the members' reasons beside it and the statement drawn once.
    await expect(card.getByRole("heading", { name: "Vote on the statement" })).toBeVisible();
    await expect(card.getByText("Strong trials.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card.getByText("Creatine improves sprint time.")).toHaveCount(1);
    await card.getByRole("radio", { name: /^Against\b/ }).check();
    await card.getByLabel("Explanation").fill("Small trial.");
    // The open card is clean in both colour schemes, side by side at 1280 and stacked at 375.
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: 800 });
        await settled(page);
        expect((await axe(page).analyze()).violations).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
    }
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await card.getByRole("button", { name: "Cancel" }).click();
    await expect(card.getByRole("form")).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Vote", exact: true })).toBeFocused();

    await card.getByRole("button", { name: "Vote", exact: true }).click();
    await card.getByLabel("Explanation").press("Escape");
    await expect(card.getByRole("form")).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Vote", exact: true })).toBeFocused();

    await card.getByRole("button", { name: "Vote", exact: true }).click();
    await expect(card.getByLabel("Explanation")).toHaveValue("Small trial.");
    await expect(card.getByRole("radio", { name: /^Against\b/ })).toBeChecked();
    await expect(card.getByText("Draft kept.")).toBeVisible();

    await card.getByRole("button", { name: "Cast vote" }).click();
    await expect(card.getByRole("form")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Waiting on your vote (1)" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "You voted (1)" })).toBeVisible();
    await expect(page.getByText("1 statement left to vote on.")).toBeVisible();
    await expect(page.locator("#statement-s1")).toBeFocused();

    const last = page.locator("#statement-s1");
    await last.getByRole("button", { name: "Vote", exact: true }).click();
    await last.getByRole("radio", { name: /^For\b/ }).check();
    await last.getByRole("button", { name: "Cast vote" }).click();
    await expect(page.getByText("You have voted on every statement.")).toBeVisible();
    // No card waits, so focus stays on the card that now shows the vote.
    await expect(last).toBeFocused();
    await expect(last.getByText("Your vote: For")).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the topic dashboard" })).toBeVisible();

  });
});
