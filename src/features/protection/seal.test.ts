import type { PublicationFile } from "@metacensus/library-api";
import { beforeAll, describe, expect, it } from "vitest";
import { sealed, signer, type Signer } from "./fixtures";
import { decodePublicKey, keyId } from "@metacensus/library-api/signing";
import { sealProtectionsOf } from "./seal";

const type = "metacensus.v1.PublicationFile";
const file: PublicationFile = {
  id: "f1",
  recorded: "2026-12-01T09:00:00Z",
  authorId: "u1",
  publicationVersionId: "v1",
  sha256: "ab".repeat(32),
  name: "Rivera 2024 accepted.pdf",
};

let org: Signer;
let other: Signer;

beforeAll(async () => {
  [org, other] = await Promise.all([signer(), signer()]);
});

const directory = () => new Map([[org.keyId, org.keys.publicKey]]);

describe("sealProtectionsOf", () => {
  it("shows one organization key for a record its seal covers, under the organization's key", async () => {
    expect(await sealProtectionsOf(await sealed(org, file, type), type, directory())).toEqual(["org-signature"]);
  });

  it("shows nothing for a record with no seal", async () => {
    expect(await sealProtectionsOf(file, type, directory())).toEqual([]);
  });

  it("shows nothing once the record changed after it was sealed", async () => {
    const record = await sealed(org, file, type);
    const renamed = { ...record, name: "Rivera 2024 final.pdf" };
    expect(await sealProtectionsOf(renamed, type, directory())).toEqual([]);
  });

  it("shows nothing for a seal over another record, or another type", async () => {
    const record = await sealed(org, file, type);
    expect(await sealProtectionsOf({ ...record, id: "f2" }, type, directory())).toEqual([]);
    expect(await sealProtectionsOf(record, "metacensus.v1.Run", directory())).toEqual([]);
  });

  it("shows nothing for a key the directory lacks, or another organization's key under the same id", async () => {
    const record = await sealed(org, file, type);
    expect(await sealProtectionsOf(record, type, new Map())).toEqual([]);
    expect(await sealProtectionsOf(record, type, new Map([[org.keyId, other.keys.publicKey]]))).toEqual([]);
  });

  it("shows nothing for a seal whose content changed, or whose signature is not DER", async () => {
    const record = await sealed(org, file, type);
    const entries = [{ ...record.seal.content!.entries[0], sha256: "sha256:" + "0".repeat(64) }];
    expect(await sealProtectionsOf({ ...record, seal: { ...record.seal, content: { entries } } }, type, directory())).toEqual([]);
    const { institutionalSignature } = record.seal;
    const broken = { ...institutionalSignature!, assertion: { ...institutionalSignature!.assertion!, signature: "AA" } };
    expect(await sealProtectionsOf({ ...record, seal: { ...record.seal, institutionalSignature: broken } }, type, directory())).toEqual([]);
  });

  it("shows nothing when the set holds an entry beside the record's own", async () => {
    const record = await sealed(org, file, type);
    const entries = [...record.seal.content!.entries, { contentType: type, id: "f2", sha256: "sha256:" + "0".repeat(64) }];
    expect(await sealProtectionsOf({ ...record, seal: { ...record.seal, content: { entries } } }, type, directory())).toEqual([]);
  });
});

/** A file and its seal as the API's Go code writes them: `store.FileSealSet` signed by `signing.Seal` with a throwaway P-256 key, as protojson. */
const goKey = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEZdNiRC5_vBp_AKYkcNpOwHaEfbO5eQIWGoQWUvQAnIsDezSRjDrmAXDhytUXo3tPoWSNLvGLqsqn-GTSb7g5-Q";
const goFile = {
  publicationVersionId: "v1",
  sha256: "abababababababababababababababababababababababababababababababab",
  name: "Rivera 2024.pdf",
  id: "f1",
  recorded: "2026-12-01T09:00:00Z",
  authorId: "u1",
  seal: {
    content: {
      entries: [{ contentType: "metacensus.v1.PublicationFile", id: "f1", sha256: "sha256:f4f0703836804e5514c68a3fc98145d71c9ace4a4c7a0648d41b15bb3e9ff283" }],
    },
    interpretation: { spec: "metacensus.sig/2", contentType: "metacensus.v1.SealSet" },
    institutionalSignature: {
      keyId: "tQnVAn4TkHScBPrqDkOoY83H62ZqTdbUI1og-jGH5Ww",
      time: "2026-12-01T09:00:00Z",
      assertion: {
        authenticatorData: "NgbfD4T_kWgeVmLo7Zp2878ht4txlnpLWLewqgeatfIBAAAAAA",
        clientDataJson: "eyJ0eXBlIjoibWV0YWNlbnN1cy5zZWFsIiwiY2hhbGxlbmdlIjoiNy1WSWhCSEswYkdQOXJ5OTg2ZnFwVXN1TWxIUG1JZDZPRDRpMnBidl9HOCJ9",
        signature: "MEQCIAngIdJOsRVBSUVX33CRXPv9PzqcIM2pddxPXE2KGMpaAiBbDTFwNWDjGFfkl8CUkaWJYxHhaY4o_Ej_dGp9Zy0H1g",
      },
    },
  },
};

describe("sealProtectionsOf over a seal Go made", () => {
  it("shows one organization key, and nothing once the file changed", async () => {
    const key = await decodePublicKey(goKey);
    const directory = new Map([[await keyId(key), key]]);
    expect(await sealProtectionsOf(goFile, type, directory)).toEqual(["org-signature"]);
    expect(await sealProtectionsOf({ ...goFile, sha256: "cd".repeat(32) } as typeof goFile, type, directory)).toEqual([]);
  });
});
