// `scripts/browser-measure.mjs` maps `@playwright/test` to this file (browser/measure.tsconfig.json), so every spec
// records the V8 coverage of every Chromium page a spec opens and writes, per test, the source lines its scripts ran,
// read through each script's source map. A page's coverage is taken when its test ends and covers what ran since the
// last take, so a page a file shares across tests, and what sets it up, count for the test that ran next. A page that
// closes before its test ends is not counted. Without MEASURE_DIR the fixtures do nothing.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContext, CDPSession, Page } from "../node_modules/@playwright/test/index.js";
import type { test as typed } from "../node_modules/@playwright/test/index.js";
// The ESM entry carries no declarations, and the CJS one's exports are not named for ESM: types from one, values from the other.
// @ts-expect-error TS7016
import { test as untyped } from "../node_modules/@playwright/test/index.mjs";

// @ts-expect-error TS7016
export * from "../node_modules/@playwright/test/index.mjs";

const base = untyped as typeof typed;

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

type Mapped = { offsets: number[]; files: number[]; lines: number[]; names: string[] };

/** A source map's segments as the script offset each starts at and the source file and line it maps to. */
function decode(map: { mappings: string; sources: string[]; sourceRoot?: string }, script: string, mapUrl: string): Mapped {
  const starts = [0];
  for (let i = script.indexOf("\n"); i >= 0; i = script.indexOf("\n", i + 1)) starts.push(i + 1);
  const names = map.sources.map((source) => {
    const resolved = new URL((map.sourceRoot ?? "") + source, mapUrl);
    const name =
      resolved.protocol === "file:"
        ? path.relative(process.cwd(), resolved.pathname)
        : decodeURIComponent(resolved.pathname).replace(/^\//, "");
    // The path from the repository root; a dependency's, whatever pnpm's store names it, from its node_modules.
    return name
      .replace(/^.*node_modules\//, "node_modules/")
      .replace(process.cwd().slice(1) + "/", "");
  });
  const out: Mapped = { offsets: [], files: [], lines: [], names };
  const text = map.mappings;
  let i = 0;
  const next = () => {
    let value = 0;
    let shift = 0;
    let digit: number;
    do {
      digit = B64.indexOf(text[i++]!);
      value += (digit & 31) * 2 ** shift;
      shift += 5;
    } while (digit & 32);
    return value % 2 ? -(value - 1) / 2 : value / 2;
  };
  const more = () => i < text.length && text[i] !== "," && text[i] !== ";";
  let line = 0;
  let col = 0;
  let file = 0;
  let src = 0;
  while (i < text.length) {
    if (text[i] === ";") {
      line++;
      col = 0;
      i++;
    } else if (text[i] === ",") i++;
    else {
      col += next();
      if (more()) {
        file += next();
        src += next();
        next();
        if (more()) next();
        out.offsets.push((starts[line] ?? 0) + col);
        out.files.push(file);
        out.lines.push(src + 1);
      }
    }
  }
  return out;
}

const maps = new Map<string, Promise<(Mapped & { length: number }) | undefined>>();

function mapOf(url: string) {
  let found = maps.get(url);
  if (!found) {
    found = (async () => {
      const script = await (await fetch(url)).text();
      const ref = /\/\/# sourceMappingURL=(\S+)/.exec(script.slice(script.lastIndexOf("//# sourceMappingURL=")))?.[1];
      if (!ref) return undefined;
      const mapUrl = new URL(ref, url).href;
      const json = ref.startsWith("data:")
        ? Buffer.from(ref.slice(ref.indexOf(",") + 1), "base64").toString()
        : await (await fetch(mapUrl)).text();
      // A map URL that answers with a page, as a server"s fallback does, has no map.
      let parsed;
      try {
        parsed = JSON.parse(json);
      } catch (error) {
        if (error instanceof SyntaxError) return undefined;
        throw error;
      }
      return { ...decode(parsed, script, url), length: script.length };
    })();
    maps.set(url, found);
  }
  return found;
}

/** The `[first, last]` runs of the sorted lines. */
const runs = (lines: Iterable<number>) => {
  const out: [number, number][] = [];
  for (const line of [...lines].sort((a, b) => a - b)) {
    const last = out.at(-1);
    if (last && line <= last[1] + 1) last[1] = line;
    else out.push([line, line]);
  }
  return out;
};

const live = new Map<Page, Promise<CDPSession>>();
const tracked = new WeakSet<BrowserContext>();

function track(context: BrowserContext) {
  if (!process.env.MEASURE_DIR || tracked.has(context)) return context;
  tracked.add(context);
  const add = (page: Page) => {
    const session = (async () => {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
      return cdp;
    })();
    // A page that closes before its coverage starts has none to take.
    session.catch(() => {});
    live.set(page, session);
    page.on("close", () => live.delete(page));
  };
  context.pages().forEach(add);
  context.on("page", add);
  return context;
}

/** What each live page ran since its last take, as the lines of every source file. */
async function take() {
  const covered = new Map<string, Set<number>>();
  const unmapped = new Set<string>();
  for (const session of [...live.values()]) {
    const { result } = await session
      .then((cdp) => cdp.send("Profiler.takePreciseCoverage"))
      .catch(() => ({ result: [] }));
    for (const entry of result) {
      if (!/^https?:/.test(entry.url)) continue;
      const mapped = await mapOf(entry.url);
      if (!mapped) {
        unmapped.add(entry.url);
        continue;
      }
      // V8 lists a function's ranges outermost first and a nested range overrides what encloses it.
      const ran = new Uint8Array(mapped.length);
      const ranges = entry.functions.flatMap((fn) => fn.ranges);
      ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
      for (const range of ranges) ran.fill(range.count > 0 ? 1 : 0, range.startOffset, range.endOffset);
      mapped.offsets.forEach((offset, k) => {
        if (!ran[offset]) return;
        const name = mapped.names[mapped.files[k]!]!;
        if (!covered.has(name)) covered.set(name, new Set());
        covered.get(name)!.add(mapped.lines[k]!);
      });
    }
  }
  return { covered, unmapped: [...unmapped] };
}

export const test = base.extend<{ _measure: void }>({
  browser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => track(await newContext(options));
      await use(browser);
    },
    { scope: "worker" },
  ],
  context: async ({ context, browserName }, use) => {
    await use(browserName === "chromium" ? track(context) : context);
  },
  _measure: [
    async ({ context, browserName }, use, testInfo) => {
      await use();
      const dir = process.env.MEASURE_DIR;
      if (!dir || browserName !== "chromium") return;
      const { covered, unmapped } = await take();
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        path.join(dir, `${testInfo.testId}-${testInfo.retry}.json`),
        JSON.stringify({ files: Object.fromEntries([...covered].map(([name, lines]) => [name, runs(lines)])), unmapped }),
      );
    },
    { auto: true },
  ],
});
