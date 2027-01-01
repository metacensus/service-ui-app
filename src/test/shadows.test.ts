import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as library from "@metacensus/library-ui";

const src = join(import.meta.dirname, "..");

/** Every non-test, non-declaration `.ts` and `.tsx` under `src`. */
const files = (readdirSync(src, { recursive: true, encoding: "utf8" }) as string[])
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith(".d.ts"))
  .map((file) => ({ file, text: readFileSync(join(src, file), "utf8") }));

/** Local components that shadow a library export and import none yet; each leaves this list when its call sites take the library's. */
const KNOWN = new Set(["components/ui/skeleton.tsx: Skeleton"]);

/** The library's components: its exports named like one, a capital then a lowercase letter, holding a function or an object (a memo or forwardRef component). */
const components = new Set(
  Object.entries(library)
    .filter(([name, value]) => /^[A-Z][a-z]/.test(name) && (typeof value === "function" || typeof value === "object"))
    .map(([name]) => name),
);

/** The library components a file exports under their own name: `export function X`, `export const X`, `export class X`, and `export { X }` or `export { Y as X }` with no `from`. */
export const shadowing = (text: string, names: ReadonlySet<string> = components) => {
  const declared = [...text.matchAll(/^export (?:default )?(?:async )?(?:function|const|class) (\w+)/gm)].map((m) => m[1]!);
  const listed = [...text.matchAll(/^export\s*\{([^}]*)\}(?!\s*from)/gm)].flatMap((m) =>
    m[1]!.split(",").map((part) => part.trim().split(/\s+as\s+/).pop()!.trim()),
  );
  return [...declared, ...listed].filter((name) => names.has(name));
};

/** Whether the file imports `name` from the library under its own name. */
export const imports = (text: string, name: string) =>
  [...text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"@metacensus\/library-ui"/g)].some((m) =>
    m[1]!.split(",").some((part) => part.trim().split(/\s+as\s+/)[0]!.trim() === name),
  );

describe("a component named as a library-ui export", () => {
  it("imports that export", () => {
    const unimported = files.flatMap(({ file, text }) => shadowing(text).filter((name) => !imports(text, name)).map((name) => `${file}: ${name}`)).filter((shadow) => !KNOWN.has(shadow));
    expect(unimported).toEqual([]);
  });

  it("is found by a declaration or a local export list, not a constant or a re-export", () => {
    const names = new Set(["Button", "Field"]);
    expect(shadowing("export function Button() {}\nexport const lower = 1;\nexport const DIAMOND = 1;", names)).toEqual(["Button"]);
    expect(shadowing("const Own = 1;\nexport { Own as Field, Other };", names)).toEqual(["Field"]);
    expect(shadowing('export { Button } from "./elsewhere";', names)).toEqual([]);
  });

  it("is satisfied by an import of the name, aliased or not", () => {
    expect(imports('import { Button, Field } from "@metacensus/library-ui";', "Button")).toBe(true);
    expect(imports('import { Button as Base } from "@metacensus/library-ui";', "Button")).toBe(true);
    expect(imports('import { Button as Base } from "@metacensus/library-ui";', "Base")).toBe(false);
    expect(imports('import { Field } from "@metacensus/library-ui";', "Button")).toBe(false);
  });

  it("does not count constants as components", () => {
    expect(components.has("DIAMOND")).toBe(false);
    expect(components.has("ForestPlot")).toBe(true);
  });
});
