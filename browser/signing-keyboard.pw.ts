import { apiPrefix as api, type PropList } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { expect, holdDevice, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: false, tolerated: [`${api}/topic/t1/prop`, `${api}/topic`] });

const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });
const recorded = "2026-01-01T00:00:00Z";

async function asMember(page: Page) {
  const props: PropList = { items: [] };
  await page.route(`**${api}/topic/t1/prop?*`, (route) => route.fulfill(json(props)));
  await page.route(`**${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }] })));
  await page.route(`**${api}/user/u1`, (route) =>
    route.fulfill(json({ id: "u1", recorded, content: { name: "Test User", email: "test@example.com", country: "US" } }))
  );
}

/** Tabs from the focused element until `target` holds focus. */
async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 10; step++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Records, every frame from now on, whether a badge panel was shown, so a flash between two checks is caught. */
const watchPanel = (page: Page) =>
  page.evaluate(() => {
    const seen = window as unknown as { panelSeen: number };
    seen.panelSeen = 0;
    const look = () => {
      for (const panel of document.querySelectorAll(".mc-badge-panel")) {
        const box = panel.getBoundingClientRect();
        if (getComputedStyle(panel).visibility !== "hidden" && getComputedStyle(panel).display !== "none" && box.width > 0 && box.height > 0)
          seen.panelSeen++;
      }
      requestAnimationFrame(look);
    };
    look();
  });
const panelFrames = (page: Page) => page.evaluate(() => (window as unknown as { panelSeen: number }).panelSeen);

test("a keyboard press on a signing button keeps its badge panel closed, the first explanation included", async ({ context, page }) => {
  await registerPasskey(context, page, { firstPress: true });
  await asMember(page);
  let saved = 0;
  await page.route(new RegExp(`${api}/topic/t1/prop$`), (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    saved++;
    return route.fulfill({ status: 500, contentType: "text/plain", body: "refused" });
  });
  await signUp(page);
  const device = await holdDevice(page);
  await page.goto("/topics/t1/topic-consensus-statements");
  await page.getByRole("button", { name: "Propose a statement", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const propose = dialog.getByRole("button", { name: "Propose", exact: true });
  await dialog.getByLabel("Statement", { exact: true }).fill("Creatine helps short-term memory.");
  await settled(page);
  await watchPanel(page);

  // The first press explains itself: Tab to the button, Enter, and Continue by keyboard.
  await tabTo(page, propose);
  await page.keyboard.press("Enter");
  const explanation = page.getByRole("alertdialog", { name: "Your signature" });
  await expect(explanation).toBeVisible();
  await tabTo(page, explanation.getByRole("button", { name: "Continue" }));
  await page.keyboard.press("Enter");
  await expect(explanation).toHaveCount(0);
  const waiting = dialog.getByText("Waiting for your passkey: confirm on this device.");
  await expect(waiting).toBeVisible();
  await expect(propose).toHaveAttribute("aria-busy", "true");
  await expect(propose).toBeFocused();
  await expect(dialog.locator(".mc-badge-panel")).toBeHidden();

  // The device answers, and the press ends in a message.
  await device.answer();
  await expect(dialog.getByText("Your signature was made, but the statement was not saved.")).toBeVisible();
  await expect(propose).not.toHaveAttribute("aria-busy", "true");
  await expect(propose).toBeFocused();
  await expect(dialog.locator(".mc-badge-panel")).toBeHidden();
  expect(saved).toBe(1);
  expect(await panelFrames(page)).toBe(0);

  // A later press has no explanation and holds the panel closed the same way.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(waiting).toBeVisible();
  await expect(propose).toHaveAttribute("aria-busy", "true");
  await expect(dialog.locator(".mc-badge-panel")).toBeHidden();
  await device.answer();
  await expect.poll(() => saved).toBe(2);
  await expect(dialog.getByText("Your signature was made, but the statement was not saved.")).toBeVisible();
  await expect(propose).not.toHaveAttribute("aria-busy", "true");
  await expect(dialog.locator(".mc-badge-panel")).toBeHidden();
  expect(await panelFrames(page)).toBe(0);
});
