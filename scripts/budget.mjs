// Holds the entry and each chunk a route loads on demand to its gzip kB in budget.json, read from the build's manifest.
//
// A key names a manifest entry: `index.html`, the entry every page loads; the module a route imports; a dependency's
// module by its path inside the package; or, where several routes' modules share one chunk, that chunk's name after
// `_`. Its size is the gzip of the JavaScript and CSS it adds to what the entry already loads. The check fails when a
// size outgrows its budget, when the build and budget.json disagree on the keys, and when two shared chunks resolve
// to the same `_` key. Regrouping routes renames a shared chunk's key, and the check then prints the line to add.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const dist = "dist";
const manifest = JSON.parse(readFileSync(`${dist}/.vite/manifest.json`, "utf8"));
const budget = JSON.parse(readFileSync("budget.json", "utf8"));

// The manifest keys a key loads before it runs: itself and its static imports, transitively.
const closure = (key, seen = new Set()) => {
  if (seen.has(key)) return seen;
  seen.add(key);
  for (const next of manifest[key].imports ?? []) closure(next, seen);
  return seen;
};

const gzipKB = (file) => gzipSync(readFileSync(`${dist}/${file}`), { level: 9 }).length / 1000;

const files = (keys) =>
  new Set([...keys].flatMap((key) => [manifest[key].file, ...(manifest[key].css ?? [])]));

// A shared chunk's key carries its hash and a dependency's the store path naming its version: neither survives a
// change, so each is named by what does.
const name = (key) =>
  key.startsWith("_") ? `_${manifest[key].name}` : key.replace(/^node_modules\/\.pnpm\/[^/]+\/node_modules\//, "");

const entry = Object.keys(manifest).find((key) => manifest[key].isEntry);
const entryFiles = files(closure(entry));
const routes = [...new Set(Object.values(manifest).flatMap((chunk) => chunk.dynamicImports ?? []))];

const loaded = [entry, ...routes];
const measured = Object.fromEntries(
  loaded.map((key) => {
    const own = key === entry ? entryFiles : [...files(closure(key))].filter((file) => !entryFiles.has(file));
    return [name(key), [...own].reduce((sum, file) => sum + gzipKB(file), 0)];
  }),
);

const failures = [];
for (const key of new Set(loaded.map(name)))
  if (key.startsWith("_") && loaded.filter((chunk) => name(chunk) === key).length > 1)
    failures.push(`${key} names more than one shared chunk: give its modules distinct names`);
for (const [key, kB] of Object.entries(measured)) {
  const limit = budget[key];
  const verdict = limit === undefined ? "no budget" : kB > limit ? "over" : "ok";
  console.log(`${verdict.padEnd(9)} ${kB.toFixed(1).padStart(7)} / ${String(limit ?? "-").padStart(4)} kB  ${key}`);
  if (limit === undefined)
    failures.push(`${key} has no budget: add "${key}": ${Math.ceil(kB / 10) * 10} to budget.json`);
  else if (kB > limit) failures.push(`${key} is ${kB.toFixed(1)} kB, over its ${limit} kB budget`);
}
for (const key of Object.keys(budget))
  if (!(key in measured)) failures.push(`${key} is in budget.json but the build loads no such chunk: remove it`);

if (failures.length > 0) {
  console.error(`\n${failures.join("\n")}`);
  process.exit(1);
}
