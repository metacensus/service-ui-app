import { Client, UnsignedClient } from "@metacensus/library-api";
import {
  assert,
  authenticatorData,
  decodePublicKey,
  encodePublicKey,
  FLAG_UP,
  FLAG_UV,
  generateKeyPair,
  keyId,
  participantPolicy,
  TYPE_GET,
  verifyUser,
} from "@metacensus/library-api/signing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, unknown>();
vi.mock("@/lib/indexdb", () => ({
  get: vi.fn(async (key: string) => store.get(key)),
  set: vi.fn(async (key: string, val: unknown) => {
    store.set(key, val);
  }),
}));

import { getPasskey, passkeyKeyId, registerPasskey } from "./passkey";
import { logInWithPasskey } from "./passkeyLogin";
import { signWith } from "./passkeySigner";

const codec = {
  toBase64: Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toBase64"),
  fromBase64: Object.getOwnPropertyDescriptor(Uint8Array, "fromBase64"),
};

beforeAll(() => {
  delete (Uint8Array.prototype as { toBase64?: unknown }).toBase64;
  delete (Uint8Array as { fromBase64?: unknown }).fromBase64;
});

afterAll(() => {
  if (codec.toBase64) Object.defineProperty(Uint8Array.prototype, "toBase64", codec.toBase64);
  if (codec.fromBase64) Object.defineProperty(Uint8Array, "fromBase64", codec.fromBase64);
});

const ORIGIN = "http://localhost:5173";
const rawId = new Uint8Array([4, 5, 6]).buffer;
const fetchMock = vi.fn<typeof fetch>();
const buffer = (base64url: string) => new Uint8Array(Buffer.from(base64url, "base64url")).buffer;

/** An authenticator holding `keys`, signing each challenge as a browser would. */
const holding =
  (keys: CryptoKeyPair): CredentialsContainer["get"] =>
  async (options) => {
    const assertion = await assert(
      keys.privateKey,
      options?.publicKey?.challenge as Uint8Array<ArrayBuffer>,
      await authenticatorData("localhost", FLAG_UP | FLAG_UV),
      { type: TYPE_GET, origin: ORIGIN }
    );
    return {
      rawId,
      response: {
        authenticatorData: buffer(assertion.authenticatorData),
        clientDataJSON: buffer(assertion.clientDataJson),
        signature: buffer(assertion.signature),
      },
    } as unknown as PublicKeyCredential;
  };

let keys: CryptoKeyPair;

beforeAll(async () => {
  keys = await generateKeyPair();
});

beforeEach(() => {
  store.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { origin: ORIGIN });
});

describe("without Uint8Array's base64 codec", () => {
  it("runs on the fallback", () => {
    expect("toBase64" in Uint8Array.prototype).toBe(false);
    expect("fromBase64" in Uint8Array).toBe(false);
  });

  it("registers a passkey and derives its keyId", async () => {
    const spki = await crypto.subtle.exportKey("spki", keys.publicKey);
    const create = vi.fn(async () => ({ rawId, response: { getPublicKey: () => spki } }) as unknown as Credential);
    vi.stubGlobal("navigator", { credentials: { create } });

    const passkey = await registerPasskey({ name: "Ada Lovelace", email: "ada@example.com" });

    expect(passkey.publicKey).toBe(Buffer.from(spki).toString("base64url"));
    expect(await passkeyKeyId(passkey)).toBe(await keyId(keys.publicKey));
  });

  it("logs in and stores the account's key", async () => {
    vi.stubGlobal("navigator", { credentials: { get: holding(keys) } });
    const kid = await keyId(keys.publicKey);
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith("/self")
        ? new Response(JSON.stringify({ id: "u", userSignature: { keyId: kid } }))
        : new Response(JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }))
    );

    await logInWithPasskey(new Uint8Array(32));

    expect(await passkeyKeyId((await getPasskey())!)).toBe(await keyId(keys.publicKey));
  });

  it("encodes an upload's bytes", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ id: "f" })));
    const client = new UnsignedClient({ baseUrl: "", fetch: fetchMock });
    const bytes = Uint8Array.from({ length: 300 }, (_, i) => i % 256);

    await client.createPublicationFile({ publicationVersionId: "v1", bytes });

    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sent.bytes).toBe(Buffer.from(bytes).toString("base64"));
  });
});
