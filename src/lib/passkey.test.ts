import {
  decodePublicKey,
  encodePublicKey,
  generateKeyPair,
  keyId,
} from "@metacensus/library-api/signing";
import { encodeBase64 } from "@metacensus/library-api";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("@/lib/indexdb", () => ({
  get: vi.fn(async (key: string) => store.get(key)),
  set: vi.fn(async (key: string, val: unknown) => {
    store.set(key, val);
  }),
}));

import { getPasskey, PasskeyError, registerPasskey, storePasskey } from "./passkey";

const user = { name: "Ada Lovelace", email: "ada@example.com" };
const rawId = new Uint8Array([1, 2, 3]).buffer;

const create = vi.fn<CredentialsContainer["create"]>();

function credential(spki: ArrayBuffer | null, authenticatorAttachment = "platform") {
  return {
    rawId,
    authenticatorAttachment,
    response: { getPublicKey: () => spki },
  } as unknown as PublicKeyCredential;
}

async function generatedKey() {
  const { publicKey } = await generateKeyPair();
  const encoded = await encodePublicKey(publicKey);
  const spki = new Uint8Array(Buffer.from(encoded, "base64url")).buffer;
  return { publicKey, encoded, spki };
}

let generated: Awaited<ReturnType<typeof generatedKey>>;

beforeAll(async () => {
  generated = await generatedKey();
});

async function expectRejection(match: object) {
  const error = await registerPasskey(user).catch((e) => e);
  expect(error).toBeInstanceOf(PasskeyError);
  expect(error).toMatchObject(match);
}

beforeEach(() => {
  store.clear();
  create.mockReset();
  vi.stubGlobal("navigator", { credentials: { create } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("registerPasskey", () => {
  it("asks for an ES256 resident passkey on any authenticator, verified, with the RP ID left to the origin", async () => {
    create.mockResolvedValue(credential(generated.spki));

    const { userHandle } = await registerPasskey(user);

    const options = create.mock.calls[0][0]?.publicKey;
    expect(options).toMatchObject({
      rp: { name: "MetaCensus" },
      user: { name: user.email, displayName: user.name },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
      },
    });
    expect(options?.authenticatorSelection).not.toHaveProperty("authenticatorAttachment");
    expect(options?.rp).not.toHaveProperty("id");
    expect(options?.attestation).toBeUndefined();
    expect(options?.user.id).toHaveLength(32);
    expect(userHandle).toBe(encodeBase64(new Uint8Array(options?.user.id as ArrayBuffer), true));
    expect(options?.challenge).toHaveLength(32);
  });

  it("creates the passkey under the account's handle when given one", async () => {
    create.mockResolvedValue(credential(generated.spki));
    const handle = encodeBase64(new Uint8Array(32).fill(5), true);

    const { userHandle } = await registerPasskey({ ...user, userHandle: handle });

    const id = create.mock.calls[0][0]?.publicKey?.user.id as Uint8Array;
    expect(encodeBase64(new Uint8Array(id), true)).toBe(handle);
    expect(userHandle).toBe(handle);
  });

  it("calls create() before anything awaits, so the page's gesture holds", async () => {
    create.mockResolvedValue(credential(generated.spki));

    const registered = registerPasskey(user);

    expect(create).toHaveBeenCalledOnce();
    await registered;
  });

  it("returns the credential id, the public key that keyId hashes and the user handle, and stores nothing", async () => {
    const { publicKey, encoded, spki } = generated;
    create.mockResolvedValue(credential(spki));

    const passkey = await registerPasskey(user);

    expect(passkey).toStrictEqual({ credentialId: rawId, publicKey: encoded, userHandle: expect.any(String) });
    expect(await keyId(await decodePublicKey(passkey.publicKey))).toBe(
      await keyId(publicKey)
    );
    expect(store.size).toBe(0);
  });

  it("marks a passkey another device holds", async () => {
    create.mockResolvedValue(credential(generated.spki, "cross-platform"));

    expect(await registerPasskey(user)).toMatchObject({ otherDevice: true });
  });

  it.each([
    ["NotAllowedError", "cancelled"],
    ["InvalidStateError", "failed"],
  ])("maps a %s rejection to %s and stores nothing", async (name, reason) => {
    const cause = new DOMException("no", name);
    create.mockRejectedValue(cause);

    await expectRejection({ reason, cause });
    expect(store.size).toBe(0);
  });

  it.each([
    ["a null result", null],
    ["a credential without a public key", credential(null)],
  ])("rejects failed and stores nothing on %s", async (_, result) => {
    create.mockResolvedValue(result);

    await expectRejection({ reason: "failed" });
    expect(store.size).toBe(0);
  });

  it("rejects unsupported, without a sheet, when the browser has no credentials API", async () => {
    vi.stubGlobal("navigator", {});

    await expectRejection({ reason: "unsupported" });
  });
});

describe("storePasskey", () => {
  it("makes the passkey the one getPasskey reads", async () => {
    const passkey = { credentialId: rawId, publicKey: generated.encoded };

    await storePasskey(passkey);

    expect(await getPasskey()).toStrictEqual(passkey);
  });
});

describe("getPasskey", () => {
  it("resolves undefined on a device without a passkey", async () => {
    await expect(getPasskey()).resolves.toBeUndefined();
  });
});
