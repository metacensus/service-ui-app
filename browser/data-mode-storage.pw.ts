import { apiPrefix as api } from "@metacensus/library-api";
import { expect, test } from "./app";
import { serveApprovedRun } from "./approvedRunApi";

test.use({ signedIn: true, tolerated: [`${api}/topic/t1/run/r1/approved-run`, `${api}/topic/t1/run/r1/message`, `${api}/topic/t1/paper`, `${api}/topic/t1/run/r1/vocabulary`] });

test("Data opens on Chat and switches modes when the browser refuses its storage", async ({ page }) => {
  await serveApprovedRun(page, { revision: 1, removed: [] });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
  });
  await page.goto("/topics/t1/topic-review/data");
  await expect(page).toHaveURL(/mode=chat/);
  const toggle = page.getByRole("group", { name: "Data view" });
  await expect(toggle.getByRole("button", { name: "Chat" })).toHaveAttribute("aria-pressed", "true");

  await toggle.getByRole("button", { name: "Table" }).click();
  await expect(page).toHaveURL(/mode=table/);
  await expect(toggle.getByRole("button", { name: "Table" })).toHaveAttribute("aria-pressed", "true");
});
