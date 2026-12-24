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
  use: { baseURL },
  projects: [
    // Chromium alone has the virtual authenticator `sign-up.pw.ts` drives.
    {
      name: "light",
      use: { ...devices["Desktop Chrome"], colorScheme: "light" },
    },
    // Renders as light until the app has a dark theme. The passkey spec runs once in Chromium, in light.
    {
      name: "dark",
      testIgnore: "passkey.pw.ts",
      use: { ...devices["Desktop Chrome"], colorScheme: "dark" },
    },
    // The passkey spec also runs here, with no authenticator, as it does in light.
    { name: "firefox", testMatch: "passkey.pw.ts", use: devices["Desktop Firefox"] },
    // The vote dialog's spec runs here too: Safari's engine handles selection and pointer events its own way.
    { name: "webkit", testMatch: ["passkey.pw.ts", "consensus-statements.pw.ts"], use: devices["Desktop Safari"] },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npm run -s preview -- --port ${port} --strictPort`,
        url: baseURL,
      },
});
