import { Client, type Interpretation, Prop_Type, type Signature, Vote_Position } from "@metacensus/library-api";
import {
  assert,
  authenticatorData,
  encodePublicKey,
  FLAG_UP,
  FLAG_UV,
  generateKeyPair,
  participantPolicy,
  TYPE_GET,
  verifyUser,
} from "@metacensus/library-api/signing";
import { QueryClient } from "@tanstack/react-query";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { newProtocol } from "@/features/protocol/model/protocol";
import { createTopicMutation } from "@/features/topics/data/createTopic";
import { apiClient } from "./apiClient";
import type { Passkey } from "./passkey";

const { getPasskey } = vi.hoisted(() => ({
  getPasskey: vi.fn<() => Promise<Passkey | undefined>>(),
}));
vi.mock("./passkey", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./passkey")>()),
  getPasskey,
}));

const ORIGIN = "http://localhost:5173";
const get = vi.fn<CredentialsContainer["get"]>();
const fetchMock = vi.fn<typeof fetch>();
const buffer = (base64url: string) => new Uint8Array(Buffer.from(base64url, "base64url")).buffer;

let keys: CryptoKeyPair;

beforeAll(async () => {
  keys = await generateKeyPair();
});

beforeEach(async () => {
  getPasskey.mockReset().mockResolvedValue({
    credentialId: new Uint8Array([1]).buffer,
    publicKey: await encodePublicKey(keys.publicKey),
  });
  get.mockReset().mockImplementation(async (options) => {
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
  });
  fetchMock
    .mockReset()
    .mockImplementation(
      async () => new Response(JSON.stringify({ id: "topic:1", token: "t", expiresIn: 900, refreshToken: "", items: [] }))
    );
  vi.stubGlobal("navigator", { credentials: { get } });
  vi.stubGlobal("fetch", fetchMock);
});

const posted = () =>
  Promise.all(
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === "POST")
      .map(async ([, init]) => {
        const body = JSON.parse(String(init?.body));
        return { body, verifies: await verifies(body.content, body) };
      })
  );

const verifies = (content: unknown, { interpretation, userSignature }: { interpretation: Interpretation; userSignature: Signature }) =>
  verifyUser(keys.publicKey, content, interpretation, userSignature, participantPolicy(ORIGIN));

const signed = {
  // As sign-up does: with the passkey it enrols, not the stored one.
  signUp: async () =>
    apiClient.signUp(
      { content: { name: "Ada", email: "ada@example.com", country: "GB" }, credentialId: "Ag", userHandle: "Aw" },
      { credentialId: new Uint8Array([2]).buffer, publicKey: await encodePublicKey(keys.publicKey) }
    ),
  createTopic: () => apiClient.createTopic({ content: { name: "Sleep", description: "" } }),
  createKey: () => apiClient.createKey({ content: { publicKey: "k", credentialId: "c", userId: "u" } }),
  createKeyRevocation: () => apiClient.createKeyRevocation({ content: { keyIds: ["k"], userId: "u" } }),
  createProp: () =>
    apiClient.createProp({ topicId: "t", content: { topicId: "t", type: Prop_Type.Statement, description: "" } }),
  setVote: () =>
    apiClient.setVote({
      topicId: "t",
      propId: "p",
      content: { topicId: "t", propId: "p", userId: "u", position: Vote_Position.For, explanation: "", citations: [] },
    }),
  createProtocolRegistration: () =>
    apiClient.createProtocolRegistration({
      topicId: "t",
      protocolId: "p",
      content: { topicId: "t", protocolId: "p", protocolSha256: "sha256:00" },
    }),
};

const unsigned = {
  token: () => apiClient.token,
  createLoginChallenge: () => apiClient.createLoginChallenge({}),
  login: () => apiClient.login({}),
  refresh: () => apiClient.refresh(),
  logout: () => apiClient.logout(),
};

/** The UnsignedClient's reads, and the device-link calls: none signs, since the link's proofs are the possession and CreateKey's own. */
const unsignedCalls = {
  listResults: () => apiClient.unsigned.listResults({ topicId: "t", runId: "r" }),
  listPapers: () => apiClient.unsigned.listPapers({ topicId: "t" }),
  getPaper: () => apiClient.unsigned.getPaper({ topicId: "t", paperId: "p" }),
  listPublicationFiles: () => apiClient.unsigned.listPublicationFiles({ publicationId: "pub" }),
  createDeviceLink: () => apiClient.unsigned.createDeviceLink({ publicKey: "k", credentialId: "c", deviceLabel: "l" }),
  getDeviceLink: () => apiClient.unsigned.getDeviceLink({ deviceLinkId: "link:1" }),
  lookupDeviceLink: () => apiClient.unsigned.lookupDeviceLink({ code: "BCDFGHJK" }),
  createDeviceLinkClaim: () => apiClient.unsigned.createDeviceLinkClaim({ deviceLinkId: "link:1" }),
  createDeviceLinkPossession: () => apiClient.unsigned.createDeviceLinkPossession({ deviceLinkId: "link:1" }),
};

/** The UnsignedClient's records a member writes. */
const unsignedRecords = {
  createPaper: () => apiClient.unsigned.createPaper({ topicId: "t", publicationId: "pub" }),
  createPublicationFile: () =>
    apiClient.unsigned.createPublicationFile({ publicationVersionId: "v", bytes: new Uint8Array([1, 2, 3]) }),
  createProtocol: () => apiClient.unsigned.createProtocol({ topicId: "t", sections: newProtocol("t").sections }),
  updateProtocol: () =>
    apiClient.unsigned.updateProtocol({ topicId: "t", protocolId: "p", sections: newProtocol("t").sections }),
};

const reads = {
  healthcheck: () => apiClient.healthcheck({}),
  listProps: () => apiClient.listProps({ topicId: "t" }),
  listPropsSigned: () => apiClient.listPropsSigned({ topicId: "t" }),
  getProp: () => apiClient.getProp({ topicId: "t", propId: "p" }),
  getPropSigned: () => apiClient.getPropSigned({ topicId: "t", propId: "p" }),
  listVotes: () => apiClient.listVotes({ topicId: "t", propId: "p" }),
  listVotesSigned: () => apiClient.listVotesSigned({ topicId: "t", propId: "p" }),
  listTopicVotes: () => apiClient.listTopicVotes({ topicId: "t" }),
  listTopicVotesSigned: () => apiClient.listTopicVotesSigned({ topicId: "t" }),
  getPublicationFile: () => apiClient.getPublicationFile({ publicationId: "pub", publicationFileId: "f" }),
  listTopics: () => apiClient.listTopics({}),
  listTopicsSigned: () => apiClient.listTopicsSigned({}),
  getTopic: () => apiClient.getTopic({ topicId: "t" }),
  getTopicSigned: () => apiClient.getTopicSigned({ topicId: "t" }),
  listMembers: () => apiClient.listMembers({ topicId: "t" }),
  getMember: () => apiClient.getMember({ topicId: "t", userId: "u" }),
  listUsers: () => apiClient.listUsers({}),
  listUsersSigned: () => apiClient.listUsersSigned({}),
  getUser: () => apiClient.getUser({ userId: "u" }),
  getUserSigned: () => apiClient.getUserSigned({ userId: "u" }),
  listProtocolRegistrations: () => apiClient.listProtocolRegistrations({ topicId: "t", protocolId: "p" }),
  listProtocolRegistrationsSigned: () => apiClient.listProtocolRegistrationsSigned({ topicId: "t", protocolId: "p" }),
  listUserKeys: () => apiClient.listUserKeys({ userId: "u" }),
  listUserKeysSigned: () => apiClient.listUserKeysSigned({ userId: "u" }),
  listKeys: () => apiClient.listKeys({}),
  listKeysSigned: () => apiClient.listKeysSigned({}),
  listKeyRevocations: () => apiClient.listKeyRevocations({}),
  listKeyRevocationsSigned: () => apiClient.listKeyRevocationsSigned({}),
  listUserKeyRevocations: () => apiClient.listUserKeyRevocations({ userId: "u" }),
  listUserKeyRevocationsSigned: () => apiClient.listUserKeyRevocationsSigned({ userId: "u" }),
  getSelf: () => apiClient.getSelf({}),
  getSelfSigned: () => apiClient.getSelfSigned({}),
  listAnalysisCalls: () => apiClient.listAnalysisCalls({}),
};

const clientWrites = Object.keys(signed).filter((name) => name in Client.prototype);

describe("the signing rule: one assertion per verified write, nothing batched", () => {
  it("names every Client method a read, an unsigned session call, or a signed write", () => {
    const methods = Object.getOwnPropertyNames(Client.prototype).filter((name) => name !== "constructor");

    expect(methods.sort()).toEqual([...clientWrites, ...Object.keys(unsigned), ...Object.keys(reads)].sort());
  });

  it.each(Object.entries(signed))("%s asks for one assertion, over its own record", async (_, write) => {
    await write();

    expect(get).toHaveBeenCalledOnce();
    const bodies = await posted();
    expect(bodies).toHaveLength(1);
    const [{ verifies }] = bodies;
    expect(verifies).toBe(true);
  });

  it.each(Object.entries({ ...unsigned, ...unsignedRecords, ...unsignedCalls, ...reads }))("%s asks for none", async (_, call) => {
    await call();

    expect(get).not.toHaveBeenCalled();
  });

  it("create topic signs its two records with two assertions, each over its own record", async () => {
    const { mutationFn } = createTopicMutation(new QueryClient(), () => {}, () => {});

    await mutationFn!({ name: "Sleep", description: "How sleep shapes memory.", question: "Does sleep help?" }, {} as never);

    expect(get).toHaveBeenCalledTimes(2);
    const bodies = await posted();
    expect(bodies).toHaveLength(2);
    const [topic, question] = bodies;
    expect([topic.verifies, question.verifies]).toEqual([true, true]);
    expect(await verifies(question.body.content, topic.body)).toBe(false);
    expect(await verifies(topic.body.content, question.body)).toBe(false);
  });
});
