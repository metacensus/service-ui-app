import { ApiError, DeviceLink_State, type DeviceLink } from "@metacensus/library-api";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { router } from "@/router";
import { badgesOn } from "@/test/badges";

import { lookupQuery } from "../data/queries";

import { selfQuery } from "@/hooks/queries";

import { JOIN_SIGNATURES } from "../data/flow";
import { JoinAsk } from "./AddDevice";
import { approveError } from "./ApproveDevice";

const pending: DeviceLink = {
  id: "link:1",
  recorded: "2026-01-01T12:00:00Z",
  publicKey: "k",
  credentialId: "AQID",
  deviceLabel: "Chrome on macOS",
  code: "BCDFGHJK",
  state: DeviceLink_State.Pending,
};

const markup = async (entry: string) => {
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [entry] }) });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
};

beforeEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
});

describe(routes.app.device, () => {
  it("asks for a passkey before it opens a link, and needs no session", async () => {
    const html = await markup(routes.app.device);

    expect(html).toContain("Add this device.");
    expect(html).toContain("Create a passkey for this device");
  });
});

describe(routes.app.approveDevice, () => {
  beforeEach(() => {
    vi.spyOn(apiClient, "resume").mockResolvedValue(true);
    vi.spyOn(apiClient, "listKeys").mockResolvedValue([{ id: "key:1" }] as never);
  });

  it("asks for a code when the link carries none", async () => {
    const html = await markup(routes.app.approveDevice);

    expect(html).toContain("Approve a device.");
    expect(html).toContain("Look up");
    expect(html).not.toContain("Only approve a device you are holding");
  });

  it("shows the device a link's code names, with the warning, before anything is claimed", async () => {
    queryClient.setQueryData(lookupQuery("BCDFGHJK").queryKey, pending);

    const html = await markup(`${routes.app.approveDevice}#BCDF-GHJK`);

    expect(html).toContain("Chrome on macOS");
    expect(html).toContain("BCDF-GHJK");
    expect(html).toContain("Only approve a device you are holding. MetaCensus never asks you to approve a device for anyone.");
    expect(html).toContain("This is my device");
  });

  it("names the caller's account by its tag, so two that share a name differ", async () => {
    const approve = async (id: string) => {
      queryClient.clear();
      queryClient.setQueryData(selfQuery.queryKey, { id, name: "Ada" } as never);
      queryClient.setQueryData(lookupQuery("BCDFGHJK").queryKey, pending);
      return markup(`${routes.app.approveDevice}#BCDF-GHJK`);
    };
    const mine = await approve("user:01936f2a-7b3c-7d4e-8f90-a1b2c3d4e5f6");
    const theirs = await approve("user:01936f2a-7b3d-7a11-9c02-5e6f7a8b9c0d");

    expect(mine).toContain("Your account");
    expect(mine).toContain("c3d4e5f6 · \u2068Ada\u2069");
    expect(theirs).toContain("7a8b9c0d · \u2068Ada\u2069");
    expect(mine).not.toBe(theirs);
  });

  it("says another account claimed a code it is refused", () => {
    expect(approveError(new ApiError("POST", "/device-link/link:1/claim", 409, ""))).toBe("Another account already claimed that code.");
  });
});

describe("the step that asks whether to join", () => {
  it("shows on Yes, join the badges of the signatures proveDevice makes", () => {
    const html = renderToStaticMarkup(<JoinAsk name="Ada" userId="u1" deviceLabel="Chrome on macOS" busy={false} onJoin={() => {}} />);

    expect(badgesOn(html, "Yes, join")).toBe(JOIN_SIGNATURES);
  });

  it("tells apart two accounts that share a name", () => {
    const ask = (userId: string) =>
      renderToStaticMarkup(<JoinAsk name="Ada" userId={userId} deviceLabel="Chrome on macOS" busy={false} onJoin={() => {}} />);
    const mine = ask("user:01936f2a-7b3c-7d4e-8f90-a1b2c3d4e5f6");
    const theirs = ask("user:01936f2a-7b3d-7a11-9c02-5e6f7a8b9c0d");

    expect(mine).not.toBe(theirs);
    expect(mine).toContain("c3d4e5f6 · \u2068Ada\u2069");
    expect(theirs).toContain("7a8b9c0d · \u2068Ada\u2069");
  });
});
