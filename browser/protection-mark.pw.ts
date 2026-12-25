import { methodology } from "../src/features/analysis/model/fixtures";
import {
  apiPrefix as api,
  Prop_Type,
  Vote_Position,
  type KeyList,
  type Paper,
  type PropList,
  type PropSigned,
  type TopicSigned,
  type PublicationFile,
  type UserList,
  type UserSigned,
  type VoteList,
  PublicationVersion_Stage as Stage,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { sealed, signed, signer } from "../src/features/protection/fixtures";
import { axe, expect, settled, tagged, test } from "./app";

test.use({ signedIn: true });

const recorded = "2026-12-01T09:00:00Z";
const user = { name: "Grace Hopper", email: "", country: "US" };
const words = {
  signed: "Creatine improves short-term memory in adults.",
  tampered: "Creatine has no effect on memory.",
  unsigned: "Sleep consolidates memory.",
  question: "Does creatine improve memory?",
  admission: "Ada Byron screens papers.",
  screening: "The trial meets the topic's criteria.",
  guideline: "Adults may take creatine for memory.",
  file: "Rivera 2024.pdf",
  renamed: "Rivera 2024 final.pdf",
};
const statement = (description: string) => ({ topicId: "t1", type: Prop_Type.Statement, description });
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const noLedger = (page: Page, origin: string) =>
  page.route(`${origin}${api}/healthcheck`, (route) => route.fulfill(json({ status: "ok", ledger: false })));

/**
 * Serves a topic whose statements Grace signed in this test's Node, with the sign-up key the browser recovers from her
 * own record for the first two, the second changed after it was signed; a third unsigned; her question and her proposal
 * to admit Ada; and her vote on the first, signed with the key she enrolled after. Returns how many times the page read
 * her keys.
 */
async function serve(page: Page, origin: string) {
  const [signUp, enrolled] = await Promise.all([signer(), signer()]);
  const at = { origin };
  const grace: UserSigned = { id: "u2", recorded, ...(await signed(signUp, user, "metacensus.v1.User", at)) };
  const tampered = await signed(signUp, statement(words.tampered), "metacensus.v1.Prop", at);
  const props: PropList = {
    items: [
      { id: "s1", recorded, authorId: "u2", ...(await signed(signUp, statement(words.signed), "metacensus.v1.Prop", at)) },
      { id: "s2", recorded, authorId: "u2", ...tampered, content: statement(`${words.tampered} It cures forgetting.`) },
      { id: "s3", recorded, authorId: "u2", content: statement(words.unsigned) },
      {
        id: "q1",
        recorded,
        authorId: "u2",
        ...(await signed(signUp, { topicId: "t1", type: Prop_Type.TopicQuestion, description: words.question }, "metacensus.v1.Prop", at)),
      },
      {
        id: "a1",
        recorded,
        authorId: "u2",
        ...(await signed(
          enrolled,
          { topicId: "t1", type: Prop_Type.UserAdmit, description: words.admission, target: { userId: "u3" } },
          "metacensus.v1.Prop",
          at
        )),
      },
    ],
  };
  const vote = { topicId: "t1", propId: "s1", userId: "u2", position: Vote_Position.For, explanation: "Two trials agree.", citations: [] };
  const votes: VoteList = { items: [{ recorded, ...(await signed(enrolled, vote, "metacensus.v1.Vote", at)) }] };
  const keys: KeyList = { items: [{ id: "key:2", content: { publicKey: enrolled.publicKey, credentialId: "c", userId: "u2" } }] };
  const users: UserList = { items: [grace, { id: "u3", recorded, content: { name: "Ada Byron", email: "", country: "GB" } }] };

  let keyReads = 0;
  await noLedger(page, origin);
  await page.route(`${origin}${api}/topic/t1/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/protocol`, (route) => route.fulfill(json({ id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480", recorded, topicId: "t1", sections: [] })));
  await page.route(`${origin}${api}/topic/t1/prop`, (route) => route.fulfill(json(props)));
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) => route.fulfill(json(votes)));
  await page.route(`${origin}${api}/user`, (route) => route.fulfill(json(users)));
  await page.route(`${origin}${api}/user/u2`, (route) => route.fulfill(json(grace)));
  await page.route(`${origin}${api}/user/u2/key`, (route) => {
    keyReads += 1;
    return route.fulfill(json(keys));
  });
  return () => keyReads;
}

const protectedBy = { name: "Protected: signed by its author" };

test("a signature the browser verifies shows its key; a changed or unsigned statement shows none", async ({ page, baseURL }) => {
  const keyReads = await serve(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-consensus-statements");
  const card = (text: string) => page.getByRole("listitem").filter({ hasText: text });

  // The card holds the statement's mark, then the vote's in the members' reasons.
  await expect(card(words.signed).first().getByRole("img", protectedBy)).toHaveCount(2);
  await expect(card(words.signed).first()).toContainText("by Grace Hopper");

  // A non-member reads the members' reasons in the card itself.
  const reasons = card(words.signed).getByRole("list").filter({ hasText: "Two trials agree." });
  await expect(reasons.getByText("Grace Hopper")).toBeVisible();
  await expect(reasons.getByRole("img", protectedBy)).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  // Both checks above have answered, and the changed statement's ran over the same keys.
  await expect(card(words.tampered)).toBeVisible();
  await expect(card(words.tampered).getByRole("img", { name: /^Protected/ })).toHaveCount(0);
  await expect(card(words.unsigned).getByRole("img", { name: /^Protected/ })).toHaveCount(0);
  expect(keyReads()).toBe(1);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a question and a proposed admission show the key beside who made them", async ({ page, baseURL }) => {
  await serve(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-dashboard");
  const question = page.locator("p").filter({ hasText: words.question });
  await expect(question.getByRole("img", protectedBy)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.goto("/topics/t1/topic-contributors");
  const admission = page.getByRole("row").filter({ hasText: words.admission });
  // The admission's title is Ada's, so the mark names its signer.
  await expect(admission.getByRole("gridcell", { name: `${tagged("u2", "Grace Hopper")} Protected: signed by ${tagged("u2", "Grace Hopper")}` })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a topic's name shows the key in the list and the header once its signature verifies", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const signUp = await signer();
  const grace: UserSigned = { id: "u2", recorded, ...(await signed(signUp, user, "metacensus.v1.User", { origin })) };
  const topic: TopicSigned = {
    id: "t1",
    recorded,
    authorId: "u2",
    ...(await signed(signUp, { name: "Creatine and memory", description: "Does it help?" }, "metacensus.v1.Topic", { origin })),
  };
  await noLedger(page, origin);
  await page.route(`${origin}${api}/topic/t1/**`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/protocol`, (route) => route.fulfill(json({ id: "prtc:0192a642-817d-7a3e-a282-d7a282ebd480", recorded, topicId: "t1", sections: [] })));
  await page.route(`${origin}${api}/topic/t1`, (route) => route.fulfill(json(topic)));
  await page.route(new RegExp(`${origin}${api}/topic(\\?.*)?$`), (route) => route.fulfill(json({ items: [topic] })));
  await page.route(`${origin}${api}/topic/t1/prop*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/user`, (route) => route.fulfill(json({ items: [grace] })));
  await page.route(`${origin}${api}/user/u2`, (route) => route.fulfill(json(grace)));
  await page.route(`${origin}${api}/user/u2/key`, (route) => route.fulfill(json({ items: [] })));

  await page.goto("/topics");
  const row = page.getByRole("row").filter({ hasText: "Creatine and memory" });
  await expect(row.getByRole("img", protectedBy)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.goto("/topics/t1/topic-dashboard");
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: "Creatine and memory" }).getByRole("img", protectedBy)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});

/**
 * Serves a paper whose screening and the topic's guideline statement Grace signed in this test's Node, and whose two
 * files the organization sealed in it; one file was renamed after it was sealed.
 */
async function servePaper(page: Page, origin: string) {
  const [signUp, org] = await Promise.all([signer(), signer()]);
  const at = { origin };
  const grace: UserSigned = { id: "u2", recorded, ...(await signed(signUp, user, "metacensus.v1.User", at)) };
  const prop = async (id: string, content: PropSigned["content"]): Promise<PropSigned> => ({
    id,
    recorded,
    authorId: "u2",
    ...(await signed(signUp, content, "metacensus.v1.Prop", at)),
  });
  const screening = await prop("sc1", { topicId: "t1", type: Prop_Type.PaperScreen, description: words.screening, subject: { paperId: "p1" } });
  const guideline = await prop("g1", {
    topicId: "t1",
    type: Prop_Type.GuidelineStatement,
    description: words.guideline,
    guideline: { level: "High", strength: "", questionIds: ["q1"], reason: "", publishedLevel: "" },
  });
  const file = (id: string, sha256: string): Promise<PublicationFile> =>
    sealed(org, { id, recorded, authorId: "u2", publicationVersionId: "v1", sha256, name: words.file }, "metacensus.v1.PublicationFile");
  const kept = await file("f1", "ab".repeat(32));
  const renamed = await file("f2", "cd".repeat(32));
  const paper: Paper = {
    id: "p1",
    recorded,
    topicId: "t1", publicationId: "pub1", authorId: "u1",
    publication: { id: "pub1", recorded, identifiers: [], title: "Creatine and memory", journal: "", published: { year: "", month: "", day: "", season: "", medlineDate: "" }, abstract: "", authors: [] },
  };
  const version = { id: "v1", publicationId: "pub1", stage: Stage.VersionOfRecord, identifiers: [], published: "2024" };
  const users: UserList = { items: [grace, { id: "u1", recorded, content: { name: "Test User", email: "", country: "US" } }] };

  await noLedger(page, origin);
  await page.route(`${origin}${api}/topic/t1/prop*`, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const items = query.get("paperId") === "p1" || query.get("type") === Prop_Type.PaperScreen
      ? [screening]
      : query.get("type") === Prop_Type.GuidelineStatement
        ? [guideline]
        : [];
    return route.fulfill(json({ items }));
  });
  await page.route(`${origin}${api}/topic/t1/vote*`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/member`, (route) => route.fulfill(json({ items: [{ id: "u1" }, { id: "u2" }] })));
  await page.route(`${origin}${api}/topic/t1/question`, (route) =>
    route.fulfill(json({ items: [{ id: "q1", topicId: "t1", methodologyId: "m1", text: "Is it stated?", category: "Alpha", paperIds: [], holders: [] }] }))
  );
  await page.route(`${origin}${api}/methodology/*`, (route) =>
    route.fulfill(json({ ...methodology, id: "m1" }))
  );
  await page.route(`${origin}${api}/topic/t1/question/q1/grade`, (route) => route.fulfill(json({ items: [] })));
  await page.route(`${origin}${api}/topic/t1/paper`, (route) => route.fulfill(json({ items: [paper] })));
  await page.route(`${origin}${api}/topic/t1/paper/p1`, (route) => route.fulfill(json(paper)));
  await page.route(`${origin}${api}/publication/pub1/version`, (route) => route.fulfill(json({ items: [version] })));
  await page.route(`${origin}${api}/publication/pub1/file`, (route) =>
    route.fulfill(json({ items: [kept, { ...renamed, name: words.renamed }] }))
  );
  await page.route(`${origin}${api}/institution/key`, (route) => route.fulfill(json({ items: [{ keyId: org.keyId, publicKey: org.publicKey }] })));
  await page.route(`${origin}${api}/user`, (route) => route.fulfill(json(users)));
  await page.route(`${origin}${api}/user/u1`, (route) => route.fulfill(json(users.items[1])));
  await page.route(`${origin}${api}/user/u2`, (route) => route.fulfill(json(grace)));
  await page.route(`${origin}${api}/user/u2/key`, (route) => route.fulfill(json({ items: [] })));
}

test("a screening, a guideline statement and a paper's file show the key their signer earned, a file's the organization's", async ({ page, baseURL }) => {
  await servePaper(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-papers");
  await page.getByRole("link", { name: /^Screen n\.d\.\sCreatine and memory$/ }).click();
  const screening = page.getByRole("region", { name: "Screening" });
  await expect(screening.getByText(words.screening)).toBeVisible();
  await expect(screening.getByRole("img", protectedBy)).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.goto("/topics/t1/topic-analysis");
  await expect(page.getByRole("heading", { name: words.guideline }).getByRole("img", protectedBy)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.goto("/topics/t1/topic-papers/p1");
  const file = (name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) });
  await expect(file(words.file).getByRole("img", { name: "Protected: signed by an organization" })).toBeVisible();
  await expect(file(words.file)).toContainText("Grace Hopper");
  // A failed check draws nothing, and nothing signals that it has finished; the unit tests hold that a renamed file
  // never verifies.
  await expect(file(words.renamed)).toBeVisible();
  await expect(file(words.renamed).getByRole("img", { name: /^Protected/ })).toHaveCount(0);
  expect((await axe(page).analyze()).violations).toEqual([]);
});
