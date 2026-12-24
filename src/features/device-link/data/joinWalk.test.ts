import { ApiError, DeviceLink_State, type DeviceLink } from "@metacensus/library-api";
import {
  assert,
  authenticatorData,
  encodePublicKey,
  FLAG_UP,
  FLAG_UV,
  generateKeyPair,
  interpretation,
  keyId,
  participantPolicy,
  TYPE_GET,
  verifyUser,
} from "@metacensus/library-api/signing";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "@/lib/apiClient";
import type { CreatedPasskey } from "@/lib/passkey";
import { joinStep } from "../model/step";
import { approveDevice, JOIN_SIGNATURES, openDeviceLink, proveDevice } from "./flow";

// The new device signs for real, as passkeySigningRule.test.ts's device does; only the browser's prompt and the API are fakes.
vi.mock("@/lib/passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/passkey")>()),
  registerPasskey: vi.fn(),
}));

const ORIGIN = "http://localhost:5173";
const buffer = (base64url: string) => new Uint8Array(Buffer.from(base64url, "base64url")).buffer;
const { Pending, Claimed, Proven, Approved } = DeviceLink_State;

let keys: CryptoKeyPair;
let passkey: CreatedPasskey;
let stored: DeviceLink | undefined;
let keyContent: unknown;
let keySignature: unknown;
/** The device's prompts so far, one for each signature. */
let prompts = 0;

beforeAll(async () => {
  keys = await generateKeyPair();
  passkey = { credentialId: new Uint8Array([1, 2, 3]).buffer, publicKey: await encodePublicKey(keys.publicKey), userHandle: new Uint8Array([4]) };
});

beforeEach(async () => {
  prompts = 0;
  const { registerPasskey } = await import("@/lib/passkey");
  vi.mocked(registerPasskey).mockResolvedValue(passkey);
  vi.stubGlobal("navigator", {
    credentials: {
      get: async (options?: CredentialRequestOptions) => {
        prompts++;
        const assertion = await assert(
          keys.privateKey,
          options?.publicKey?.challenge as Uint8Array<ArrayBuffer>,
          await authenticatorData("localhost", FLAG_UP | FLAG_UV),
          { type: TYPE_GET, origin: ORIGIN }
        );
        return {
          response: {
            authenticatorData: buffer(assertion.authenticatorData),
            clientDataJSON: buffer(assertion.clientDataJson),
            signature: buffer(assertion.signature),
          },
        } as unknown as PublicKeyCredential;
      },
    },
  });

  // The API's device-link routes as a state machine: Pending, Claimed, Proven, then Approved once CreateKey enrols the key.
  stored = undefined;
  const unsigned = apiClient.unsigned;
  vi.spyOn(unsigned, "createDeviceLink").mockImplementation(async (req) => {
    stored = { id: "link:1", code: "BCDFGHJK", state: Pending, ...req };
    return stored;
  });
  vi.spyOn(unsigned, "createDeviceLinkClaim").mockImplementation(async () => {
    stored = { ...stored!, state: Claimed, claim: { userId: "user:1", userName: "Ada" } };
    return stored.claim!;
  });
  vi.spyOn(unsigned, "createDeviceLinkPossession").mockImplementation(async ({ assertion, time }) => {
    stored = { ...stored!, state: Proven, possession: { assertion, time } };
    return stored.possession!;
  });
  vi.spyOn(unsigned, "getDeviceLink").mockImplementation(async () => stored!);
  vi.spyOn(apiClient, "createKey").mockImplementation(async (req) => {
    keyContent = req.content;
    keySignature = req.possession;
    stored = { ...stored!, state: Approved };
    return {} as never;
  });
});

describe("the join, from the new device's link to the approver's CreateKey", () => {
  it("walks Pending, Claimed, Proven and Approved, and what CreateKey carries verifies under the new key", async () => {
    const opened = await openDeviceLink({}, "Chrome on macOS");
    expect(opened.state).toBe(Pending);
    expect(joinStep(opened, undefined, false)).toBe("show");

    await apiClient.unsigned.createDeviceLinkClaim({ deviceLinkId: opened.id });
    const claimed = await apiClient.unsigned.getDeviceLink({ deviceLinkId: opened.id });
    expect(joinStep(claimed, undefined, false)).toBe("ask");

    await proveDevice(passkey, claimed);
    // The prompts "Yes, join" makes are the signatures its button's badges count.
    expect(prompts).toBe(JOIN_SIGNATURES);
    const proven = await apiClient.unsigned.getDeviceLink({ deviceLinkId: opened.id });
    expect(proven.state).toBe(Proven);

    await approveDevice(proven);

    const possession = keySignature as { keyId: string; time: string; assertion: unknown };
    expect(keyContent).toEqual({ publicKey: passkey.publicKey, credentialId: "AQID", userId: "user:1" });
    expect(possession.keyId).toBe(await keyId(keys.publicKey));
    expect(
      await verifyUser(keys.publicKey, keyContent, interpretation("metacensus.v1.Key"), possession as never, participantPolicy(ORIGIN))
    ).toBe(true);
    const approved = await apiClient.unsigned.getDeviceLink({ deviceLinkId: opened.id });
    expect(joinStep(approved, undefined, true)).toBe("signIn");
  });

  it("reads a link that is gone as expired, proved or not", async () => {
    const opened = await openDeviceLink({}, "Chrome on macOS");
    const gone = new ApiError("GET", "/device-link/link:1", 404, "");

    expect(joinStep(opened, gone, false)).toBe("expired");
    expect(joinStep(opened, gone, true)).toBe("expired");
  });
});
