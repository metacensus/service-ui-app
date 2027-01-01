import { AnalysisSandbox_Kind, AnalysisSession_State, apiPrefix as api } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { NOT_CONNECTED } from "../src/features/workbench/chat/seam";
import { NO_SANDBOX, NOT_READ, SUGGESTIONS } from "../src/features/workbench/chat/thread";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { axe, expect, test } from "./app";

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

/** The chat's suggestion buttons, by their text. */
const suggestions = (chat: Locator) => chat.getByRole("button", { name: new RegExp(`^(${SUGGESTIONS.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`) });

const width = async (page: Page, name: string) =>
  (await page.getByRole("region", { name }).boundingBox())!.width;

/** Opens `path` over the fake, its agent answering the nth message with `replies[n]`, or its message routes answering `refused`. */
async function open(page: Page, path: string, { replies, refused, session, unserved }: { replies?: AgentMessage[][]; refused?: number; unserved?: boolean; session?: AnalysisSession_State.Idle | AnalysisSession_State.Failed } = {}) {
  // as2's result names its studies' papers.
  await page.route(`**${api}/topic/t1/paper`, (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }));
  const fake = createFake({ replies, session });
  await serveFake(page, fake);
  if (refused)
    await page.route(`**${api}/topic/t1/analysis-spec/as2/message**`, (route) =>
      route.fulfill({ status: refused, json: { error: "Refused.", code: "refused" } }),
    );
  if (unserved)
    await page.route(`**${api}/topic/t1/analysis-spec/as2/session`, (route) =>
      route.fulfill({ status: 501, json: { error: "Not served yet.", code: "unimplemented" } }),
    );
  await page.goto(path);
  return { fake, latest: (id: string) => fake.state().specs.filter((s) => s.id === id).at(-1)! };
}

test("the chat is a 400px pane beside the canvas, and folds to a 48px rail only at the member's hand", async ({ page }) => {
  await open(page, "/topics/t1/topic-workbench/as2");
  await expect(page.getByRole("heading", { name: "Risk by dose", level: 1 })).toBeVisible();

  const chat = await width(page, "Stats agent");
  const canvas = await width(page, "Canvas");
  expect(chat).toBe(400);
  expect(canvas).toBeGreaterThan(800);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "Fold Stats agent" }).click();
  expect(await width(page, "Stats agent")).toBe(48);
  expect(await width(page, "Canvas")).toBe(canvas + 352);
  await expect(page.getByRole("button", { name: "Stats agent", exact: true })).toBeFocused();

  await page.getByRole("button", { name: "Stats agent", exact: true }).click();
  expect(await width(page, "Stats agent")).toBe(400);
  await expect(page.getByRole("textbox", { name: "Message the agent" })).toBeFocused();
});

test("the thread starts empty, with three suggestions above a composer that is never disabled", async ({ page }) => {
  await open(page, "/topics/t1/topic-workbench/as2");
  const chat = page.getByRole("region", { name: "Stats agent" });

  await expect(chat.getByRole("heading", { name: "Stats agent" })).toBeVisible();
  await expect(chat.getByText("Python · fixed")).toBeVisible();
  await expect(chat.getByRole("log", { name: "Stats agent" }).locator(":scope > *")).toHaveCount(0);
  await expect(suggestions(chat)).toHaveCount(3);
  await expect(chat.getByRole("textbox", { name: "Message the agent" })).toBeEnabled();
  await expect(chat.getByRole("button", { name: "Send" })).toBeEnabled();

  const composer = (await chat.getByRole("textbox", { name: "Message the agent" }).boundingBox())!;
  const pane = (await chat.boundingBox())!;
  expect(pane.y + pane.height - (composer.y + composer.height)).toBeLessThan(80);
});

test.describe("a refused thread", () => {
  // The browser logs each refused read and send.
  test.use({ tolerated: ["/message", "/message?after=0"] });

  test("while the message routes answer 501, the agent answers that it is not connected", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { refused: 501 });
    const chat = page.getByRole("region", { name: "Stats agent" });
    await expect(chat.getByRole("log", { name: "Stats agent" }).locator(":scope > *")).toHaveCount(0);

    await chat.getByRole("textbox", { name: "Message the agent" }).fill("Which studies pool?");
    await chat.getByRole("button", { name: "Send" }).click();

    const thread = chat.getByRole("log", { name: "Stats agent" });
    const mine = thread.locator(":scope > *").filter({ hasText: "Which studies pool?" });
    await expect(mine).toBeVisible();
    await expect(thread.getByText(NOT_CONNECTED)).toBeVisible();
    await expect(suggestions(chat)).toHaveCount(0);
    await expect(chat.getByRole("textbox", { name: "Message the agent" })).toHaveValue("");

    const message = (await mine.boundingBox())!;
    const list = (await thread.boundingBox())!;
    expect(list.x + list.width - (message.x + message.width)).toBeLessThan(20);
    expect(message.width).toBeLessThan(list.width / 2);
  });

  test("any other failure shows the error state", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { refused: 500 });
    await expect(page.getByRole("region", { name: "Stats agent" }).getByText(NOT_READ)).toBeVisible();
  });
});

test("a sent message is pending until the agent's proposal is listed, a full-width block", async ({ page }) => {
  const spec = createFake().state().specs.filter((s) => s.id === "as2").at(-1)!;
  const { latest } = await open(page, "/topics/t1/topic-workbench/as2", {
    replies: [[{ text: "Narrows the question to adults.", proposal: proposalOver(spec, { question: "Risk by dose, adults" }) }]],
  });
  const chat = page.getByRole("region", { name: "Stats agent" });
  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();

  const thread = chat.getByRole("log", { name: "Stats agent" });
  await expect(thread.locator(":scope > *").filter({ hasText: "What does this data set hold?" })).toBeVisible();
  await expect(chat.getByRole("status")).toHaveText("Stats agent is reading your message");
  const block = chat.getByRole("group", { name: "Proposal", exact: true });
  await expect(block).toContainText("Narrows the question to adults.");
  await expect(chat.getByRole("status")).toBeEmpty();
  expect((await block.boundingBox())!.width).toBeGreaterThan((await thread.boundingBox())!.width - 40);
  // as2 named no sandbox, so the send first wrote the one its run showed.
  expect(latest("as2").sandbox).toBe(AnalysisSandbox_Kind.StatsPython);
});

test("a send scrolls the thread to its foot, and a reply arriving while it is scrolled up shows the New message pill", async ({ page }) => {
  const list = Array.from({ length: 40 }, (_, i) => `- Arm ${i + 1}`).join("\n");
  await open(page, "/topics/t1/topic-workbench/as2", { replies: [[{ text: `Arms:\n\n${list}` }], [{ text: "Group 1 is last." }]] });
  const chat = page.getByRole("region", { name: "Stats agent" });
  const thread = chat.getByRole("log", { name: "Stats agent" });
  const atFoot = () => thread.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 4);
  const input = chat.getByRole("textbox", { name: "Message the agent" });

  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  await expect(thread.getByRole("listitem")).toHaveCount(40);
  await expect.poll(atFoot).toBe(true);

  // The fake lists a reply on the first read after its send; the thread's reads wait until the pane has seen it scrolled
  // up, its scroll event handled, so the reply lands out of sight.
  let release!: () => void;
  const scrolledUp = new Promise<void>((resolve) => (release = resolve));
  await page.route((url) => url.pathname.endsWith(`${api}/topic/t1/analysis-spec/as2/message`), async (route) => {
    if (route.request().method() === "GET") await scrolledUp;
    await route.fallback();
  });

  await thread.evaluate((el) => (el.scrollTop = 0));
  await input.fill("And then?");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect.poll(atFoot).toBe(true);

  await thread.evaluate((el) => new Promise((resolve) => {
    el.addEventListener("scroll", resolve, { once: true });
    el.scrollTop = 0;
  }));
  release();
  await expect(thread.getByText("Group 1 is last.")).toBeAttached();
  await expect(chat.getByRole("button", { name: "New message" })).toBeVisible();
  await chat.getByRole("button", { name: "New message" }).click();
  await expect.poll(atFoot).toBe(true);
  await expect(chat.getByRole("button", { name: "New message" })).toHaveCount(0);
});

test("a new exploration is saved at Start, and its chat takes a message before any part of the question is set", async ({ page }) => {
  const { latest } = await open(page, "/topics/t1/topic-workbench", { replies: [[{ text: "It holds toxicity outcomes by variant." }]] });
  await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
  await page.getByRole("radio", { name: "R", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page).toHaveURL(/\/topic-workbench\/as-new-1$/);
  await expect(page.getByRole("heading", { name: "New exploration", level: 1 })).toBeVisible();
  await expect(page.getByText("R · fixed")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your data" })).toContainText("Not set");
  expect(latest("as-new-1")).toMatchObject({ revision: 1, sandbox: AnalysisSandbox_Kind.StatsR });
  const chat = page.getByRole("region", { name: "Stats agent" });
  await expect(suggestions(chat)).toHaveCount(3);

  await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
  await expect(chat.getByRole("log", { name: "Stats agent" }).getByText("It holds toxicity outcomes by variant.")).toBeVisible();
});

test.describe("confirming a new exploration", () => {
  // The browser logs the confirmation the server refuses.
  test.use({ tolerated: ["/confirmation"] });

  test("names the parts of the question still unset", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench");
    await page.getByRole("radio", { name: /PLUGS2 run 1/ }).check({ force: true });
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page).toHaveURL(/as-new-1$/);

    const studies = page.getByRole("region", { name: "Studies" });
    await studies.getByRole("button", { name: /^Confirm/ }).click();
    await expect(studies.getByText("The studies can't be confirmed until the question is complete: set its Outcome, Exposure, Comparator and Measure under Your data.")).toBeVisible();
  });
});

test.describe("reopened with no run and no sandbox in the address", () => {
  // The browser logs the send the server refuses.
  test.use({ tolerated: ["/message"] });

  test("a send asks for a sandbox, and the chip's choice is written to the spec", async ({ page }) => {
    const { latest } = await open(page, "/topics/t1/topic-workbench/as1");
    const chat = page.getByRole("region", { name: "Stats agent" });
    await chat.getByRole("button", { name: SUGGESTIONS[0] }).click();
    await expect(chat.getByText(NO_SANDBOX)).toBeVisible();

    await page.getByRole("combobox", { name: "Sandbox" }).selectOption("r");
    await expect(page).toHaveURL(/\/topic-workbench\/as1\?sandbox=r$/);
    await expect(page.getByText("R · fixed")).toBeVisible();
    await expect.poll(() => latest("as1").sandbox).toBe(AnalysisSandbox_Kind.StatsR);
  });
});

test.describe("the agent's dot", () => {
  const dot = (page: Page) => page.getByRole("region", { name: "Stats agent" }).getByRole("img", { name: /^(Connected|Working|Not connected)/ });

  test("reads Connected while the session is idle, naming it for assistive technology and in its tooltip", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2");
    await expect(dot(page)).toHaveAttribute("aria-label", "Connected");
    await dot(page).focus();
    await expect(page.locator(".mc-tooltip")).toHaveText("Connected");
  });

  test("reads Working, since when, while a reply is due, and Connected once it posts", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { replies: [[{ text: "Here it is." }]] });
    await page.getByRole("button", { name: "What does this data set hold?" }).click();
    await expect(dot(page)).toHaveAttribute("aria-label", /^Working since /);
    await expect(page.getByText("Here it is.")).toBeVisible();
    await expect(dot(page)).toHaveAttribute("aria-label", /^Connected since /);
  });

  test("reads Not connected when the session failed", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2", { session: AnalysisSession_State.Failed });
    await expect(dot(page)).toHaveAttribute("aria-label", "Not connected");
  });

  test("stops reading the session once it has failed, though a reply stays due", async ({ page }) => {
    const reads: string[] = [];
    page.on("request", (request) => request.url().endsWith("/analysis-spec/as2/session") && reads.push(request.url()));
    await open(page, "/topics/t1/topic-workbench/as2", { session: AnalysisSession_State.Failed });
    await expect(dot(page)).toHaveAttribute("aria-label", "Not connected");
    await page.getByRole("button", { name: "What does this data set hold?" }).click();
    await expect(page.getByRole("status").filter({ hasText: "is reading your message" })).toBeVisible();
    await page.waitForTimeout(4000);
    expect(reads).toHaveLength(1);
  });

  test.describe("an unserved session route", () => {
    // The browser logs the refused read.
    test.use({ tolerated: ["/session"] });

    test("reads Not connected", async ({ page }) => {
      await open(page, "/topics/t1/topic-workbench/as2", { unserved: true });
      await expect(dot(page)).toHaveAttribute("aria-label", "Not connected");
    });
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the canvas takes the width and the chat stacks under it, with nothing scrolling sideways", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2");
    await expect(page.getByRole("heading", { name: "Risk by dose", level: 1 })).toBeVisible();
    const canvas = (await page.getByRole("region", { name: "Canvas" }).boundingBox())!;
    const chat = (await page.getByRole("region", { name: "Stats agent" }).boundingBox())!;
    expect(canvas.width).toBeGreaterThan(300);
    expect(chat.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
    expect(await page.getByRole("region", { name: "Stats agent" }).evaluate((el) => getComputedStyle(el).borderInlineEndWidth)).toBe("0px");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("the chat is 70% of the screen tall, its thread scrolls and its composer stays in view", async ({ page }) => {
    const line = "Arm A and Arm B can be pooled, and Group 1 is the reference for both of them.";
    await open(page, "/topics/t1/topic-workbench/as2", { replies: Array.from({ length: 10 }, () => [{ text: line }]) });
    const chat = page.getByRole("region", { name: "Stats agent" });
    const box = (await chat.boundingBox())!;
    expect(box.width).toBe(await width(page, "Canvas"));
    expect(Math.round(box.height)).toBe(Math.round(page.viewportSize()!.height * 0.7));
    const composer = chat.getByRole("textbox", { name: "Message the agent" });
    for (let n = 0; n < 10; n++) {
      await composer.fill(`Message ${n}`);
      await chat.getByRole("button", { name: "Send" }).click();
      await expect(chat.getByRole("log", { name: "Stats agent" })).toContainText(line);
    }
    const thread = chat.getByRole("log", { name: "Stats agent" });
    expect(await thread.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    expect(Math.round((await chat.boundingBox())!.height)).toBe(Math.round(page.viewportSize()!.height * 0.7));
    await composer.scrollIntoViewIfNeeded();
    const foot = (await composer.boundingBox())!;
    const pane = (await chat.boundingBox())!;
    expect(foot.y + foot.height).toBeLessThanOrEqual(pane.y + pane.height);
    expect(foot.y).toBeGreaterThanOrEqual(0);
    expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });

  test("folded, the chat is a full-width bar under the canvas", async ({ page }) => {
    await open(page, "/topics/t1/topic-workbench/as2");
    await page.getByRole("button", { name: "Fold Stats agent" }).click();
    const box = (await page.getByRole("region", { name: "Stats agent" }).boundingBox())!;
    expect(box.width).toBe(await width(page, "Canvas"));
    expect(box.height).toBeLessThan(100);
    expect(await page.getByRole("region", { name: "Stats agent" }).evaluate((el) => getComputedStyle(el).borderInlineEndWidth)).toBe("0px");
  });
});
