import { describe, expect, it } from "vitest";

import { addKeyLink, mintRequestId, readAddKeyLink } from "./link";

describe("mintRequestId", () => {
  it("is 32 random bytes in unpadded base64url, new each time", () => {
    const id = mintRequestId();
    expect(id).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(mintRequestId()).not.toBe(id);
  });
});

describe("addKeyLink and readAddKeyLink", () => {
  const id = mintRequestId();

  it("carries the request and the account in the fragment", () => {
    expect(addKeyLink("https://app.example", { id, userId: "u1" })).toBe(`https://app.example/add-key#${id}.u1`);
  });

  it.each(["u1", "user:42", "a.b/c#d"])("reads back the link it built, for the account %s", (userId) => {
    const link = new URL(addKeyLink("https://app.example", { id, userId }));
    expect(readAddKeyLink(link.hash)).toEqual({ id, userId });
  });

  it.each([
    ["an empty fragment", ""],
    ["no account", id],
    ["an empty account", `${id}.`],
    ["a shortened id", `${id.slice(1)}.u1`],
    ["an id of other characters", `${id.slice(1)}+.u1`],
    ["an account that is not percent-encoded", `${id}.%E0%A4%A`],
  ])("reads %s as no link", (_, hash) => {
    expect(readAddKeyLink(`#${hash}`)).toBeUndefined();
  });
});
