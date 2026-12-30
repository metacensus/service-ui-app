import base from "./playwright.config";

// The config `scripts/browser-measure.mjs` runs: the suite's own, its specs on the fixtures of `measure-test.ts`, served
// on MEASURE_PORT, its results in the JSON report at MEASURE_REPORT.
const port = Number(process.env.MEASURE_PORT);

export default {
  ...base,
  // A test that fails under the measuring machine's load passes on its retry, whose lines count.
  retries: 2,
  tsconfig: "./measure.tsconfig.json",
  reporter: [["json", { outputFile: process.env.MEASURE_REPORT }]],
  use: { ...base.use, baseURL: `http://localhost:${port}` },
  webServer: { command: `pnpm -s preview --port ${port} --strictPort`, url: `http://localhost:${port}` },
} as typeof base;
