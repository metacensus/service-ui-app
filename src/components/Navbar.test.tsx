import type { ReactElement } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { toast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/apiClient";
import { del } from "@/lib/indexdb";
import queryClient from "@/lib/queryClient";
import { logOut } from "./Navbar";

vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/indexdb", () => ({ del: vi.fn() }));

const toastCalls = () => vi.mocked(toast).mock.calls.map(([arg]) => arg);
const action = (n: number) =>
  toastCalls()[n].action as unknown as ReactElement<{
    altText: string;
    onClick: () => void;
  }>;
const tryAgain = (n: number) => action(n).props.onClick();

describe("logOut", () => {
  const toLogIn = vi.fn();
  let logout: MockInstance<typeof apiClient.logout>;
  let clear: MockInstance<typeof queryClient.clear>;

  beforeEach(() => {
    logout = vi.spyOn(apiClient, "logout");
    clear = vi.spyOn(queryClient, "clear").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  const expectSignedIn = () => {
    expect(clear).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
    expect(toLogIn).not.toHaveBeenCalled();
  };

  it("offers a retry and keeps local state when the server refuses", async () => {
    logout.mockRejectedValueOnce(new Error("refused"));
    await logOut(toLogIn);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toastCalls()[0]).toMatchObject({
      variant: "destructive",
      title: "Failed to log out.",
      description: "You are still signed in. Try again in a moment.",
    });
    expect(action(0).props.altText).toBe("Try again");
    expectSignedIn();
  });

  it.each([
    [
      "deleting the recent topics",
      () => vi.mocked(del).mockRejectedValueOnce(new Error("idb failed")),
    ],
    [
      "clearing the query cache",
      () =>
        clear.mockImplementationOnce(() => {
          throw new Error("clear failed");
        }),
    ],
  ])(
    "goes to log-in when clearing local data fails after an accepted logout: %s",
    async (_name, fail) => {
      logout.mockResolvedValueOnce({});
      fail();
      await expect(logOut(toLogIn)).resolves.toBeUndefined();
      expect(toLogIn).toHaveBeenCalledTimes(1);
      expect(console.error).toHaveBeenCalledWith(expect.any(Error));
      expect(toast).not.toHaveBeenCalled();
    },
  );

  it("goes to log-in when Try again is accepted", async () => {
    logout.mockRejectedValueOnce(new Error("refused")).mockResolvedValueOnce({});
    await logOut(toLogIn);
    tryAgain(0);
    await vi.waitFor(() => expect(toLogIn).toHaveBeenCalledTimes(1));
    expect(logout).toHaveBeenCalledTimes(2);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith("recentlyViewedTopics");
  });

  it("shows the toast again when Try again is refused", async () => {
    logout.mockRejectedValue(new Error("refused"));
    await logOut(toLogIn);
    tryAgain(0);
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(toastCalls()[1]).toMatchObject({ title: "Failed to log out." });
    expect(action(1).props.altText).toBe("Try again");
    expectSignedIn();
  });

  it("clears and goes to log-in without a toast when accepted first time", async () => {
    logout.mockResolvedValueOnce({});
    await logOut(toLogIn);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith("recentlyViewedTopics");
    expect(toLogIn).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });
});
