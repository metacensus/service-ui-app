import { passkeyReasons } from "../src/lib/passkey";
import { axe, expect, test } from "./app";

// The signed-in session here holds no passkey, so it can't sign.
test.use({ signedIn: true });

test("a signing button on a device without the key stays focusable, says why, and passes axe", async ({ page }) => {
  await page.goto("/topics");
  await page.getByRole("button", { name: "Create topic" }).first().click();

  const submit = page.getByRole("dialog").getByRole("button", { name: "Create topic" });
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  await expect(submit).not.toHaveAttribute("disabled");
  await expect(submit).toHaveAccessibleDescription(new RegExp(passkeyReasons.unset));

  await page.getByLabel("Scientific question").focus();
  await page.keyboard.press("Tab");
  await expect(submit).toBeFocused();

  await page.getByLabel("Name").fill("Sleep");
  await page.getByLabel("Description").fill("How sleep shapes memory.");
  await page.getByLabel("Scientific question").fill("Does sleep help memory?");
  // Without the swallowed press, the write would fail at the signer and show an alert.
  await submit.click({ force: true });
  await page.getByLabel("Name").press("Enter");
  await page.waitForTimeout(500);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Signing" })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
