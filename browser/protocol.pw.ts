import {
  apiPrefix as api,
  ProtocolElement_Type,
  type Protocol,
  type ProtocolCreateRequest,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { axe, expect, registerPasskey, signUp, test } from "./app";

const protocolId = "prtc:0192a642-817d-7a3e-a282-d7a282ebd480";
const sectionId = "psec:0192a642-817d-7a3e-a282-d7a282ebd481";
const elementId = "pelm:0192a642-817d-7a3e-a282-d7a282ebd482";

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

const topic = {
  id: "t1",
  recorded: saved.recorded,
  content: { name: "Hearing loss", description: "" },
};

type Posted = { url: string; body: ProtocolCreateRequest & { protocolId?: string } };

/** What the server holds and every save posted to it. */
const server: { protocol: Protocol | null; saveStatus: number; posted: Posted[] } = {
  protocol: saved,
  saveStatus: 200,
  posted: [],
};

let minted = 0;
/** As the server answers a save: each empty id minted, every other kept. */
const mint = (body: Posted["body"]): Protocol => ({
  id: body.protocolId ?? "prtc:minted",
  recorded: "2026-01-02T00:00:00Z",
  topicId: body.topicId,
  sections: body.sections.map((section) => ({
    ...section,
    sectionId: section.sectionId || `psec:minted-${++minted}`,
    elements: section.elements.map((element) => ({
      ...element,
      elementId: element.elementId || `pelm:minted-${++minted}`,
    })),
  })),
});

test.beforeEach(async ({ context, page }) => {
  Object.assign(server, { protocol: saved, saveStatus: 200, posted: [] });
  await registerPasskey(context, page);
  const answer = (path: string, body: unknown) =>
    // A read may carry a query, as the dashboard's `?memberId=` does.
    page.route(new RegExp(`${api}${path}(\\?.*)?$`), (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(body) })
    );
  await answer("/topic", { items: [topic] });
  // The protocol's author is a member: only members create or edit it.
  await answer("/topic/t1/member", { items: [{ id: "u1" }] });
  await answer("/user/u1", { id: "u1", name: "Ada Lovelace" });
  await answer("/user/u1/key", { items: [] });
  // The page lists the protocol's registrations beside the draft.
  await page.route(new RegExp(`${api}/topic/t1/protocol/[^/]+/registration$`), (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) })
  );
  await answer("/topic/t1/prop", { items: [] });
  await answer("/topic/t1/vote", { items: [] });
  await answer("/topic/t1/member/u1", { id: "u1", joined: "2026-01-01T00:00:00Z" });
  await answer("/topic/t1/paper", { items: [] });
  await answer("/topic/t1", topic);
  // C2 reads what the server holds; C3 and C4 replace it with the answer.
  await page.route(new RegExp(`${api}/topic/t1/protocol(/[^/]+)?$`), (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return server.protocol
        ? route.fulfill({ contentType: "application/json", body: JSON.stringify(server.protocol) })
        : route.fulfill({ status: 404, body: "" });
    const body = request.postDataJSON() as Posted["body"];
    server.posted.push({ url: request.url(), body });
    if (server.saveStatus !== 200) return route.fulfill({
        status: server.saveStatus,
        contentType: "application/json",
        body: JSON.stringify({ error: "", code: "unavailable" }),
      });
    server.protocol = mint(body);
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(server.protocol) });
  });
});

async function signUpAndOpen(page: Page) {
  await signUp(page);
  await page.goto("/topics/t1/topic-protocol");
  await expect(page.getByRole("heading", { level: 1, name: "Protocol" })).toBeVisible();
}

const section = (page: Page, n: number) =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: new RegExp(`^Section ${n} · `) }) })
    // The innermost: the shell's own sections hold this one.
    .last();

test("a protocol is built to two sections and saved unsigned, keeping the ids it read", async ({
  page,
}) => {
  await signUpAndOpen(page);
  await expect(section(page, 1).getByLabel("Section title")).toHaveValue("Participants");
  await expect(page.getByRole("heading", { name: "Section 1 · Participants", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add section" }).click();
  await expect(page.getByRole("heading", { name: "Section 2 · Untitled", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Section 2 needs a title." })).toBeVisible();

  const second = section(page, 2);
  await second.getByLabel("Section title").fill("Design");
  await second.getByRole("button", { name: "Add element" }).click();
  await second.getByLabel("Type", { exact: true }).selectOption("Radio");
  await second.getByLabel("Label", { exact: true }).fill("Study design");
  await expect(second.getByLabel("Name", { exact: true })).toHaveValue("study_design");
  await second.getByLabel("Option 1 label").fill("Randomized");
  await second.getByRole("button", { name: "Add option" }).click();
  await second.getByLabel("Option 2 label").fill("Observational");
  await second.getByRole("button", { name: "Move section up" }).click();
  await expect(section(page, 1).getByLabel("Section title")).toHaveValue("Design");
  await section(page, 2).getByRole("button", { name: "Move section up" }).click();
  await expect(section(page, 1).getByLabel("Section title")).toHaveValue("Participants");

  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();

  expect(server.posted).toHaveLength(1);
  const [{ url, body }] = server.posted;
  expect(url).toMatch(new RegExp(`/topic/t1/protocol/${encodeURIComponent(protocolId)}$`));
  expect(Object.keys(body).sort()).toEqual(["protocolId", "sections", "topicId"]);
  expect(body.sections.map((s) => s.title)).toEqual(["Participants", "Design"]);
  expect(body.sections[0].sectionId).toBe(sectionId);
  expect(body.sections[0].elements[0].elementId).toBe(elementId);
  expect(body.sections[1].sectionId).toBe("");
  expect(body.sections[1].elements[0]).toMatchObject({
    elementId: "",
    type: "Radio",
    name: "study_design",
    options: [
      { value: "randomized", label: "Randomized" },
      { value: "observational", label: "Observational" },
    ],
  });
});

test.describe("on a topic with no protocol", () => {
  // Its read answers 404, which the browser logs.
  test.use({ tolerated: [`${api}/topic/t1/protocol`] });

  test("a new protocol is created with no ids, and its next save names the ids the server minted", async ({
    page,
  }) => {
    server.protocol = null;
    await signUpAndOpen(page);
    await page.getByRole("button", { name: "Create protocol" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    const first = section(page, 1);
    await first.getByLabel("Section title").fill("Participants");
    await first.getByRole("button", { name: "Add element" }).click();
    await first.getByLabel("Label", { exact: true }).fill("Enrolled");
    await page.getByRole("button", { name: "Create protocol" }).click();
    await expect(page.getByRole("heading", { name: "Draft", exact: true })).toBeVisible();

    const [created] = server.posted;
    expect(created.url).toMatch(/\/topic\/t1\/protocol$/);
    expect(Object.keys(created.body).sort()).toEqual(["sections", "topicId"]);
    expect(created.body.sections[0].sectionId).toBe("");
    expect(created.body.sections[0].elements[0].elementId).toBe("");

    const minted = server.protocol!;
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
    const [, edited] = server.posted;
    expect(edited.url).toMatch(new RegExp(`/protocol/${encodeURIComponent(minted.id)}$`));
    expect(edited.body.sections[0].sectionId).toBe(minted.sections[0].sectionId);
    expect(edited.body.sections[0].elements[0].elementId).toBe(
      minted.sections[0].elements[0].elementId
    );
  });
});

test.describe("before the API serves protocols", () => {
  // Its save answers 503, which the browser logs.
  test.use({ tolerated: [`${api}/topic/t1/protocol/${encodeURIComponent(protocolId)}`] });

  test("a save says it is not available yet", async ({ page }) => {
    server.saveStatus = 503;
    await signUpAndOpen(page);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Not saved. Saving protocols is not available yet.")).toBeVisible();
  });
});
