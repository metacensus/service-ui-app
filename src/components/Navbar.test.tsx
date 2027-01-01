import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { apiClient } from "@/lib/apiClient";
import { reportFailure } from "@/lib/failure";
import { del } from "@/lib/indexdb";
import queryClient from "@/lib/queryClient";
import { keyWarningOpen, openKeyWarning } from "@/lib/session";
import { APP_LINKS, logOut } from "./Navbar";

vi.mock("@/lib/failure", async (original) => ({ ...(await original<typeof import("@/lib/failure")>()), reportFailure: vi.fn() }));
vi.mock("@/lib/indexdb", () => ({ del: vi.fn() }));

const show = vi.fn();
const toast = { show, dismiss: vi.fn(), promise: vi.fn() };
const shown = () => show.mock.calls.map(([arg]) => arg);
const tryAgain = (n: number) => shown()[n].action.onAction();

describe("logOut", () => {
  const toLogIn = vi.fn();
  let logout: MockInstance<typeof apiClient.logout>;
  let clear: MockInstance<typeof queryClient.clear>;

  beforeEach(() => {
    logout = vi.spyOn(apiClient, "logout");
    clear = vi.spyOn(queryClient, "clear").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  const expectSignedIn = () => {
    expect(clear).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
    expect(toLogIn).not.toHaveBeenCalled();
  };

  it("offers a retry and keeps local state when the server refuses", async () => {
    logout.mockRejectedValueOnce(new Error("refused"));
    await logOut(toLogIn, toast);
    expect(show).toHaveBeenCalledTimes(1);
    expect(shown()[0]).toMatchObject({
      tone: "problem",
      title: "Failed to log out.",
      body: "You are still signed in. Try again in a moment.",
    });
    expect(shown()[0].action.label).toBe("Try again");
    expectSignedIn();
  });

  it.each([
    [
      "deleting the recent topics",
      new Error("idb failed"),
      (error: Error) => vi.mocked(del).mockRejectedValueOnce(error),
    ],
    [
      "clearing the query cache",
      new Error("clear failed"),
      (error: Error) =>
        clear.mockImplementationOnce(() => {
          throw error;
        }),
    ],
  ])(
    "goes to log-in when local clear fails after an accepted logout: %s",
    async (_name, error, fail) => {
      logout.mockResolvedValueOnce({});
      fail(error);
      await expect(logOut(toLogIn, toast)).resolves.toBeUndefined();
      expect(clear).toHaveBeenCalledTimes(1);
      expect(del).toHaveBeenCalledWith("recentlyViewedTopics");
      expect(reportFailure).toHaveBeenCalledWith(error, expect.stringContaining("failed"));
      expect(toLogIn).toHaveBeenCalledTimes(1);
      expect(show).not.toHaveBeenCalled();
    },
  );

  it("closes the one-key warning an accepted logout's next log-in opens again, and keeps it when the server refuses", async () => {
    const items = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    });
    openKeyWarning();
    logout.mockRejectedValueOnce(new Error("refused"));
    await logOut(toLogIn, toast);
    expect(keyWarningOpen()).toBe(true);

    logout.mockResolvedValueOnce({});
    await logOut(toLogIn, toast);
    expect(keyWarningOpen()).toBe(false);
  });

  it("goes to log-in when Try again is accepted", async () => {
    logout.mockRejectedValueOnce(new Error("refused")).mockResolvedValueOnce({});
    await logOut(toLogIn, toast);
    tryAgain(0);
    await vi.waitFor(() => expect(toLogIn).toHaveBeenCalledTimes(1));
    expect(logout).toHaveBeenCalledTimes(2);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith("recentlyViewedTopics");
  });

  it("shows the toast again when Try again is refused", async () => {
    logout.mockRejectedValue(new Error("refused"));
    await logOut(toLogIn, toast);
    tryAgain(0);
    await vi.waitFor(() => expect(show).toHaveBeenCalledTimes(2));
    expect(shown()[1]).toMatchObject({ title: "Failed to log out." });
    expect(shown()[1].action.label).toBe("Try again");
    expectSignedIn();
  });

  it("clears and goes to log-in without a toast when accepted first time", async () => {
    logout.mockResolvedValueOnce({});
    await logOut(toLogIn, toast);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith("recentlyViewedTopics");
    expect(toLogIn).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
  });
});

describe("APP_LINKS", () => {
  it("has no global Contributors entry", () => {
    expect(APP_LINKS.map((link) => link.label)).toEqual(["Dashboard", "Topics"]);
  });
});
