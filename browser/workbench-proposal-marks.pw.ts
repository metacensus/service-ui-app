import { apiPrefix as api, type Paper, type Publication } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { createFake, type AgentMessage } from "../src/features/workbench/fake/fake";
import { namesOf } from "../src/features/workbench/fake/papers";
import { proposalOver } from "../src/features/workbench/fake/fixtures";
import { serveFake } from "../src/features/workbench/fake/serve";
import { SPEC, TITLES, studiesFixture } from "../src/features/workbench/studies/fixtures";
import { axe, expect, test } from "./app";

const NAMES = namesOf(TITLES);

test.use({ signedIn: true, viewport: { width: 1440, height: 900 } });

/** Changes the model's one step and puts back p3, which the agent left out. */
const PROPOSAL: AgentMessage = {
  text: "Pools four studies with a fixed effect.",
  proposal: proposalOver(studiesFixture().specs.filter((s) => s.id === SPEC).at(-1)!, {
    plan: [{ step: "s1", call: "pool", params: [{ name: "method", value: "fixed_effect" }], why: "The studies agree." }],
    comparability: { exclusions: [] },
  }),
};

const paper = (id: string, title: string): Paper => ({
  id,
  recorded: "2026-01-02T00:00:00Z",
  topicId: "t1", publicationId: `pub-${id}`, authorId: "u1",
  publication: { id: `pub-${id}`, recorded: "2026-01-01T00:00:00Z", identifiers: [], title, journal: "", published: "2021", abstract: "", authors: [] } satisfies Publication,
});

/** Opens the studies fixture's spec with the agent scripted to answer with the proposal, and asks for it. */
async function open(page: Page) {
  await page.route(`**${api}/topic/t1/paper`, (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: Object.entries(TITLES).map(([id, title]) => paper(id, title)) }) }),
  );
  await serveFake(page, createFake({ fixture: studiesFixture(), replies: [[PROPOSAL]] }));
  await page.goto(`/topics/t1/topic-workbench/${SPEC}`);
  const steps = page.getByRole("region", { name: "Agent's model" });
  const studies = page.getByRole("region", { name: "Studies" });
  await expect(studies.getByRole("grid", { name: "Studies" })).toBeVisible();
  const chat = page.getByRole("complementary", { name: "Stats agent" });
  await chat.getByRole("textbox", { name: "Message the agent" }).fill("Pool them with a fixed effect?");
  await chat.getByRole("button", { name: "Send" }).click();
  const block = chat.getByRole("listitem", { name: "Proposal" });
  await expect(block).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await page.mouse.move(1400, 880);
  return { block, steps, studies, row: studies.getByRole("row").filter({ hasText: NAMES.p3! }) };
}

test("at rest, the step and the study a live proposal touches carry only the agent dot", async ({ page }) => {
  const { steps, studies, row } = await open(page);
  await expect(steps.getByRole("img", { name: "A proposal is pending" })).toHaveCount(1);
  await expect(row.getByRole("img", { name: "A proposal is pending" })).toHaveCount(1);
  await expect(studies.getByRole("img", { name: "A proposal is pending" })).toHaveCount(1);
  await expect(steps).not.toContainText("was ");
  await expect(studies).not.toContainText("was ");
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("previewed, the changed step and study row show what they were beneath the proposed value", async ({ page }) => {
  const { block, steps, studies, row } = await open(page);
  await block.hover();
  const step = steps.locator("li[data-proposed]");
  await expect(step).toContainText("pool(method=fixed_effect)");
  await expect(step).toContainText("was pool(method=random_effects, tau_squared=reml)");
  await expect(row).toContainText("Proposed: put back");
  await expect(row).toContainText("was left out");
  await expect(studies.getByRole("img", { name: "A proposal is pending" })).toHaveCount(0);
  await expect(steps.getByRole("img", { name: "A proposal is pending" })).toHaveCount(0);
});

test("after Apply, the written step and study row flash in the member's colour", async ({ page }) => {
  const { block, steps, studies, row } = await open(page);
  await block.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(block).toContainText("Applied 2 changes");
  await expect(steps.locator("li[data-applied]")).toHaveCSS("animation-name", "wb-applied");
  await expect(row).toHaveCSS("animation-name", "wb-applied");
  await expect(row.locator("[data-applied]")).toHaveCSS("animation-name", "none");
  await expect(studies.locator("[data-applied]")).toHaveCount(1);
  await expect(steps.locator("[data-applied]")).toHaveCount(0);
  await expect(studies.locator("[data-applied]")).toHaveCount(0);
});

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the written step and study row hold still after Apply", async ({ page }) => {
    const { block, steps, row } = await open(page);
    await block.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(steps.locator("li[data-applied]")).toHaveCSS("animation-name", "none");
    await expect(row).toHaveCSS("animation-name", "none");
  });
});
