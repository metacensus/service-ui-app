import {
  apiPrefix as api,
  Prop_Type,
  Vote_Position,
  type KeyList,
  type PropList,
  type UserList,
  type UserSigned,
  type VoteList,
} from "@metacensus/library-api";
import type { Page } from "@playwright/test";
import { signed, signer } from "../src/features/protection/fixtures";
import { axe, expect, settled, test } from "./app";

test.use({ signedIn: true });

const recorded = "2026-12-01T09:00:00Z";
const user = { name: "Grace Hopper", email: "", country: "US" };
const words = {
  signed: "Creatine improves short-term memory in adults.",
  tampered: "Creatine has no effect on memory.",
  unsigned: "Sleep consolidates memory.",
  question: "Does creatine improve memory?",
  admission: "Ada Byron screens papers.",
};
const statement = (description: string) => ({ topicId: "t1", type: Prop_Type.Statement, description });
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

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

  await expect(card(words.signed).getByRole("img", protectedBy)).toBeVisible();
  await expect(card(words.signed)).toContainText("by Grace Hopper");

  await card(words.signed).getByRole("button", { name: "View votes" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Grace Hopper")).toBeVisible();
  await expect(drawer.getByRole("img", protectedBy)).toBeVisible();
  await settled(page);
  expect((await axe(page).analyze()).violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  // Both checks above have answered, and the changed statement's ran over the same keys.
  await expect(card(words.tampered)).toBeVisible();
  await expect(card(words.tampered).getByRole("img", { name: /^Protected/ })).toHaveCount(0);
  await expect(card(words.unsigned).getByRole("img", { name: /^Protected/ })).toHaveCount(0);
  expect(keyReads()).toBe(1);
  expect((await axe(page).analyze()).violations).toEqual([]);
});

test("a question and a proposed admission show the key beside who made them", async ({ page, baseURL }) => {
  await serve(page, new URL(baseURL!).origin);
  await page.goto("/topics/t1/topic-details");
  const question = page.getByRole("definition").filter({ hasText: words.question });
  await expect(question.getByRole("img", protectedBy)).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);

  await page.goto("/topics/t1/topic-contributors");
  const admission = page.getByRole("row").filter({ hasText: words.admission });
  // The admission's title is Ada's, so the mark names its signer.
  await expect(admission.getByRole("gridcell", { name: "Grace Hopper Protected: signed by Grace Hopper" })).toBeVisible();
  expect((await axe(page).analyze()).violations).toEqual([]);
});
