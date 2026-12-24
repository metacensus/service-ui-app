import { Prop_Type, Vote_Position } from "@metacensus/library-api";
import {
  assert,
  authenticatorData,
  decodePublicKey,
  encodePublicKey,
  FLAG_UP,
  FLAG_UV,
  generateKeyPair,
  participantPolicy,
  TYPE_GET,
  verifyUser,
} from "@metacensus/library-api/signing";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./apiClient";
import { type Passkey, PasskeyError } from "./passkey";
import { passkeySigner } from "./passkeySigner";
import { answerExplanation, beginPress, setSigningPhase, startFlight, useSigningPhase } from "./signingActivity";
import { markExplained, signatureCount } from "./signingMemory";

const { getPasskey } = vi.hoisted(() => ({
  getPasskey: vi.fn<() => Promise<Passkey | undefined>>(),
}));
vi.mock("./passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./passkey")>()),
  getPasskey,
}));

const ORIGIN = "http://localhost:5173";
const credentialId = new Uint8Array([1, 2, 3]).buffer;
const topic = { name: "Signed in the browser", description: "" };

const get = vi.fn<CredentialsContainer["get"]>();
const fetchMock = vi.fn<typeof fetch>();

let keys: CryptoKeyPair;
let stored: Passkey;

const bytes = (base64url: string) =>
  new Uint8Array(Buffer.from(base64url, "base64url")).buffer;

/** This device's passkey, signing whatever challenge it is given as a browser would. */
const authenticator: CredentialsContainer["get"] = async (options) => {
  const assertion = await assert(
    keys.privateKey,
    options?.publicKey?.challenge as Uint8Array<ArrayBuffer>,
    await authenticatorData("localhost", FLAG_UP | FLAG_UV),
    { type: TYPE_GET, origin: ORIGIN }
  );
  return {
    response: {
      authenticatorData: bytes(assertion.authenticatorData),
      clientDataJSON: bytes(assertion.clientDataJson),
      signature: bytes(assertion.signature),
    },
  } as unknown as PublicKeyCredential;
};

const sign = () => passkeySigner(topic, "metacensus.v1.Topic");

const bodySent = () => JSON.parse(String(fetchMock.mock.calls[0][1]?.body));

beforeAll(async () => {
  keys = await generateKeyPair();
  stored = { credentialId, publicKey: await encodePublicKey(keys.publicKey) };
});

beforeEach(() => {
  getPasskey.mockReset().mockResolvedValue(stored);
  get.mockReset().mockImplementation(authenticator);
  fetchMock.mockReset().mockImplementation(async () => new Response("{}"));
  vi.stubGlobal("navigator", { credentials: { get } });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("passkeySigner", () => {
  it("signs with the stored passkey, verified, in a signature the participant policy accepts", async () => {
    const { interpretation, publicKey, signature } = await sign();

    const { allowCredentials, userVerification } = get.mock.calls[0][0]!.publicKey!;
    expect(allowCredentials).toHaveLength(1);
    expect(allowCredentials![0]).toMatchObject({ type: "public-key" });
    expect(allowCredentials![0].id).toBe(credentialId);
    expect(userVerification).toBe("required");
    expect(publicKey).toBe(stored.publicKey);
    expect(interpretation.contentType).toBe("metacensus.v1.Topic");
    expect(
      await verifyUser(
        await decodePublicKey(stored.publicKey),
        topic,
        interpretation,
        signature,
        participantPolicy(ORIGIN)
      )
    ).toBe(true);
  });

  it("encodes the assertion as unpadded base64url", async () => {
    const { signature } = await sign();

    for (const field of Object.values(signature.assertion!)) {
      expect(field).toMatch(/^[\w-]+$/);
    }
  });

  it("signs the time in whole seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-02T12:00:00.000Z") });

    const { signature } = await sign();

    expect(signature.time).toBe("2026-11-02T12:00:00Z");
  });

  it.each([
    ["NotAllowedError", "cancelled"],
    ["InvalidStateError", "failed"],
  ])("maps a %s from the prompt to %s", async (name, reason) => {
    const cause = new DOMException("no", name);
    get.mockRejectedValue(cause);

    const error = await sign().catch((e) => e);

    expect(error).toBeInstanceOf(PasskeyError);
    expect(error).toMatchObject({ reason, cause });
  });

  it("refuses without a prompt on a device with no passkey", async () => {
    getPasskey.mockResolvedValue(undefined);

    await expect(sign()).rejects.toMatchObject({
      reason: "unset",
      message: "This device holds no key to sign with.",
    });
    expect(get).not.toHaveBeenCalled();
  });
});

/** The signing phase the page would read now. */
const phaseNow = () =>
  renderToStaticMarkup(createElement(() => createElement("i", null, useSigningPhase())))
    .replace(/<\/?i>/g, "");

describe("signing activity", () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    });
    startFlight()();
  });
  afterEach(() => setSigningPhase("idle"));

  it("waits on the device, then reports the signature made", async () => {
    const phases: string[] = [];
    get.mockImplementation(async (options) => {
      phases.push(phaseNow());
      return authenticator(options);
    });

    await sign();

    expect(phases).toEqual(["waiting"]);
    expect(phaseNow()).toBe("signed");
  });

  it("goes idle when the member cancels", async () => {
    get.mockRejectedValue(new DOMException("no", "NotAllowedError"));

    await sign().catch(() => {});

    expect(phaseNow()).toBe("idle");
  });

  it("counts a signature a press for a record asked for", async () => {
    markExplained();
    beginPress("the vote");

    await sign();

    expect(signatureCount()).toBe(1);
  });

  it("counts no signature that enrolling a key asked for: sign-up and a second key leave the count at 0", async () => {
    await sign();
    await sign();
    await sign();

    expect(signatureCount()).toBe(0);
  });

  it("counts no signature the device did not give", async () => {
    markExplained();
    beginPress("the vote");
    get.mockRejectedValue(new DOMException("no", "NotAllowedError"));

    await sign().catch(() => {});

    expect(signatureCount()).toBe(0);
  });

  it("explains a first press that signs a record before the device asks, and once", async () => {
    beginPress("the vote");
    const first = sign();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(get).not.toHaveBeenCalled();

    answerExplanation(true);
    await first;
    expect(get).toHaveBeenCalledOnce();

    await sign();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("reads a cancelled explanation as the member's choice, with nothing asked of the device", async () => {
    beginPress("the vote");
    const first = sign();
    await new Promise((resolve) => setTimeout(resolve, 0));

    answerExplanation(false);

    await expect(first).rejects.toMatchObject({ reason: "cancelled" });
    expect(get).not.toHaveBeenCalled();
  });

  it("does not explain enrolling a key", async () => {
    await sign();

    expect(get).toHaveBeenCalledOnce();
  });
});

describe("apiClient writes", () => {
  it.each([
    ["createTopic", () => apiClient.createTopic({ content: topic })],
    [
      "createProp",
      () =>
        apiClient.createProp({
          topicId: "t",
          content: { topicId: "t", type: Prop_Type.Statement, description: "" },
        }),
    ],
    [
      "setVote",
      () =>
        apiClient.setVote({
          topicId: "t",
          propId: "p",
          content: {
            topicId: "t",
            propId: "p",
            userId: "u",
            position: Vote_Position.For,
            explanation: "",
            citations: [],
          },
        }),
    ],
  ])("%s sends a signature and no publicKey", async (_, write) => {
    await write();

    expect(bodySent()).toHaveProperty("userSignature.assertion");
    expect(bodySent()).not.toHaveProperty("publicKey");
  });

  it("signUp sends the publicKey it enrols", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }))
    );

    await apiClient.signUp({
      content: { name: "Ada", email: "ada@example.com", country: "GB" },
      password: "pw",
      credentialId: "c",
      userHandle: "h",
    });

    expect(bodySent()).toMatchObject({
      publicKey: stored.publicKey,
      userSignature: { assertion: expect.any(Object) },
    });
  });

  it("signUp given a pending passkey signs with it, not the stored one, and clears it after", async () => {
    const pending = {
      credentialId: new Uint8Array([4]).buffer,
      publicKey: await encodePublicKey((await generateKeyPair()).publicKey),
    };
    fetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ token: "t", expiresIn: 900, refreshToken: "" }))
    );

    await apiClient.signUp(
      { content: { name: "Ada", email: "ada@example.com", country: "GB" }, password: "pw", credentialId: "c", userHandle: "h" },
      pending
    );
    await apiClient.createTopic({ content: topic });

    expect(get.mock.calls.map(([options]) => options!.publicKey!.allowCredentials![0].id)).toEqual([
      pending.credentialId,
      credentialId,
    ]);
    expect(bodySent()).toMatchObject({ publicKey: pending.publicKey });
  });

  it("sends nothing when the prompt is cancelled", async () => {
    get.mockRejectedValue(new DOMException("no", "NotAllowedError"));

    await expect(apiClient.createTopic({ content: topic })).rejects.toBeInstanceOf(
      PasskeyError
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
