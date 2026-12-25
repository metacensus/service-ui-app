import { apiPrefix as api, type TopicList } from "@metacensus/library-api";
import { expect, test } from "./app";

test.use({ signedIn: true });

const long: TopicList = {
  items: Array.from({ length: 40 }, (_, i) => ({
    id: `t${i}`,
    recorded: "2026-01-01T00:00:00Z",
    authorId: "u1",
    content: { name: `Topic ${i}`, description: "A long page's row." },
  })),
};

for (const viewport of [
  { width: 375, height: 667 },
  { width: 1280, height: 800 },
]) {
  test(`the key pill covers no row or control on a long page at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    // Each row reads its topic's members; none is the point here.
    await page.route(`**${api}/topic/*/**`, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [] }),
      }),
    );
    await page.route(new RegExp(`${api}/topic(\\?.*)?$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(long),
      }),
    );
    await page.goto("/topics");
    await expect(
      page.getByRole("link", { name: "Topic 0", exact: true }),
    ).toBeVisible();
    const pill = page.getByRole("button", { name: "No key on this device" });
    await expect(pill).toBeVisible();

    for (const y of [0, 600, 1500, 1e6]) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      const under = await pill.evaluate((key) => {
        const box = key.getBoundingClientRect();
        const found = new Set<string>();
        for (const x of [box.left + 1, box.left + box.width / 2, box.right - 1])
          for (const y of [
            box.top + 1,
            box.top + box.height / 2,
            box.bottom - 1,
          ]) {
            const stack = document.elementsFromPoint(x, y);
            // The strip holds the pill, so it is found among the elements that contain the pill.
            const below = stack.find(
              (el) => el.hasAttribute("data-key-strip") || (!el.contains(key) && !key.contains(el)),
            );
            found.add(
              below?.hasAttribute("data-key-strip")
                ? "strip"
                : `${below?.tagName}:${below?.textContent?.slice(0, 30)}`,
            );
          }
        return [...found];
      });
      expect(under).toEqual(["strip"]);
    }

    const strip = (await page.locator("[data-key-strip]").boundingBox())!;
    // The strip is a tab at the corner, the pill's size, not a band across the window.
    expect(strip.width).toBeLessThan(viewport.width / 2);
    expect(strip.x + strip.width).toBeCloseTo(viewport.width, 0);
    for (const last of [
      page.getByRole("row").last(),
      page.getByRole("contentinfo").getByRole("link").last(),
    ]) {
      const box = (await last.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(strip.y);
    }

    // At the end of the page the footer's last link is on screen and nothing,
    // the strip included, sits over it.
    await page.evaluate(() => window.scrollTo(0, 1e6));
    const link = page.getByRole("contentinfo").getByRole("link").last();
    await expect(link).toBeInViewport({ ratio: 1 });
    const footer = (await page.getByRole("contentinfo").boundingBox())!;
    expect(footer.y + footer.height).toBeLessThanOrEqual(strip.y);
    const covered = await link.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return !(top && el.contains(top));
    });
    expect(covered).toBe(false);
  });
}
