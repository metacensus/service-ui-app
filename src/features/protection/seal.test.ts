import type { PublicationFile } from "@metacensus/library-api";
import { beforeAll, describe, expect, it } from "vitest";
import { sealed, signer, type Signer } from "./fixtures";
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
});
