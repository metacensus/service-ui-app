import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

// A worker thread reads its zone once at start, so the host's zone is set by the formatters' default `timeZone`.
const load = async (tz: string) => {
  const Real = Intl.DateTimeFormat;
  vi.stubGlobal(
    "Intl",
    Object.create(Intl, {
      DateTimeFormat: {
        value: function (locale?: string, options?: Intl.DateTimeFormatOptions) {
          return new Real(locale, { timeZone: tz, ...options });
        },
      },
    }),
  );
  vi.resetModules();
  return import("./date");
};

describe("date", () => {
  it("shows a moment on the local day, not the UTC one", async () => {
    const { formatDate } = await load("America/Denver");
    expect(formatDate("2026-12-14T03:00:00Z")).toContain("13");
    expect(formatDate("2026-12-14T03:00:00Z")).not.toContain("14");
  });

  it("adds the local time", async () => {
    const { formatDateTime } = await load("America/Denver");
    expect(formatDateTime("2026-12-14T03:35:00Z")).toContain("8:35");
  });
});
