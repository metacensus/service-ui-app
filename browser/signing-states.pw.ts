import { apiPrefix as api, KeyRequest_State, type TopicList, type TopicSigned } from "@metacensus/library-api";
import { encodePublicKey } from "@metacensus/library-api/signing";
import type { Page } from "@playwright/test";
import { passkeyReasons } from "../src/lib/passkey";
import { asMember, axe, expect, holdDevice, json, recorded, registerPasskey, settled, signUp, test } from "./app";

test.use({ signedIn: false, tolerated: [`${api}/topic/t1/prop`, `${api}/topic/t9/prop`, `${api}/topic`] });

/** Where the screenshots of each state go, when a person asks for them. */
const shots = process.env.SIGNING_SHOTS;
const shoot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : undefined);

for (const width of [1200, 400]) {
  test(`proposing a statement explains itself before, while and after the device asks, at ${width}px`, async ({
    context,
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await registerPasskey(context, page, { firstPress: true });
    await asMember(page);
    let saved = 0;
    let refuse = false;
    await page.route(new RegExp(`${api}/topic/t1/prop$`), (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      saved++;
      return refuse ? route.fulfill({ status: 500, contentType: "text/plain", body: "refused" }) : route.fallback();
    });
    await signUp(page);
    // Signing up signs with the device; only the writes after it wait on the spec.
    const device = await holdDevice(page);
    await page.goto("/topics/t1/topic-consensus-statements");
    await page.getByRole("button", { name: "Propose a statement", exact: true }).click();

    const dialog = page.getByRole("dialog");
    const propose = dialog.getByRole("button", { name: "Propose", exact: true });
    const line = dialog.getByRole("status").filter({ hasText: /./ }).last();

    // A form that is not valid yet spends nothing: no explanation opens, and the device is not asked.
    await propose.click();
    await expect(dialog.getByText("Write the statement to vote on.")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(await device.gets()).toBe(0);
    await dialog.getByLabel("Statement", { exact: true }).fill("Creatine helps short-term memory.");

    // Before: the button's label names the act, it is a touch target, and one line says what the device will ask.
    await expect(dialog.getByText("Your device will ask for your fingerprint, face or PIN.")).toBeVisible();
    expect((await propose.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await shoot(page, `1-before-${width}`);

    // The first press that signs a record explains itself before the device asks.
    await propose.click();
    const explanation = page.getByRole("alertdialog", { name: "Your signature" });
    await expect(explanation).toContainText("That signs the statement, so anyone can check it came from you");
    await settled(page);
    expect(await device.gets()).toBe(0);
    await shoot(page, `2-first-press-${width}`);
    await explanation.getByRole("button", { name: "Continue" }).click();

    // While the device asks: one line, above the button on a phone, and the button keeps its colour and label.
    const waiting = dialog.getByText("Waiting for your passkey: confirm on this device.");
    await expect(waiting).toBeVisible();
    await expect(propose).toHaveAttribute("aria-busy", "true");
    await expect(propose).toHaveCSS("opacity", "1");
    await expect(propose).toContainText("Propose");
    const [above, button] = [await waiting.boundingBox(), await propose.boundingBox()];
    if (width < 640) expect(above!.y + above!.height).toBeLessThanOrEqual(button!.y);
    else expect(above!.y).toBeGreaterThanOrEqual(button!.y + button!.height);
    await shoot(page, `3-waiting-${width}`);
    await propose.click({ force: true });
    expect(await device.gets()).toBe(1);

    // A cancel is the member's choice: nothing saved, the text kept, the button ready.
    await device.dismiss();
    await expect(dialog.getByText("Not signed. Nothing was saved, and your text is kept.")).toBeVisible();
    await expect(dialog.getByRole("alert").filter({ hasText: /./ })).toHaveCount(0);
    await expect(dialog.getByLabel("Statement", { exact: true })).toHaveValue("Creatine helps short-term memory.");
    await expect(propose).not.toHaveAttribute("aria-busy", "true");
    await expect(propose).toBeEnabled();
    await shoot(page, `4-cancelled-${width}`);

    // The explanation shows once: the next press goes straight to the device, and a failed save says what was and was not saved.
    refuse = true;
    await propose.click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(waiting).toBeVisible();
    await device.answer();
    await expect(dialog.getByText("Your signature was made, but the statement was not saved.")).toBeVisible();
    await expect(dialog.getByRole("alert")).toContainText("Your text is kept.");
    await expect(dialog.getByLabel("Statement", { exact: true })).toHaveValue("Creatine helps short-term memory.");
    await expect(line).not.toContainText("Waiting");
    expect(await device.gets()).toBe(2);
    expect(saved).toBe(1);
    await shoot(page, `5-save-failed-${width}`);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
}

test("a topic whose question is not saved offers only the question, and says what was saved", async ({ context, page }) => {
  await registerPasskey(context, page);
  const topic: TopicSigned = { id: "t9", recorded, authorId: "u1", content: { name: "Sleep", description: "How sleep shapes memory." } };
  await page.route(new RegExp(`${api}/topic$`), (route) =>
    route.request().method() === "POST" ? route.fulfill(json(topic)) : route.fallback()
  );
  await page.route(new RegExp(`${api}/topic/t9/prop$`), (route) =>
    route.fulfill({ status: 500, contentType: "text/plain", body: "refused" })
  );
  await signUp(page);
  await page.goto("/topics");
  await page.getByRole("button", { name: "Create topic" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByText(
      "Your device will ask for your fingerprint, face or PIN twice: once for the topic, once for its question."
    )
  ).toBeVisible();
  await dialog.getByLabel("Name").fill("Sleep");
  await dialog.getByLabel("Description").fill("How sleep shapes memory.");
  await dialog.getByLabel("Scientific question").fill("Does sleep help memory?");
  await dialog.getByRole("button", { name: "Create topic" }).click();

  await expect(dialog.getByRole("alert")).toHaveText(
    "The topic was created. Its question was not saved, and your text is kept. Proposing it asks for your passkey once."
  );
  await expect(dialog.getByRole("button", { name: "Propose question" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Create topic" })).toHaveCount(0);
  await expect(dialog.getByLabel("Scientific question")).toHaveValue("Does sleep help memory?");
});

test("pressing Enter in a single-line field is the press: nothing opens on an empty form, and the explanation comes before the device", async ({
  context,
  page,
}) => {
  await registerPasskey(context, page, { firstPress: true });
  await page.route(new RegExp(`${api}/topic$`), (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "text/plain", body: "refused" }) : route.fallback()
  );
  await signUp(page);
  const device = await holdDevice(page);
  await page.goto("/topics");
  await page.getByRole("button", { name: "Create topic" }).first().click();
  const dialog = page.getByRole("dialog");

  await dialog.getByLabel("Name").press("Enter");
  await expect(dialog.getByText("This field is required").first()).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await device.gets()).toBe(0);

  await dialog.getByLabel("Name").fill("Sleep");
  await dialog.getByLabel("Description").fill("How sleep shapes memory.");
  await dialog.getByLabel("Scientific question").fill("Does sleep help memory?");
  await dialog.getByLabel("Name").press("Enter");
  await expect(page.getByRole("alertdialog", { name: "Your signature" })).toBeVisible();
  expect(await device.gets()).toBe(0);

  await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByText("Waiting for your passkey: confirm on this device.")).toBeVisible();
  expect(await device.gets()).toBe(1);
  await device.dismiss();
  await expect(dialog.getByText("Not signed. Nothing was saved, and your text is kept.")).toBeVisible();
});

test("leaving the page closes an open explanation and reads as a cancel", async ({ context, page }) => {
  await registerPasskey(context, page, { firstPress: true });
  await signUp(page);
  const device = await holdDevice(page);
  await page.goto("/topics");
  await page.getByRole("button", { name: "Create topic" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Sleep");
  await dialog.getByLabel("Description").fill("How sleep shapes memory.");
  await dialog.getByLabel("Scientific question").fill("Does sleep help memory?");
  await dialog.getByRole("button", { name: "Create topic" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();

  await page.goBack();
  await page.getByRole("link", { name: "Dashboard" }).first().click();

  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await device.gets()).toBe(0);
});

test("dismissing the prompt that approves a key reads as a choice, and approving signs no record to explain", async ({
  context,
  page,
}) => {
  await registerPasskey(context, page, { firstPress: true });
  await signUp(page);
  const device = await holdDevice(page);
  const { publicKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const encoded = await encodePublicKey(publicKey);
  await page.route(`**${api}/key-request/*`, (route) =>
    route.fulfill(
      json({
        id: decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop()!),
        recorded,
        userId: "u1",
        publicKey: encoded,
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
  const approve = dialog.getByRole("button", { name: "Approve" });

  await approve.click();
  await expect(dialog.getByText("Confirm to approve")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await device.dismiss();

  await expect(dialog.getByText(passkeyReasons.cancelled)).toBeVisible();
  await expect(dialog.getByRole("alert").filter({ hasText: /./ })).toHaveCount(0);
  await expect(approve).not.toHaveAttribute("aria-busy", "true");
});

test("after signing up, the first record's press says it is getting ready, not that it signed", async ({ context, page }) => {
  await registerPasskey(context, page, { firstPress: true });
  await signUp(page);
  // No reload from here: the page still holds what signing up left behind.
  const device = await holdDevice(page);
  await page.getByRole("link", { name: "Topics", exact: true }).first().click();
  await page.getByRole("button", { name: "Create topic" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Sleep");
  await dialog.getByLabel("Description").fill("How sleep shapes memory.");
  await dialog.getByLabel("Scientific question").fill("Does sleep help memory?");

  await dialog.getByRole("button", { name: "Create topic" }).click();

  await expect(page.getByRole("alertdialog", { name: "Your signature" })).toBeVisible();
  await expect(dialog.getByText("Getting ready…")).toBeVisible();
  await expect(dialog.getByText(/^Signed\./)).toHaveCount(0);
  expect(await device.gets()).toBe(0);
});

test("a second Ask to join waits while the first is in flight", async ({ context, page }) => {
  await registerPasskey(context, page);
  const topics: TopicList = {
    items: ["t1", "t2"].map((id) => ({ id, recorded, authorId: "u1", content: { name: `Topic ${id}`, description: "A row." } })),
  };
  await page.route(new RegExp(`${api}/topic(\\?.*)?$`), (route) => route.fulfill(json(topics)));
  await page.route(`**${api}/topic/*/prop*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/*/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`**${api}/topic/*/member/*`, (route) => route.fulfill(json({ id: "u1", recorded })));
  await signUp(page);
  const device = await holdDevice(page);
  await page.goto("/topics");
  const asks = page.getByRole("button", { name: "Ask to join" });
  await expect(asks).toHaveCount(2);

  await asks.first().click();
  await expect(page.getByText("Waiting for your passkey: confirm on this device.")).toBeVisible();
  await asks.nth(1).click();

  await device.dismiss();
  // A second ceremony would have asked the device by now, and would answer here too.
  await expect(page.getByText("Not signed. Nothing was saved.")).toHaveCount(1);
  expect(await device.gets()).toBe(1);
  await asks.nth(1).click();
  await expect.poll(() => device.gets()).toBe(2);
});
