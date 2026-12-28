import { ApiError } from "@metacensus/library-api";
import { RouterProvider, createMemoryHistory } from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import { PasskeyError, type RegisteredPasskey, getPasskey, passkeyReasons, registerPasskey, storePasskey } from "@/lib/passkey";
import { signalAcceptedCredentials } from "@/lib/passkeyLogin";
import { passkeySigner, signWith } from "@/lib/passkeySigner";
import { router } from "@/router";
import { badgesOn } from "@/test/badges";
import { SignUpFormSchema, signUpNotice, submitSignUp } from "./page";

vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  registerPasskey: vi.fn(),
  storePasskey: vi.fn(),
  getPasskey: vi.fn(async () => undefined),
}));
vi.mock("@/lib/passkeySigner", () => ({ passkeySigner: vi.fn(), signWith: vi.fn() }));
vi.mock("@/lib/passkeyLogin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkeyLogin")>()),
  signalAcceptedCredentials: vi.fn(),
}));

const fetchMock = vi.fn<typeof fetch>(
  async () => new Response(JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }))
);
const input = {
  name: "Ada",
  email: "ada@example.com",
  country: "GB",
};
const cancelled = new PasskeyError("cancelled");
const registered: RegisteredPasskey = { credentialId: new Uint8Array([251, 255]).buffer, publicKey: "registered", userHandle: "dXNlcg" };
const signer = vi.fn(async () => ({}) as Awaited<ReturnType<typeof passkeySigner>>);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.resetAllMocks();
  vi.mocked(registerPasskey).mockResolvedValue(registered);
  vi.mocked(signWith).mockReturnValue(signer);
});

describe("SignUpFormSchema", () => {
  it("reports a short name and a missing country together", () => {
    const result = SignUpFormSchema.safeParse({ ...input, name: "", country: "" });

    expect(result.error?.issues.map(({ message }) => message)).toEqual(["Name is too short", "Country is required"]);
    expect(SignUpFormSchema.keyof().options).toEqual(["name", "email", "country"]);
  });
});

describe("submitSignUp", () => {
  it("registers a passkey, then signs up with its credential id and user handle, into a session the guard passes", async () => {
    await submitSignUp({}, input);

    expect(registerPasskey).toHaveBeenCalledWith({ name: "Ada", email: "ada@example.com" });
    expect(signWith).toHaveBeenCalledWith(registered);
    expect(passkeySigner).not.toHaveBeenCalled();
    expect(storePasskey).toHaveBeenCalledWith(registered);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/metacensus/api/v1/signup");
    const body = JSON.parse(String(init?.body));
    expect(body.content).toEqual({ name: "Ada", email: "ada@example.com", country: "GB" });
    expect(body).toMatchObject({ credentialId: "-_8", userHandle: "dXNlcg" });
    await expect(apiClient.resume()).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("signals the account's passkeys once the session is stored, and not on a rejected sign-up", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 409 }));
    const pending = {};

    await expect(submitSignUp(pending, input)).rejects.toMatchObject({ status: 409 });
    expect(signalAcceptedCredentials).not.toHaveBeenCalled();
    await submitSignUp(pending, input);

    expect(signalAcceptedCredentials).toHaveBeenCalledOnce();
    expect(vi.mocked(storePasskey).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(signalAcceptedCredentials).mock.invocationCallOrder[0]
    );
  });

  it("only signs on a resubmit after the signature is rejected", async () => {
    signer.mockRejectedValueOnce(cancelled);
    const pending = {};

    await expect(submitSignUp(pending, input)).rejects.toBe(cancelled);
    await submitSignUp(pending, input);

    expect(registerPasskey).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("keeps the stored passkey when the API rejects the sign-up, and signs the resubmit with the pending one", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 409 }));
    const pending = {};

    await expect(submitSignUp(pending, input)).rejects.toMatchObject({ status: 409 });
    expect(storePasskey).not.toHaveBeenCalled();
    await submitSignUp(pending, input);

    expect(registerPasskey).toHaveBeenCalledOnce();
    expect(signWith).toHaveBeenLastCalledWith(registered);
    expect(storePasskey).toHaveBeenCalledOnce();
  });

  it("sends nothing when registering is cancelled, and registers on the resubmit", async () => {
    vi.mocked(registerPasskey).mockRejectedValueOnce(cancelled);
    const pending = {};

    await expect(submitSignUp(pending, input)).rejects.toBe(cancelled);
    expect(fetchMock).not.toHaveBeenCalled();
    await submitSignUp(pending, input);

    expect(registerPasskey).toHaveBeenCalledTimes(2);
  });
});

describe("signUpNotice", () => {
  it.each([
    ["a cancelled prompt", cancelled, false],
    ["a failed passkey", new PasskeyError("failed"), true],
    ["a browser that can't use a passkey", new PasskeyError("unsupported"), true],
  ])("says %s in the shared words, and whether it is an error", (_, error, isError) => {
    expect(signUpNotice(error)).toEqual({ text: passkeyReasons[error.reason], isError });
  });

  it("does not show a rejected sign-up's body", () => {
    const error = new ApiError("POST", "/signup", 400, "pq: bad value");
    expect(signUpNotice(error)).toEqual({ text: expect.not.stringContaining("pq:"), isError: true });
  });

  it("says an account with the email exists on a 409, and offers log-in", () => {
    const error = new ApiError("POST", "/signup", 409, "pq: duplicate key");
    expect(signUpNotice(error)).toEqual({
      text: "An account with this email already exists.",
      isError: true,
      logIn: true,
    });
  });

  it("names the rate limit and when to try again on a 429", () => {
    const error = new ApiError("POST", "/signup", 429, "rate_limited", new Headers({ "Retry-After": "120" }));
    expect(signUpNotice(error)).toEqual({
      text: expect.stringMatching(/rate limit.*2 minutes/),
      isError: true,
    });
  });

  it("says the browser can't use a passkey when it has no credentials API", async () => {
    const { registerPasskey } = await vi.importActual<typeof import("@/lib/passkey")>("@/lib/passkey");
    vi.stubGlobal("navigator", {});
    const error = await registerPasskey(input).catch((e) => e);
    vi.unstubAllGlobals();

    expect(error).toMatchObject({ reason: "unsupported" });
    expect(signUpNotice(error)).toEqual({ text: expect.stringContaining("can't use a passkey"), isError: true });
  });
});

describe("/sign-up", () => {
  const renderSignUp = async () => {
    router.update({ ...router.options, history: createMemoryHistory({ initialEntries: ["/sign-up"] }) });
    await router.load();
    return renderToString(<RouterProvider router={router} />);
  };

  it("renders the page, telling the user to expect two prompts", async () => {
    const markup = await renderSignUp();

    expect(router.state.location.pathname).toBe("/sign-up");
    expect(markup).toContain("asks your device twice");
    // The passkey's creation signs nothing: the one signature is the sign-up's, which is the one badge on Register.
    expect(badgesOn(markup, "Register")).toBe(1);
    expect(markup).not.toContain("already has a passkey");
  });

  it("warns that registering replaces this device's passkey", async () => {
    vi.mocked(getPasskey).mockResolvedValue({ credentialId: new ArrayBuffer(0), publicKey: "" });

    expect(await renderSignUp()).toContain("already has a passkey, and registering replaces it");
  });

  it("renders the page when the passkey lookup fails", async () => {
    vi.mocked(getPasskey).mockRejectedValue(new Error("no IndexedDB"));

    expect(await renderSignUp()).toContain("asks your device twice");
  });
});
