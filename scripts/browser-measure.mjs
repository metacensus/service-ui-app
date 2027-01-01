// Measures the browser suite: builds the app with source maps, runs `playwright test` with the JSON reporter and
// Chromium's V8 coverage mapped to source lines (browser/measure-test.ts), and writes one JSON to `--out`
// (default test-results/browser-measure.json): per test its project, file, title, ms, retries, status, the lines no other test runs (`unique`) and the
// source lines it ran per file, the totals, and a table per source file.
//
// The baseline is the number of distinct source lines of the repository's own files, no dependency's, that the whole
// chromium suite runs (scripts/browser-measure.baseline.json). `retained` is a run's lines over the baseline: a cut
// keeps its coverage while it stays near 1, and 0.9 is the least the cuts may keep.
//
// Coverage is keyed by Playwright's test id, so the script measures one project: run it with the default `--project chromium`.
// A page's coverage is taken once, when its test ends: a cross-document navigation or a process swap can drop lines run
// before it, and a worker's lines are not counted.
//
//   node scripts/browser-measure.mjs [--out FILE] [--no-build] [playwright test arguments, default --project chromium]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name, width) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : (args.splice(i, width)[width - 1] ?? true);
};
const out = flag("--out", 2) ?? "test-results/browser-measure.json";
const build = flag("--no-build", 1) === undefined;
const playwrightArgs = args.some((arg) => arg.startsWith("--project")) ? args : ["--project", "chromium", ...args];

const run = (command, commandArgs, env = {}) => {
  const { status } = spawnSync(command, commandArgs, { stdio: "inherit", env: { ...process.env, ...env } });
  return status;
};

// A port of its own, so a server already on the suite's default does not stop the run.
const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const work = mkdtempSync(path.join(tmpdir(), "browser-measure-"));
const report = path.join(work, "report.json");
const lines = path.join(work, "lines");
if (build && run("pnpm", ["-s", "exec", "vite", "build", "--sourcemap"]) !== 0) process.exit(1);
const started = Date.now();
run("pnpm", ["-s", "exec", "playwright", "test", "-c", "browser/measure.config.ts", ...playwrightArgs], {
  MEASURE_DIR: lines,
  MEASURE_REPORT: report,
  MEASURE_PORT: String(port),
});
const wallMs = Date.now() - started;

const specs = (suite, file = "") =>
  (suite.specs ?? []).map((spec) => ({ file: spec.file ?? file, spec })).concat(
    (suite.suites ?? []).flatMap((child) => specs(child, suite.file ?? file)),
  );
const tests = [];
for (const suite of JSON.parse(readFileSync(report, "utf8")).suites) {
  for (const { file, spec } of specs(suite)) {
    for (const t of spec.tests) {
      const last = t.results.at(-1) ?? { retry: 0 };
      const covered = {};
      // A test of another engine, or one that ended before its page opened, has no coverage file.
      const taken = path.join(lines, `${spec.id}-${last.retry}.json`);
      if (existsSync(taken)) Object.assign(covered, JSON.parse(readFileSync(taken, "utf8")).files);
      tests.push({
        project: t.projectName,
        file,
        title: spec.title,
        ms: t.results.reduce((sum, result) => sum + result.duration, 0),
        retries: t.results.length - 1,
        status: t.status,
        covered,
      });
    }
  }
}

const own = (name) => !name.includes("node_modules/");
// How many tests run each line of the repository's own source: a line of one is that test's alone.
const owners = new Map();
const union = {};
const touched = {};
for (const t of tests) {
  for (const [name, runs] of Object.entries(t.covered)) {
    const set = (union[name] ??= new Set());
    for (const [a, b] of runs) for (let n = a; n <= b; n++) {
      set.add(n);
      if (own(name)) owners.set(`${name}:${n}`, (owners.get(`${name}:${n}`) ?? 0) + 1);
    };
    touched[name] = (touched[name] ?? 0) + 1;
  }
}
const alone = (t) => {
  let n = 0;
  for (const [name, runs] of Object.entries(t.covered))
    if (own(name))
      for (const [a, b] of runs)
        for (let line = a; line <= b; line++)
          if (owners.get(`${name}:${line}`) === 1) n++;
  return n;
};
const count = (runs) => runs.reduce((sum, [a, b]) => sum + b - a + 1, 0);
const files = Object.entries(union)
  .map(([name, set]) => ({ file: name, lines: set.size, tests: touched[name] }))
  .sort((a, b) => b.lines - a.lines);
const coveredLines = files.reduce((sum, f) => sum + f.lines, 0);
const baseline = JSON.parse(readFileSync(new URL("browser-measure.baseline.json", import.meta.url), "utf8")).coveredLines;
const coveredLinesOwn = files.filter((f) => own(f.file)).reduce((sum, f) => sum + f.lines, 0);
const totals = {
  tests: tests.length,
  failed: tests.filter((t) => t.status === "unexpected").length,
  flaky: tests.filter((t) => t.status === "flaky").length,
  skipped: tests.filter((t) => t.status === "skipped").length,
  testMs: tests.reduce((sum, t) => sum + t.ms, 0),
  wallMs,
  coveredFiles: files.length,
  coveredLines,
  coveredLinesOwn,
  baseline,
  retained: coveredLinesOwn / baseline,
};
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(
  out,
  JSON.stringify({
    totals,
    files,
    tests: tests.map((t) => ({
      ...t,
      unique: alone(t),
      covered: Object.fromEntries(Object.entries(t.covered).map(([n, r]) => [n, count(r)])),
    })),
  }),
);
rmSync(work, { recursive: true });
process.stdout.write(`${JSON.stringify(totals, null, 2)}\n`);
