import { encodeBase64 } from "@metacensus/library-api";
import { encode } from "uqr";
import { describe, expect, it } from "vitest";

import { addKeyLink, LINK_CREDENTIALS, linkTo, mintRequestId, readAddKeyLink } from "./link";

const bytes = (length: number, fill: number) => encodeBase64(new Uint8Array(length).fill(fill), true);

describe("mintRequestId", () => {
  it("is 32 random bytes in unpadded base64url, new each time", () => {
    const id = mintRequestId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mintRequestId()).not.toBe(id);
  });
});

describe("linkTo", () => {
  const credentials = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ credentialId: bytes(16, i), keyId: `k${i}` }));

  it("carries the account's handle and every credential id of an account holding few", () => {
    const items = credentials(2);
    expect(linkTo("r", "u1", { userHandle: "aGFuZGxl", items })).toEqual({
      id: "r",
      userId: "u1",
      userHandle: "aGFuZGxl",
      credentialIds: items.map((item) => item.credentialId),
    });
  });

  it(`carries the ${LINK_CREDENTIALS} most recent of an account holding more`, () => {
    const items = credentials(LINK_CREDENTIALS + 3);
    expect(linkTo("r", "u1", { userHandle: "aGFuZGxl", items }).credentialIds).toEqual(
      items.slice(3).map((item) => item.credentialId)
    );
  });
});

describe("addKeyLink and readAddKeyLink", () => {
  const id = mintRequestId();
  const userHandle = bytes(32, 7);
  const credentialIds = [bytes(16, 1), bytes(64, 2)];
  const link = { id, userId: "user:42", userHandle, credentialIds };
  const fragment = (...segments: string[]) => `#${segments.join(".")}`;
  const user = encodeBase64(new TextEncoder().encode("user:42"), true);

  it("carries the request, the account, its handle and its credential ids in the fragment, each base64url", () => {
    expect(addKeyLink("https://app.example", link)).toBe(
      `https://app.example/add-key${fragment(id, user, userHandle, ...credentialIds)}`
    );
  });

  it.each(["u1", "user:42", "a.b/c#d", "Zoë"])("reads back the link it built, for the account %s", (userId) => {
    const url = new URL(addKeyLink("https://app.example", { ...link, userId }));
    expect(readAddKeyLink(url.hash)).toEqual({ ...link, userId });
  });

  it("reads a credential id of 1,023 bytes", () => {
    const longest = bytes(1_023, 1);
    expect(readAddKeyLink(fragment(id, user, userHandle, longest))?.credentialIds).toEqual([longest]);
  });

  it("reads a handle of 1 and of 64 bytes", () => {
    for (const handle of [bytes(1, 1), bytes(64, 1)])
      expect(readAddKeyLink(fragment(id, user, handle, ...credentialIds))?.userHandle).toBe(handle);
  });

  it.each([
    ["an empty fragment", ""],
    ["a link of the request and account alone", `${id}.dTE`],
    ["no credential id", fragment(id, user, userHandle).slice(1)],
    [`more than ${LINK_CREDENTIALS} credential ids`, fragment(id, user, userHandle, ...Array<string>(LINK_CREDENTIALS + 1).fill("AQ")).slice(1)],
    ["an empty credential id", fragment(id, user, userHandle, "AQ", "").slice(1)],
    ["a credential id that is not base64url", fragment(id, user, userHandle, "A+/").slice(1)],
    ["a credential id of no whole byte", fragment(id, user, userHandle, "A").slice(1)],
    ["an empty handle", fragment(id, user, "", "AQ").slice(1)],
    ["a credential id over 1,023 bytes", fragment(id, user, userHandle, bytes(1_024, 1)).slice(1)],
    ["a handle over 64 bytes", fragment(id, user, bytes(65, 1), "AQ").slice(1)],
    ["a padded handle", fragment(id, user, "AQ==", "AQ").slice(1)],
    ["an empty account", fragment(id, "", userHandle, "AQ").slice(1)],
    ["an account that is not UTF-8", fragment(id, bytes(1, 0xff), userHandle, "AQ").slice(1)],
    ["a percent-encoded account", fragment(id, "user%3A42", userHandle, "AQ").slice(1)],
    ["a shortened id", fragment(id.slice(1), user, userHandle, "AQ").slice(1)],
  ])("reads %s as no link", (_, hash) => {
    expect(readAddKeyLink(`#${hash}`)).toBeUndefined();
  });

  it(`fits a QR code of version 27, 125 modules across, with a 64-byte handle and ${LINK_CREDENTIALS} credential ids of 64 bytes`, () => {
    const full = addKeyLink("https://app.metacensus.example", {
      id,
      userId: `user:${"0".repeat(36)}`,
      userHandle: bytes(64, 3),
      credentialIds: Array.from({ length: LINK_CREDENTIALS }, (_, i) => bytes(64, i)),
    });
    expect(full.length).toBe(1_095);
    expect(encode(full, { ecc: "M", border: 0 })).toMatchObject({ version: 27, size: 125 });
  });
});
