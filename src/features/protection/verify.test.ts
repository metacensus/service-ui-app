import { Prop_Type, Vote_Position, type PropSigned, type TopicSigned, type VoteSigned } from "@metacensus/library-api";
import { FLAG_UP } from "@metacensus/library-api/signing";
import { beforeAll, describe, expect, expectTypeOf, it } from "vitest";
import { flatTopic } from "@/hooks/useTopics";
import { countersigned, signed, signer, type Signer } from "./fixtures";
import { protectionsOf, type Directories, type SignedRecord } from "./verify";

const origin = "http://localhost:4173";
const statement = { topicId: "t1", type: Prop_Type.Statement, description: "Creatine improves short-term memory." };

let ada: Signer;
let grace: Signer;
let org: Signer;
let keys: Directories;

beforeAll(async () => {
  [ada, grace, org] = await Promise.all([signer(), signer(), signer()]);
  keys = {
    user: new Map([[ada.keyId, ada.keys.publicKey]]),
    institution: new Map([[org.keyId, org.keys.publicKey]]),
  };
});

const prop = async (options: Parameters<typeof signed>[3] = { origin }): Promise<PropSigned> => ({
  id: "s1",
  authorId: "u1",
  ...(await signed(ada, statement, "metacensus.v1.Prop", options)),
});

describe("protectionsOf", () => {
  it("reads the records it marks as they are served", () => {
    expectTypeOf<PropSigned>().toExtend<SignedRecord>();
    expectTypeOf<VoteSigned>().toExtend<SignedRecord>();
    expectTypeOf<TopicSigned>().toExtend<SignedRecord>();
  });

  it("shows a user signature that verifies under the signer's enrolled key", async () => {
    expect(await protectionsOf(await prop(), "metacensus.v1.Prop", keys, origin)).toEqual(["user-signature"]);
  });

  it("shows a topic's signature, over the topic as served, and nothing once its name changes", async () => {
    const topic: TopicSigned = {
      id: "t1",
      authorId: "u1",
      ...(await signed(ada, { name: "Creatine", description: "Does it help memory?" }, "metacensus.v1.Topic", { origin })),
    };
    expect(await protectionsOf(topic, "metacensus.v1.Topic", keys, origin)).toEqual(["user-signature"]);
    expect(await protectionsOf({ ...topic, content: { ...topic.content!, name: "Caffeine" } }, "metacensus.v1.Topic", keys, origin)).toEqual([]);
  });

  it("shows nothing for a removed topic, whose content the API leaves unset", async () => {
    const topic: TopicSigned = {
      id: "t1",
      authorId: "u1",
      ...(await signed(ada, { name: "Creatine", description: "Does it help memory?" }, "metacensus.v1.Topic", { origin })),
    };
    const removed: TopicSigned = { ...topic, content: undefined, removal: { userId: "u1", recorded: "2026-12-02T00:00:00Z" } };
    expect(await protectionsOf(removed, "metacensus.v1.Topic", keys, origin)).toEqual([]);
    expect(flatTopic(removed)).toEqual({ id: "t1", authorId: "u1", name: "", description: "", removal: removed.removal });
  });

  it("shows a protocol registration's signature, and nothing once its fingerprint changes", async () => {
    const content = { topicId: "t1", protocolId: "prtc:1", protocolSha256: `sha256:${"a".repeat(64)}` };
    const registration = { id: "preg:1", authorId: "u1", ...(await signed(ada, content, "metacensus.v1.ProtocolRegistration", { origin })) };
    expect(await protectionsOf(registration, "metacensus.v1.ProtocolRegistration", keys, origin)).toEqual(["user-signature"]);
    const changed = { ...registration, content: { ...content, protocolSha256: `sha256:${"b".repeat(64)}` } };
    expect(await protectionsOf(changed, "metacensus.v1.ProtocolRegistration", keys, origin)).toEqual([]);
  });

  it("shows a vote's signature, over the vote as served", async () => {
    const vote: VoteSigned = await signed(
      ada,
      { topicId: "t1", propId: "s1", userId: "u1", position: Vote_Position.For, explanation: "", citations: [{ start: 0, end: 8 }] },
      "metacensus.v1.Vote",
      { origin }
    );
    expect(await protectionsOf(vote, "metacensus.v1.Vote", keys, origin)).toEqual(["user-signature"]);
  });

  it("shows the organization's countersignature beside the user signature", async () => {
    const record = await prop();
    const institutionalSignature = await countersigned(org, record.userSignature!, record.interpretation!);
    expect(await protectionsOf({ ...record, institutionalSignature }, "metacensus.v1.Prop", keys, origin)).toEqual(["user-signature", "org-signature"]);
  });

  it("shows nothing for a signature over another type of record, though it verifies as that type", async () => {
    const asVote = { id: "s1", authorId: "u1", ...(await signed(ada, statement, "metacensus.v1.Vote", { origin })) };
    expect(await protectionsOf(asVote, "metacensus.v1.Vote", keys, origin)).toEqual(["user-signature"]);
    expect(await protectionsOf(asVote, "metacensus.v1.Prop", keys, origin)).toEqual([]);
  });

  it("shows nothing for an unsigned record", async () => {
    expect(await protectionsOf({ content: statement }, "metacensus.v1.Prop", keys, origin)).toEqual([]);
  });

  it.each<[string, (record: PropSigned) => Promise<PropSigned> | PropSigned]>([
    ["its content changed", (record) => ({ ...record, content: { ...record.content!, description: "Creatine impairs memory." } })],
    ["its interpretation changed", (record) => ({ ...record, interpretation: { ...record.interpretation!, spec: "metacensus.sig/1" } })],
    ["its time is not one the server writes", (record) => ({ ...record, userSignature: { ...record.userSignature!, time: "2026-12-01T09:00:00.000Z" } })],
    ["it was removed", (record) => ({ ...record, content: undefined, removal: { userId: "u1", recorded: "2026-12-02T00:00:00Z" } })],
    ["its signature is not DER", (record) => ({ ...record, userSignature: { ...record.userSignature!, assertion: { ...record.userSignature!.assertion!, signature: "AA" } } })],
  ])("shows nothing once %s", async (_, change) => {
    expect(await protectionsOf(await change(await prop()), "metacensus.v1.Prop", keys, origin)).toEqual([]);
  });

  it("shows nothing for another member's key, though it signed the same content", async () => {
    const record = { id: "s1", authorId: "u1", ...(await signed(grace, statement, "metacensus.v1.Prop", { origin })) };
    expect(await protectionsOf(record, "metacensus.v1.Prop", keys, origin)).toEqual([]);
    expect(await protectionsOf(record, "metacensus.v1.Prop", { ...keys, user: new Map([[grace.keyId, ada.keys.publicKey]]) }, origin)).toEqual([]);
  });

  it("shows nothing for a signature made at another origin, or without user verification", async () => {
    expect(await protectionsOf(await prop({ origin: "https://elsewhere.example" }), "metacensus.v1.Prop", keys, origin)).toEqual([]);
    expect(await protectionsOf(await prop({ origin, flags: FLAG_UP }), "metacensus.v1.Prop", keys, origin)).toEqual([]);
  });

  it("shows nothing when a countersignature fails, the user signature included", async () => {
    // ECDSA signs afresh each time, so a second signing of the same content is another signature.
    const [record, other] = await Promise.all([prop(), prop()]);
    const overOther = await countersigned(org, other.userSignature!, record.interpretation!);
    const unknown = await countersigned(grace, record.userSignature!, record.interpretation!);
    expect(await protectionsOf({ ...record, institutionalSignature: overOther }, "metacensus.v1.Prop", keys, origin)).toEqual([]);
    expect(await protectionsOf({ ...record, institutionalSignature: unknown }, "metacensus.v1.Prop", keys, origin)).toEqual([]);
  });
});
