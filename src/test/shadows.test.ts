import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as library from "@metacensus/library-ui";

const src = join(import.meta.dirname, "..");

/** Every non-test, non-declaration `.ts` and `.tsx` under `src`. */
const files = (readdirSync(src, { recursive: true, encoding: "utf8" }) as string[])
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.endsWith(".d.ts"))
  .map((file) => ({ file, text: readFileSync(join(src, file), "utf8") }));

const names = new Set(Object.keys(library));

/** The components a file declares and exports, as `export function X`, `export const X` or `export class X`, by a name the library exports. */
const shadowing = (text: string) =>
  [...text.matchAll(/^export (?:default )?(?:async )?(?:function|const|class) ([A-Z]\w*)/gm)].map((m) => m[1]!).filter((name) => names.has(name));

/** Whether the file imports `name` from the library, as itself. */
const imports = (text: string, name: string) =>
  [...text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"@metacensus\/library-ui"/g)].some((m) =>
    m[1]!.split(",").some((part) => part.trim() === name),
  );

describe("a component named as a library-ui export", () => {
  it("imports that export", () => {
    const unimported = files.flatMap(({ file, text }) => shadowing(text).filter((name) => !imports(text, name)).map((name) => `${file}: ${name}`));
    expect(unimported).toEqual([]);
  });

  it("is found in a file that exports one", () => {
    expect(shadowing("export function Button() {}\nexport const lower = 1;")).toEqual(["Button"]);
    expect(imports('import { Button, Field } from "@metacensus/library-ui";', "Button")).toBe(true);
    expect(imports('import { Field } from "@metacensus/library-ui";', "Button")).toBe(false);
  });
});
