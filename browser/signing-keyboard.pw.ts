import { apiPrefix as api } from "@metacensus/library-api";
import type { Locator, Page } from "@playwright/test";
import { asMember, expect, holdDevice, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: false, tolerated: [`${api}/topic/t1/prop`, `${api}/topic`] });

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 10; step++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

declare global {
  interface Window {
    panelSeen: number;
    watching?: boolean;
  }
}

/** Counts every frame from here that shows a badge panel, since a flash between two checks would pass them; a call starts the count again. */
const watchPanel = (page: Page) =>
  page.evaluate(() => {
    window.panelSeen = 0;
    if (window.watching) return;
    window.watching = true;
    const look = () => {
      for (const panel of document.querySelectorAll(".mc-badge-panel")) {
        const box = panel.getBoundingClientRect();
        const style = getComputedStyle(panel);
        if (style.visibility !== "hidden" && style.display !== "none" && box.width > 0 && box.height > 0) window.panelSeen++;
      }
      requestAnimationFrame(look);
    };
    look();
  });
const panelFrames = (page: Page) => page.evaluate(() => window.panelSeen);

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
  const panel = dialog.locator(".mc-badge-panel");
  const refusal = dialog.getByText("Your signature was made, but the statement was not saved.");
  await dialog.getByLabel("Statement", { exact: true }).fill("Creatine helps short-term memory.");
  await settled(page);

  // Focus opens the panel; the press that follows must close it and keep it closed.
  await tabTo(page, propose);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Enter");
  await watchPanel(page);
  const explanation = page.getByRole("alertdialog", { name: "Your signature" });
  await expect(explanation).toBeVisible();
  await tabTo(page, explanation.getByRole("button", { name: "Continue" }));
  await page.keyboard.press("Enter");
  await expect(explanation).toHaveCount(0);
  await expect(propose).toHaveAttribute("aria-busy", "true");
  await expect(propose).toBeFocused();
  await device.answer();
  await expect(refusal).toBeVisible();
  await expect(propose).not.toHaveAttribute("aria-busy", "true");
  await expect(propose).toBeFocused();
  expect(saved).toBe(1);
  expect(await panelFrames(page)).toBe(0);

  await page.keyboard.press("Enter");
  await watchPanel(page);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(propose).toHaveAttribute("aria-busy", "true");
  await expect(refusal).toBeHidden();
  await device.answer();
  await expect(refusal).toBeVisible();
  expect(saved).toBe(2);
  await expect(propose).not.toHaveAttribute("aria-busy", "true");
  expect(await panelFrames(page)).toBe(0);
});
