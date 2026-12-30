import { defineConfig, devices } from "@playwright/test";

// The specs import app modules outside Vite, which defines this for the app;
// a spec that reaches src/features/pdf-reader reads it, and never serves it.
Object.assign(globalThis, { __PDFJS_VERSION__: "spec" });

const port = 4173;
const baseURL = process.env.BASE_URL ?? `http://localhost:${port}`;

export default defineConfig({
  // Vitest collects `*.spec.ts`, so the browser specs are `*.pw.ts`.
  testMatch: "*.pw.ts",
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  // A page that renders in a second on a desktop takes several on the cluster runner (2 CPUs shared by two workers and the server).
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  use: { baseURL },
  projects: [
    // Chromium alone has the virtual authenticator `sign-up.pw.ts` drives.
    // Walks that do not depend on colour run in light only: `axe` checks both schemes.
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], colorScheme: "light" },
    },
    // The passkey spec also runs here, with no authenticator, as it does in `chromium`.
    { name: "firefox", testMatch: "passkey.pw.ts", use: devices["Desktop Firefox"] },
    // The vote dialog's spec runs here too: Safari's engine handles selection and pointer events its own way.
    { name: "webkit", testMatch: ["passkey.pw.ts", "consensus-statements.pw.ts"], use: devices["Desktop Safari"] },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `pnpm -s preview --port ${port} --strictPort`,
        url: baseURL,
      },
});
