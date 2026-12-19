import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(import.meta.dirname, "../..");

/** Every `.tsx` under `src` but tests and `SignedWrite.tsx`, which defines `SignPrompt`. */
const sources = (readdirSync(src, { recursive: true, encoding: "utf8" }) as string[])
  .filter((file) => file.endsWith(".tsx") && !/\.test\.tsx$/.test(file) && !file.endsWith("SignedWrite.tsx"))
  .map((file) => ({ file: relative(src, join(src, file)), text: readFileSync(join(src, file), "utf8") }));

/** Each `<Button …>` opening tag in `text`, its attributes' braces balanced. */
function buttons(text: string): string[] {
  const tags: string[] = [];
  for (const { index } of text.matchAll(/<Button[\s>]/g)) {
    let depth = 0;
    let end = index + "<Button".length;
    for (; depth > 0 || text[end] !== ">"; end++) {
      if (text[end] === "{") depth++;
      else if (text[end] === "}") depth--;
    }
    tags.push(text.slice(index, end + 1));
  }
  return tags;
}

// A signed write's button is the one useCanSign holds, through signsProps; the signed writes
// themselves are passkeySigningRule.test.ts's to hold.
const gated = (tag: string) => /\bcanSign\b/.test(tag);
const marked = (tag: string) => /\sbadges=\{\["user-signature"\]\}/.test(tag);

describe("signed write controls", () => {
  it("badge with a user signature exactly the buttons useCanSign holds, so an unsigned write's button carries no key", () => {
    const wrong = sources.flatMap(({ file, text }) =>
      buttons(text)
        .filter((tag) => gated(tag) !== marked(tag))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, " ")}`)
    );
    expect(wrong, "a Button disabled by canSign takes the user-signature badge, and only such a Button does").toEqual([]);
  });

  it("give each signing button signsProps, so without the key it stays focusable and says why", () => {
    const bare = sources.flatMap(({ file, text }) =>
      buttons(text)
        .filter((tag) => marked(tag) && !(/\.\.\.signsProps\(/.test(tag) && !/\sonClick=/.test(tag)))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, " ")}`)
    );
    expect(bare, "a Button with the user-signature badge spreads {...signsProps(canSign, onPress?)} and sets no onClick of its own").toEqual([]);
  });

  it("each mark a signing button wherever they render SignPrompt", () => {
    const unmarked = sources
      .filter(({ text }) => /<SignPrompt\b/.test(text) && !buttons(text).some(marked))
      .map(({ file }) => file);
    expect(unmarked, "render <SignPrompt> with no Button carrying the user-signature badge").toEqual([]);
  });

  it("each name the record they sign wherever they render SignPrompt", () => {
    const unnamed = sources
      .filter(({ text }) => /<SignPrompt\b(?![^>]*\bsigning=)/.test(text))
      .map(({ file }) => file);
    expect(unnamed, "render <SignPrompt> without signing=: name the record its prompt signs").toEqual([]);
  });
});
