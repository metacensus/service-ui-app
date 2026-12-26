import { apiPrefix as api, Prop_Type, Vote_Position, type PropSigned, type VoteList } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { methodology } from "../src/features/analysis/model/fixtures";
import { axe, expect, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: false });

const recorded = "2026-01-01T00:00:00Z";
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const words = {
  statement: "Creatine improves short-term memory in adults.",
  guideline: "Adults may take creatine for memory.",
  question: "Is creatine stated to help memory?",
};

const props: PropSigned[] = [
  { id: "s1", recorded, authorId: "u1", content: { topicId: "t1", type: Prop_Type.Statement, description: words.statement } },
  {
    id: "g1",
    recorded: "2026-01-02T00:00:00Z",
    authorId: "u1",
    content: {
      topicId: "t1",
      type: Prop_Type.GuidelineStatement,
      description: words.guideline,
      guideline: { level: "high", strength: "", evidence: [{ questionId: "q1" }], reason: "", publishedLevel: "" },
    },
  },
];

async function serve(page: Page, origin: string) {
  const cast: VoteList = { items: [] };
  const user = { id: "u1", recorded, content: { name: "Test User", email: "test@example.com", country: "US" } };
  await page.route(`${origin}${api}/topic/t1/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/prop*`, (route) => {
    const type = new URL(route.request().url()).searchParams.get("type");
    return route.fulfill(json({ items: type === Prop_Type.GuidelineStatement ? [props[1]] : props }));
  });
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) => route.fulfill(json(cast)));
  await page.route(`${origin}${api}/topic/t1/prop/*/vote`, (route) => {
    const body = route.request().postDataJSON();
    cast.items.push({ recorded, content: { ...body.content, userId: "u1", position: Vote_Position.For } });
    return route.fulfill(json({ recorded, content: body.content }));
  });
  await page.route(`${origin}${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`${origin}${api}/topic/t1/question`, (route) =>
    route.fulfill(json({ items: [{ id: "q1", topicId: "t1", methodologyId: "m1", text: words.question, category: "Alpha", paperIds: [], holders: [{ topicId: "t1", questionId: "q1", userId: "u1", held: true, submitted: recorded }] }] }))
  );
  await page.route(`${origin}${api}/methodology/*`, (route) => route.fulfill(json({ ...methodology, id: "m1" })));
  await page.route(`${origin}${api}/topic/t1/question/q1/grade`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/user`, (route) => route.fulfill(json({ items: [user] })));
  await page.route(`${origin}${api}/user/u1`, (route) => route.fulfill(json(user)));
}

test("guideline statements are counted on Analysis and voted on Statements, in the same list as statements", async ({ browserName, context, page, baseURL }) => {
  test.skip(browserName !== "chromium", "Signing needs Chromium's virtual authenticator.");
  await registerPasskey(context, page);
  await serve(page, new URL(baseURL!).origin);
  await signUp(page);

  await page.goto("/topics/t1/topic-analysis");
  const section = page.locator("section[aria-labelledby=analysis-guidelines]");
  const count = section.getByRole("link", { name: "1 guideline statement, voted on Statements" });
  await expect(count).toBeVisible();
  await expect(section.getByRole("heading", { name: "Propose a guideline statement" })).toBeVisible();
  await expect(section.getByRole("button", { name: "Vote", exact: true })).toHaveCount(0);
  await count.click();

  const g1 = page.locator("#statement-g1");
  const s1 = page.locator("#statement-s1");
  await expect(g1).toBeVisible();
  const [gy, sy] = [(await g1.boundingBox())!.y, (await s1.boundingBox())!.y];
  expect(gy).toBeLessThan(sy);
  await expect(g1.getByText("Guideline statement", { exact: true })).toBeVisible();
  await expect(s1.getByText("Statement", { exact: true })).toBeVisible();
  await expect(g1.getByText("Level: High")).toBeVisible();
  await expect(g1.getByRole("heading", { name: "Rests on" })).toBeVisible();
  await expect(g1.getByText(words.question)).toBeVisible();

  await g1.getByRole("button", { name: "Vote", exact: true }).click();
  await expect(g1.getByRole("heading", { name: "Vote on the statement" })).toBeVisible();
  await g1.getByRole("radio", { name: /^For\b/ }).check();
  await g1.getByRole("button", { name: "Cast vote" }).click();
  await expect(g1.getByText("Your vote: For")).toBeVisible();
  await expect(page.getByRole("heading", { name: "You voted (1)" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 800 });
      await settled(page);
      expect((await axe(page).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  }
});
