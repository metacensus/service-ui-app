import { ApiError, Prop_Type, type InstitutionKey, type KeyRecord, type PropSigned, type UserSigned } from "@metacensus/library-api";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  listUserKeys: vi.fn<(request: { userId: string }) => Promise<KeyRecord[]>>(),
  getUserSigned: vi.fn<(request: { userId: string }) => Promise<UserSigned>>(),
  listInstitutionKeys: vi.fn<() => Promise<InstitutionKey[]>>(),
  healthcheck: vi.fn<() => Promise<{ status: string; ledger?: boolean }>>(),
}));
vi.mock("@/lib/apiClient", () => ({
  apiClient: { healthcheck: api.healthcheck, listUserKeys: api.listUserKeys, getUserSigned: api.getUserSigned, unsigned: { listInstitutionKeys: api.listInstitutionKeys } },
  is4xx: () => true,
}));

import queryClient from "@/lib/queryClient";
import { countersigned, sealed, signed, signer, type Signer } from "./fixtures";
import { isAnchored } from "./ledger";
import { protect, verifyRecord } from "./verifyRecord";

const origin = "http://localhost:4173";
const user = { name: "Ada Lovelace", email: "", country: "GB" };

let signUp: Signer;
let enrolled: Signer;
let org: Signer;
let account: UserSigned;

beforeAll(async () => {
  [signUp, enrolled, org] = await Promise.all([signer(), signer(), signer()]);
  account = { id: "u1", ...(await signed(signUp, user, "metacensus.v1.User", { origin })) };
});

const listed = (by: Signer, extra: Partial<KeyRecord> = {}): KeyRecord => ({
  id: `key:${by.keyId}`,
  publicKey: by.publicKey,
  credentialId: "c",
  userId: "u1",
  ...extra,
});

const statement = async (by: Signer, description = "Creatine improves short-term memory."): Promise<PropSigned> => ({
  id: "s1",
  authorId: "u1",
  ...(await signed(by, { topicId: "t1", type: Prop_Type.Statement, description }, "metacensus.v1.Prop", { origin })),
});

beforeEach(() => {
  queryClient.clear();
  vi.clearAllMocks();
  api.listUserKeys.mockResolvedValue([listed(enrolled)]);
  api.getUserSigned.mockResolvedValue(account);
  api.listInstitutionKeys.mockResolvedValue([{ keyId: org.keyId, publicKey: org.publicKey }]);
  api.healthcheck.mockResolvedValue({ status: "ok", ledger: false });
});

describe("protect", () => {
  it("checks a record against a key the signer enrolled, reading the signer's keys once for every record", async () => {
    const records = await Promise.all([statement(enrolled, "One"), statement(enrolled, "Two"), statement(enrolled, "Three")]);
    expect(await Promise.all(records.map((record) => protect(record, "metacensus.v1.Prop", "u1", origin)))).toEqual([
      ["user-signature"],
      ["user-signature"],
      ["user-signature"],
    ]);
    expect(await protect(records[0], "metacensus.v1.Prop", "u1", origin)).toEqual(["user-signature"]);
    expect(api.listUserKeys).toHaveBeenCalledOnce();
    expect(api.listUserKeys).toHaveBeenCalledWith({ userId: "u1" });
    expect(api.listInstitutionKeys).not.toHaveBeenCalled();
  });

  it("recovers the sign-up key, which the key list leaves out, from the signature on the member's own record", async () => {
    api.listUserKeys.mockResolvedValue([]);
    expect(await protect(await statement(signUp), "metacensus.v1.Prop", "u1", origin)).toEqual(["user-signature"]);
    expect(api.getUserSigned).toHaveBeenCalledWith({ userId: "u1" });
  });

  it("checks the record against its named signer's keys alone", async () => {
    api.listUserKeys.mockImplementation(async ({ userId }) => (userId === "u1" ? [listed(enrolled)] : []));
    api.getUserSigned.mockImplementation(async ({ userId }) => (userId === "u1" ? account : { id: userId }));
    expect(await protect(await statement(enrolled), "metacensus.v1.Prop", "u2", origin)).toEqual([]);
    expect(api.listUserKeys).toHaveBeenCalledWith({ userId: "u2" });
  });

  it("drops a removed key", async () => {
    api.listUserKeys.mockResolvedValue([{ id: "key:1", removal: { userId: "u1", recorded: "2026-12-02T00:00:00Z" } } as KeyRecord]);
    expect(await protect(await statement(enrolled), "metacensus.v1.Prop", "u1", origin)).toEqual([]);
  });

  it("reads the keys again once for a key they lack, then counts it unverified", async () => {
    const record = await statement(enrolled);
    api.listUserKeys.mockResolvedValueOnce([]);
    expect(await protect(record, "metacensus.v1.Prop", "u1", origin)).toEqual(["user-signature"]);

    queryClient.clear();
    api.listUserKeys.mockClear().mockResolvedValue([]);
    expect(await protect(record, "metacensus.v1.Prop", "u1", origin)).toEqual([]);
    expect(api.listUserKeys).toHaveBeenCalledTimes(2);
  });

  it("keeps the sign-up key when the key list fails, and the listed keys when the member's record does", async () => {
    api.listUserKeys.mockRejectedValue(new ApiError("GET", "/user/u1/key", 500, ""));
    expect(await protect(await statement(signUp), "metacensus.v1.Prop", "u1", origin)).toEqual(["user-signature"]);

    queryClient.clear();
    api.listUserKeys.mockResolvedValue([listed(enrolled)]);
    api.getUserSigned.mockRejectedValue(new ApiError("GET", "/user/u1", 500, ""));
    expect(await protect(await statement(enrolled), "metacensus.v1.Prop", "u1", origin)).toEqual(["user-signature"]);
  });

  it("counts a key read that fails as unverified", async () => {
    api.listUserKeys.mockRejectedValue(new ApiError("GET", "/user/u1/key", 500, ""));
    api.getUserSigned.mockRejectedValue(new ApiError("GET", "/user/u1", 500, ""));
    expect(await protect(await statement(enrolled), "metacensus.v1.Prop", "u1", origin)).toEqual([]);
  });

  it("reads no keys for an unsigned record, or one with no signer", async () => {
    const { userSignature: _, ...unsigned } = await statement(enrolled);
    expect(await protect(unsigned, "metacensus.v1.Prop", "u1", origin)).toEqual([]);
    expect(await protect(await statement(enrolled), "metacensus.v1.Prop", undefined, origin)).toEqual([]);
    expect(api.listUserKeys).not.toHaveBeenCalled();
  });

  it("reads no keys for a removed record, or one signed as another type", async () => {
    const record = await statement(enrolled);
    expect(await protect({ ...record, content: undefined, removal: { userId: "u1", recorded: "2026-12-02T00:00:00Z" } }, "metacensus.v1.Prop", "u1", origin)).toEqual([]);
    expect(await protect(record, "metacensus.v1.Vote", "u1", origin)).toEqual([]);
    expect(api.listUserKeys).not.toHaveBeenCalled();
    expect(api.getUserSigned).not.toHaveBeenCalled();
  });

  it("checks a countersignature against the organization's keys, each under the keyId its key thumbprints to", async () => {
    const record = await statement(enrolled);
    const countersignedRecord = { ...record, institutionalSignature: await countersigned(org, record.userSignature!, record.interpretation!) };
    api.listInstitutionKeys.mockResolvedValue([{ keyId: "not-its-own", publicKey: org.publicKey }]);
    expect(await protect(countersignedRecord, "metacensus.v1.Prop", "u1", origin)).toEqual(["user-signature", "org-signature"]);

    queryClient.clear();
    api.listInstitutionKeys.mockResolvedValue([{ keyId: org.keyId, publicKey: enrolled.publicKey }]);
    expect(await protect(countersignedRecord, "metacensus.v1.Prop", "u1", origin)).toEqual([]);
  });
});

describe("verifyRecord", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { location: { origin } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("checks a record against its author's keys, read as the type it is asked for", async () => {
    const record = await statement(enrolled);
    expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual(["user-signature"]);
    expect(api.listUserKeys).toHaveBeenCalledWith({ userId: "u1" });
    expect(await verifyRecord(record, "metacensus.v1.Vote")).toEqual([]);
    expect(await verifyRecord(record, "metacensus.v1.Unknown")).toEqual([]);
  });

  it("checks a vote against its voter's keys", async () => {
    const content = { userId: "u1", topicId: "t1", propId: "s1", position: 1 };
    const vote = { id: "v1", ...(await signed(enrolled, content, "metacensus.v1.Vote", { origin })) };
    expect(await verifyRecord(vote, "metacensus.v1.Vote")).toEqual(["user-signature"]);
    expect(api.listUserKeys).toHaveBeenCalledWith({ userId: "u1" });
  });

  it("reads no keys for a record with no signer or no signature", async () => {
    const { authorId: _, ...anonymous } = await statement(enrolled);
    const { userSignature: __, ...unsigned } = await statement(enrolled);
    expect(await verifyRecord(anonymous, "metacensus.v1.Prop")).toEqual([]);
    expect(await verifyRecord(unsigned, "metacensus.v1.Prop")).toEqual([]);
    expect(api.listUserKeys).not.toHaveBeenCalled();
  });

  it("checks a sealed record against the organization's keys alone", async () => {
    const file = { id: "f1", sha256: "ab".repeat(32), name: "a.pdf", publicationVersionId: "v1", authorId: "u1", recorded: "2026-12-01T09:00:00Z" };
    const record = await sealed(org, file, "metacensus.v1.PublicationFile");
    expect(await verifyRecord(record, "metacensus.v1.PublicationFile")).toEqual(["org-signature"]);
    expect(api.listUserKeys).not.toHaveBeenCalled();
  });

  it("draws a record carrying both a user signature and a seal by its seal alone", async () => {
    const record = await sealed(org, await statement(enrolled), "metacensus.v1.Prop");
    expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual(["org-signature"]);
    expect(api.listUserKeys).not.toHaveBeenCalled();
  });

  describe("an anchored record", () => {
    beforeEach(() => {
      api.healthcheck.mockResolvedValue({ status: "ok", ledger: true });
    });

    const vote = async () => ({ id: "v1", ...(await signed(enrolled, { userId: "u1", topicId: "t1", propId: "s1", position: 1 }, "metacensus.v1.Vote", { origin })) });

    it("draws the ledger's mark beside its signature where the server keeps a ledger, reading Healthcheck once", async () => {
      expect(await verifyRecord(await statement(enrolled), "metacensus.v1.Prop")).toEqual(["user-signature", "hash-chain"]);
      expect(await verifyRecord(await vote(), "metacensus.v1.Vote")).toEqual(["user-signature", "hash-chain"]);
      expect(api.healthcheck).toHaveBeenCalledOnce();
    });

    it("draws as signed where the server keeps no ledger", async () => {
      api.healthcheck.mockResolvedValue({ status: "ok", ledger: false });
      expect(await verifyRecord(await statement(enrolled), "metacensus.v1.Prop")).toEqual(["user-signature"]);
    });

    it("draws as signed where the healthcheck fails", async () => {
      api.healthcheck.mockRejectedValue(new ApiError("GET", "/healthcheck", 500, ""));
      expect(await verifyRecord(await statement(enrolled), "metacensus.v1.Prop")).toEqual(["user-signature"]);
    });

    it("draws as signed where the healthcheck answers without the field", async () => {
      api.healthcheck.mockResolvedValue({ status: "ok" });
      expect(await verifyRecord(await statement(enrolled), "metacensus.v1.Prop")).toEqual(["user-signature"]);
    });

    it("draws nothing once removed, or unverified, and reads no healthcheck for it", async () => {
      const record = await statement(enrolled);
      const removed = { ...record, content: undefined, removal: { userId: "u1", recorded: "2026-12-02T00:00:00Z" } };
      expect(await verifyRecord(removed, "metacensus.v1.Prop")).toEqual([]);
      api.listUserKeys.mockResolvedValue([]);
      expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual([]);
      expect(api.healthcheck).not.toHaveBeenCalled();
    });

    it("remembers a failed healthcheck for a minute, asking again after it", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const record = await statement(enrolled);
        api.healthcheck.mockRejectedValue(new ApiError("GET", "/healthcheck", 500, ""));
        expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual(["user-signature"]);
        expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual(["user-signature"]);
        expect(api.healthcheck).toHaveBeenCalledOnce();

        api.healthcheck.mockResolvedValue({ status: "ok", ledger: true });
        vi.advanceTimersByTime(59_000);
        expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual(["user-signature"]);
        expect(api.healthcheck).toHaveBeenCalledOnce();

        vi.advanceTimersByTime(2_000);
        expect(await verifyRecord(record, "metacensus.v1.Prop")).toEqual(["user-signature", "hash-chain"]);
        expect(api.healthcheck).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it("leaves a sealed record as it was, reading no healthcheck for it", async () => {
      expect(await verifyRecord(await sealed(org, await statement(enrolled), "metacensus.v1.Prop"), "metacensus.v1.Prop")).toEqual(["org-signature"]);
      expect(api.healthcheck).not.toHaveBeenCalled();
    });
  });

  describe("isAnchored", () => {
    const route = (response: string, form: string) => ({ signed: true, response, form });

    it("reads the form of the signed routes answering the type's Signed record", () => {
      expect(isAnchored("metacensus.v1.Prop")).toBe(true);
      expect(isAnchored("metacensus.v1.Prop", [route("PropSigned", "Signed")])).toBe(false);
      expect(isAnchored("metacensus.v1.Prop", [route("TopicSigned", "Anchored")])).toBe(false);
    });

    it("reads a type whose signed routes disagree as not anchored", () => {
      expect(isAnchored("metacensus.v1.Prop", [route("PropSigned", "Anchored"), route("PropSigned", "Signed")])).toBe(false);
    });
  });
});
