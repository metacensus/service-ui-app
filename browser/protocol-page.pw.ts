import {
  apiPrefix as api,
  ProtocolElement_Type,
  type Protocol,
  type ProtocolRegistrationSigned,
  type ProtocolUpdateRequest,
} from "@metacensus/library-api";
import { leaf } from "@metacensus/library-api/signing";
import type { Page } from "@playwright/test";
import { signed, signer } from "../src/features/protection/fixtures";
import { axe, expect, json, registerPasskey, signUp, test } from "./app";

const protocolId = "prtc:0192a642-817d-7a3e-a282-d7a282ebd480";
const sectionId = "psec:0192a642-817d-7a3e-a282-d7a282ebd481";
const elementId = "pelm:0192a642-817d-7a3e-a282-d7a282ebd482";
const registrationPath = `${api}/topic/t1/protocol/${encodeURIComponent(protocolId)}/registration`;

const saved: Protocol = {
  id: protocolId,
  recorded: "2026-01-01T00:00:00Z",
  topicId: "t1",
  sections: [
    {
      sectionId,
      title: "Participants",
      elements: [
        {
          elementId,
          type: ProtocolElement_Type.Number,
          name: "enrolled",
          label: "Enrolled",
          placeholder: "",
          required: true,
          options: [],
        },
      ],
    },
  ],
};

const topic = { id: "t1", recorded: saved.recorded, content: { name: "Hearing loss", description: "" } };

const fingerprint = (protocol: Protocol) => leaf(protocol as unknown as Record<string, unknown>);

type Registered = { content: { protocolSha256: string } };

/** What the server holds, every save and registration posted to it, and the status the next registration answers. */
const server = {
  protocol: saved,
  posted: [] as ProtocolUpdateRequest[],
  registrations: [] as ProtocolRegistrationSigned[],
  registered: [] as Registered[],
  registerStatus: 200,
};

let saves = 0;

test.beforeEach(async ({ context, page }) => {
  saves = 0;
  Object.assign(server, {
    protocol: saved,
    posted: [],
    registered: [],
    registerStatus: 200,
    registrations: [
      {
        id: "preg:1",
        recorded: "2026-01-01T12:00:00Z",
        authorId: "u1",
        content: { topicId: "t1", protocolId, protocolSha256: await fingerprint(saved) },
      },
    ],
  });
  await registerPasskey(context, page);
  const answer = (path: string, body: unknown) =>
    page.route(new RegExp(`${api}${path}(\\?.*)?$`), (route) => route.fulfill(json(body)));
  await answer("/topic", { items: [topic] });
  await answer("/topic/t1/member", { items: [{ id: "u1" }] });
  await answer("/user/u1", { id: "u1", name: "Ada Lovelace" });
  await answer("/user/u1/key", { items: [] });
  await answer("/topic/t1/prop", { items: [] });
  await answer("/topic/t1/vote", { items: [] });
  await answer("/topic/t1/member/u1", { id: "u1", joined: "2026-01-01T00:00:00Z" });
  await answer("/topic/t1/paper", { items: [] });
  await answer("/topic/t1", topic);
  // A save mints `recorded` again, as the server does, so each save's fingerprint differs.
  await page.route(new RegExp(`${api}/topic/t1/protocol(/[^/]+)?$`), (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill(json(server.protocol));
    const body = request.postDataJSON() as ProtocolUpdateRequest;
    server.posted.push(body);
    server.protocol = { ...server.protocol, recorded: `2026-01-0${++saves + 1}T00:00:00Z`, sections: body.sections };
    return route.fulfill(json(server.protocol));
  });
  // A registration is refused when its fingerprint is not the draft the server holds, as the server's 422 does.
  await page.route(new RegExp(`${api}/topic/t1/protocol/[^/]+/registration$`), async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill(json({ items: server.registrations }));
    const body = request.postDataJSON() as Registered & Omit<ProtocolRegistrationSigned, "content">;
    server.registered.push(body);
    if (server.registerStatus !== 200) {
      const status = server.registerStatus;
      server.registerStatus = 200;
      return route.fulfill({ status, body: "" });
    }
    if (body.content.protocolSha256 !== (await fingerprint(server.protocol)))
      return route.fulfill({ status: 422, ...json({ error: "", code: "invalid_content" }) });
    const record: ProtocolRegistrationSigned = {
      id: `preg:${server.registrations.length + 1}`,
      recorded: `2026-02-0${server.registrations.length + 1}T12:00:00Z`,
      authorId: "u1",
      content: { topicId: "t1", protocolId, protocolSha256: body.content.protocolSha256 },
      interpretation: body.interpretation,
      userSignature: body.userSignature,
    };
    server.registrations = [...server.registrations, record];
    return route.fulfill(json(record));
  });
});

const open = async (page: Page) => {
  await signUp(page);
  await page.goto("/topics/t1/topic-protocol");
  await expect(page.getByRole("heading", { level: 1, name: "Protocol" })).toBeVisible();
};

const registration = (page: Page) => page.getByRole("complementary", { name: "Registration" });
const register = (page: Page) => page.getByRole("button", { name: "Register this version" });
const section = (page: Page, n: number) =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: new RegExp(`^Section ${n} · `) }) })
    .last();

test.describe("a member", () => {
  // The first registration answers 501, which the browser logs.
  test.use({ tolerated: [registrationPath] });

  test("edits a label, saves, sees the draft edited since its registration, and registers it to stand", async ({ page }) => {
    await open(page);
    await expect(page).toHaveTitle(/^Protocol ·/);
    const aside = registration(page);
    await expect(aside.getByText("matches the draft")).toBeVisible();
    await expect(register(page)).toBeDisabled();
    await expect(aside.getByText("This version is already registered.")).toBeVisible();

    await section(page, 1).getByLabel("Label", { exact: true }).fill("Participants enrolled");
    await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
    await expect(aside.getByText("Save the draft first")).toBeVisible();

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
    await expect(aside.getByText(/Draft · edited since /)).toBeVisible();
    await expect(register(page)).toBeEnabled();

    server.registerStatus = 501;
    await register(page).click();
    await expect(aside.getByText(/the registration was not saved\..*Press Register this version to try again\./)).toBeVisible();
    await expect(aside.getByRole("listitem")).toHaveCount(1);

    await register(page).click();
    await expect(aside.getByText("Registered. Your registration stands.")).toBeVisible();
    await expect(aside.getByText("matches the draft")).toBeVisible();
    const items = aside.getByRole("listitem");
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText("Standing");
    await expect(items.last()).not.toContainText("Standing");

    expect(server.posted).toHaveLength(1);
    expect(server.registered).toHaveLength(2);
    expect(server.registered[1].content.protocolSha256).toBe(await fingerprint(server.protocol));

    await aside.getByText("Full fingerprint").first().click();
    expect((await axe(page).analyze()).violations).toEqual([]);
  });

  test("is shown a draft saved by someone else since the page read it, and signs nothing until it registers that", async ({ page }) => {
    server.registrations = [];
    await open(page);
    const aside = registration(page);
    await expect(aside.getByText("Draft · not registered yet")).toBeVisible();
    await expect(aside.getByText("No one has registered this protocol yet.")).toBeVisible();

    server.protocol = {
      ...saved,
      recorded: "2026-01-09T00:00:00Z",
      sections: [{ ...saved.sections[0], title: "Population" }],
    };
    await register(page).click();
    await expect(aside.getByText(/Someone saved the protocol since you read it\./)).toBeVisible();
    await expect(section(page, 1).getByLabel("Section title")).toHaveValue("Population");
    expect(server.registered).toHaveLength(0);

    await register(page).click();
    await expect(aside.getByText("Registered. Your registration stands.")).toBeVisible();
    expect(server.registered).toHaveLength(1);
  });

  test("at 375px meets the status and Register before the builder, with nothing wider than the screen", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    const status = registration(page).getByText("matches the draft");
    await expect(status).toBeVisible();
    const builder = section(page, 1);
    expect((await status.boundingBox())!.y).toBeLessThan((await builder.boundingBox())!.y);
    await registration(page).getByText("Full fingerprint").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});

test("a non-member reads the protocol and its registrations, with no Register and no Save", async ({ page }) => {
  await page.route(new RegExp(`${api}/topic/t1/member$`), (route) => route.fulfill(json({ items: [] })));
  await open(page);
  await expect(page.getByRole("region", { name: "Participants" })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Enrolled (required)" })).toBeDisabled();
  await expect(register(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  await expect(registration(page).getByRole("listitem")).toHaveCount(1);
  await expect(registration(page).getByText("matches the draft")).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a registration signed by its author shows the signed-record mark; one changed since it was signed shows none", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const author = await signer();
  const content = { topicId: "t1", protocolId, protocolSha256: await fingerprint(saved) };
  const base = { authorId: "u1", recorded: "2026-01-01T12:00:00Z" };
  const intact = { id: "preg:1", ...base, ...(await signed(author, content, "metacensus.v1.ProtocolRegistration", { origin })) };
  const changed = {
    ...intact,
    id: "preg:2",
    recorded: "2026-01-02T12:00:00Z",
    content: { ...content, protocolSha256: `sha256:${"0".repeat(64)}` },
  };
  server.registrations = [intact, changed];
  await page.route(`${origin}${api}/healthcheck`, (route) => route.fulfill(json({ status: "ok", ledger: false })));
  await page.route(`${origin}${api}/user/u1/key`, (route) =>
    route.fulfill(json({ items: [{ id: "key:1", content: { publicKey: author.publicKey, credentialId: "c", userId: "u1" } }] }))
  );
  await open(page);
  const rows = registration(page).getByRole("listitem");
  await expect(rows).toHaveCount(2);
  const mark = { name: /^Protected: signed by/ };
  // Newest first: the changed one, then the intact one.
  await expect(rows.last().getByRole("img", mark)).toBeVisible();
  await expect(rows.first().getByRole("img", { name: /^Protected/ })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test.describe("a topic with no protocol", () => {
  // Its read answers 404, which the browser logs.
  test.use({ tolerated: [`${api}/topic/t1/protocol`] });

  test("offers a non-member no Create protocol, and a member one that opens the start chooser in place", async ({ page }) => {
    let members: unknown[] = [];
    await page.route(new RegExp(`${api}/topic/t1/protocol$`), (route) => route.fulfill({ status: 404, body: "" }));
    await page.route(new RegExp(`${api}/topic/t1/member$`), (route) => route.fulfill(json({ items: members })));
    await open(page);
    await expect(page.getByText("This topic has no protocol. It says what is extracted from each paper.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create protocol" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Create protocol" })).toHaveCount(0);

    members = [{ id: "u1" }];
    await page.reload();
    await page.getByRole("button", { name: "Create protocol" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Create protocol" })).toBeVisible();
    expect((await axe(page).analyze()).violations).toEqual([]);
  });
});
