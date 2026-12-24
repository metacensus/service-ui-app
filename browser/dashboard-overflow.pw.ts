import { apiPrefix as api, Prop_Type, Vote_Position, type Protocol, type TopicSigned } from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { expect, recorded, test } from "./app";

test.use({ signedIn: true });

/** Two unrelated fields; every text is several hundred characters, once with spaces and once as one unbroken word. */
const fields = [
  { field: "soil", topic: "Soil carbon", subject: "carbon held in the topsoil of tilled fields", person: "Wanjiru" },
  { field: "sleep", topic: "Sleep timing", subject: "bedtime regularity in adolescents", person: "Okafor" },
] as const;

const long = (seed: string) => `${seed} ${"and the measure that follows it ".repeat(14)}`;
const unbroken = (seed: string) => `${seed}${"x".repeat(300)}`;

const widths = [320, 1920];

async function serve(page: Page, origin: string, { topic, subject, person }: (typeof fields)[number]) {
  const respond = (path: string, body: unknown) =>
    page.route(`${origin}${api}${path}`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }));
  const items = (list: unknown[]) => ({ items: list });
  const topicRecord: TopicSigned = { id: "t1", recorded, authorId: "u1", content: { name: long(topic), description: "" } };
  const protocol: Protocol = {
    id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480",
    recorded,
    topicId: "t1",
    sections: [{ sectionId: "psec:0192a642-817d-7a3e-a282-d7a282ebd481", title: unbroken(`${person} protocol`), elements: [] }],
  };
  const prop = (id: string, type: Prop_Type, description: string, paperId?: string) => ({
    id,
    recorded,
    authorId: "u1",
    content: { topicId: "t1", type, description, ...(paperId ? { subject: { paperId } } : {}) },
  });
  const vote = (userId: string, propId: string, position: Vote_Position) => ({
    recorded,
    content: { topicId: "t1", propId, userId, position, explanation: "", citations: [] },
  });
  const publication = (id: string) => ({
    id,
    recorded,
    identifiers: [],
    title: long(subject),
    journal: "",
    published: { year: "2021", month: "", day: "", season: "", medlineDate: "" },
    abstract: "",
    authors: [{ family: unbroken(person), given: "A", literal: "", orcid: "" }],
  });
  const papers = Array.from({ length: 200 }, (_, i) => ({
    id: `p${i}`,
    recorded,
    topicId: "t1",
    publicationId: `pub${i}`,
    authorId: "u1",
    publication: publication(`pub${i}`),
  }));
  const screening = [
    prop("sc0", Prop_Type.PaperScreen, "Meets the criteria.", "p0"),
    prop("sc1", Prop_Type.PaperScreen, "Meets the criteria.", "p1"),
    prop("sc2", Prop_Type.PaperScreen, "Meets the criteria.", "p2"),
  ];
  const props = [
    prop("q", Prop_Type.TopicQuestion, long(`Does ${subject} change?`)),
    prop("s1", Prop_Type.Statement, long("Statement one")),
    prop("s2", Prop_Type.Statement, unbroken("Statement two")),
    ...screening,
  ];
  const votes = [
    vote("u1", "sc0", Vote_Position.For),
    vote("u2", "sc0", Vote_Position.For),
    vote("u1", "sc1", Vote_Position.Against),
    vote("u2", "sc1", Vote_Position.Against),
    vote("u1", "s1", Vote_Position.For),
    vote("u2", "s1", Vote_Position.Against),
  ];
  const day = 24 * 60 * 60 * 1000;
  await respond("/topic/t1", topicRecord);
  await page.route(new RegExp(`${origin}${api}/topic/t1/prop(\\?.*)?$`), (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(items(route.request().url().includes(`type=${Prop_Type.PaperScreen}`) ? screening : route.request().url().includes("type=") ? [] : props)),
    })
  );
  await respond("/topic/t1/prop/*/vote", items(votes.filter((v) => v.content.propId === "q")));
  await page.route(new RegExp(`${origin}${api}/topic/t1/vote(\\?.*)?$`), (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(items(route.request().url().includes("userId=") ? [] : votes)) })
  );
  await respond("/topic/t1/member", items([{ id: "u1", joined: new Date(Date.now() - 400 * day).toISOString() }, { id: "u2", joined: new Date(Date.now() - 300 * day).toISOString() }]));
  await respond("/user/u1", { id: "u1", recorded, content: { name: long(person), email: "a@example.com", country: "US" } });
  await respond("/user/u2", { id: "u2", recorded, content: { name: unbroken(person), email: "b@example.com", country: "US" } });
  await respond("/topic/t1/protocol", protocol);
  await respond("/topic/t1/paper", items(papers));
  await respond("/topic/t1/run", items([{ id: "r1", recorded, userId: "u2", topicId: "t1", name: unbroken("run"), roles: [], papers: [], pins: [], frames: [], seal: {} }]));
  await respond("/topic/t1/question", items([
    { id: "eq1", topicId: "t1", text: long(`How is ${subject} measured?`), category: unbroken("group"), paperIds: ["p0", "p1"], methodologyId: "m1", holders: [{ userId: "u1", held: true, submitted: false }, { userId: "u2", held: true, submitted: true }] },
  ]));
  for (const read of ["result", "review-set"]) await respond(`/topic/t1/run/*/${read}*`, items([]));
}

for (const field of fields)
  for (const width of widths) {
    test(`the ${field.field} topic's dashboard keeps long text inside its columns at ${width}px`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await serve(page, new URL(baseURL!).origin, field);
      await page.goto("/topics/t1/topic-dashboard");
      const statements = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Consensus statements", level: 2 }) });
      await expect(statements.getByRole("link", { name: /Statement one/ })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Evidence questions", level: 2 })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(`^run`) })).toBeVisible();

      const widthsOf = () => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(await widthsOf()).toEqual({ scroll: width, client: width });

      // Each panel's own content stays inside the panel.
      const outside = await page.evaluate(() =>
        [...document.querySelectorAll("article")].flatMap((card) => {
          const box = card.getBoundingClientRect();
          return [...card.querySelectorAll("*")]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1);
            })
            .map((el) => `${card.querySelector("h2")?.textContent}: <${el.tagName.toLowerCase()}>`);
        })
      );
      expect(outside).toEqual([]);

      // A statement wraps and its bar fits its column.
      const bar = statements.getByRole("img").first();
      const column = await statements.getByRole("listitem").first().boundingBox();
      const barBox = await bar.boundingBox();
      expect(barBox!.x + barBox!.width).toBeLessThanOrEqual(column!.x + column!.width + 1);
      const link = await statements.getByRole("link", { name: /Statement one/ }).boundingBox();
      expect(link!.height).toBeGreaterThan(20);
    });
  }

test("a pipeline row with several small segments shows every segment at the narrowest card", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await serve(page, new URL(baseURL!).origin, fields[0]);
  await page.goto("/topics/t1/topic-dashboard");
  const row = page.getByRole("list", { name: "Where the papers stand" }).getByRole("listitem").filter({ hasText: "Title and abstract" });
  const segments = row.getByRole("link");
  await expect(segments).toHaveCount(3);
  const bar = (await segments.first().locator("..").boundingBox())!;
  for (const segment of await segments.all()) {
    const box = (await segment.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(8);
    expect(box.x).toBeGreaterThanOrEqual(bar.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(bar.x + bar.width + 1);
  }
});
