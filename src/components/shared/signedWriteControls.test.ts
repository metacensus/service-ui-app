import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(import.meta.dirname, "../..");

/** Every `.tsx` under `src` but tests and `SignedWrite.tsx`, which defines `SignPrompt`. */
const sources = (readdirSync(src, { recursive: true, encoding: "utf8" }) as string[])
  .filter((file) => file.endsWith(".tsx") && !/\.test\.tsx$/.test(file) && !file.endsWith("SignedWrite.tsx"))
  .map((file) => ({ file: relative(src, join(src, file)), text: readFileSync(join(src, file), "utf8") }));

/** Every non-test `.ts` and `.tsx` under `src`, `SignedWrite.tsx` too, with comments left out. */
const everything = (readdirSync(src, { recursive: true, encoding: "utf8" }) as string[])
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith(".d.ts"))
  .map((file) => ({
    file: relative(src, join(src, file)),
    text: readFileSync(join(src, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$|\s\/\/ .*$/gm, ""),
  }));

/** The argument text of each call of `name` in `text`, its parentheses balanced. */
function calls(text: string, name: string): string[] {
  const found: string[] = [];
  for (const { index } of text.matchAll(new RegExp(`\\b${name}\\(`, "g"))) {
    let depth = 0;
    let end = index + name.length;
    do {
      if (text[end] === "(") depth++;
      else if (text[end] === ")") depth--;
      end++;
    } while (depth > 0 && end < text.length);
    found.push(text.slice(index, end));
  }
  return found;
}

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
const marked = (tag: string) => /\.\.\.signsProps\(/.test(tag);

describe("signed write controls", () => {
  it("mark with signsProps exactly the buttons useCanSign holds, so an unsigned write's button carries no key", () => {
    const wrong = sources.flatMap(({ file, text }) =>
      buttons(text)
        .filter((tag) => gated(tag) !== marked(tag))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, " ")}`)
    );
    expect(wrong, "a Button disabled by canSign spreads signsProps, and only such a Button does").toEqual([]);
  });

  it("give each signing button signsProps with no onClick of its own, so without the key it stays focusable and says why", () => {
    const bare = sources.flatMap(({ file, text }) =>
      buttons(text)
        .filter((tag) => marked(tag) && /\sonClick=/.test(tag))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, " ")}`)
    );
    expect(bare, "a Button spreading signsProps(canSign, onPress?) sets no onClick of its own").toEqual([]);
  });

  it("each mark a signing button wherever they render SignPrompt", () => {
    const unmarked = sources
      .filter(({ text }) => /<SignPrompt\b/.test(text) && !buttons(text).some(marked))
      .map(({ file }) => file);
    expect(unmarked, "render <SignPrompt> with no Button spreading signsProps").toEqual([]);
  });

  it("each name the record they sign wherever they render SignPrompt", () => {
    const unnamed = sources
      .filter(({ text }) => /<SignPrompt\b(?![^>]*\bsigning=)/.test(text))
      .map(({ file }) => file);
    expect(unnamed, "render <SignPrompt> without signing=: name the record its prompt signs").toEqual([]);
  });

  it("decide a button's badges in SignedWrite alone: badgesOf for the member's signatures, sealedBadges for a press MetaCensus seals", () => {
    const wrong = sources.flatMap(({ file, text }) =>
      buttons(text)
        .filter((tag) => /\sbadges=/.test(tag) && !/\sbadges=\{(badgesOf\([A-Z_\d]+\)|[^}]*\bsealedBadges\b[^}]*)\}/.test(tag))
        .map((tag) => `${file}: ${tag.replace(/\s+/g, " ")}`)
    );
    expect(wrong, "a Button with its own badges takes badgesOf(<signatures>), a number or a named count, or sealedBadges").toEqual([]);
    const kinds = sources.filter(({ text }) => /["'](user-signature|org-signature|org-seal|hash-chain)["']/.test(text)).map(({ file }) => file);
    expect(kinds, "no member's press makes a hash chain, and the badge kinds are named in SignedWrite.tsx alone").toEqual([]);
  });

  it("leave no prop of the library's old signs mark, in a tag, a spread or what signsProps returns", () => {
    const old = everything
      .filter(
        ({ text }) =>
          /\bsignsLabel\b/.test(text) ||
          // `signs` as a JSX attribute, an object key, a shorthand or a string key.
          /(^|[\s{,])["']?signs["']?\s*(:|=(?!=)|[,}])/m.test(text) ||
          buttons(text).some((tag) => /\ssigns(?=[\s=>/])/.test(tag))
      )
      .map(({ file }) => file);
    expect(old, "signs and signsLabel are badges and badgesLabel, and the old ones are silently ignored").toEqual([]);
  });

  it("give a button the asks its line has, so the badges and the line count alike", () => {
    const apart = sources
      .filter(({ text }) => /<SignPrompt\b[^>]*\basks=/.test(text))
      .flatMap(({ file, text }) =>
        calls(text, "signsProps")
          .filter((call) => !/\basks\b/.test(call))
          .map((call) => `${file}: ${call.replace(/\s+/g, " ")}`)
      );
    expect(apart, "a file giving <SignPrompt> asks gives every signsProps call the same asks").toEqual([]);
  });
});
