import { describe, expect, it } from "vitest";
import { accountTag, taggedName } from "./accountTag";

describe("accountTag", () => {
  it("cuts a UUIDv7's random tail, after its kind", () => {
    expect(accountTag("user:01936f2a-7b3c-7d4e-8f90-a1b2c3d4e5f6")).toBe("c3d4e5f6");
  });

  it("tells apart two ids minted a millisecond apart", () => {
    expect(accountTag("01936f2a-7b3c-7d4e-8f90-a1b2c3d4e5f6")).not.toBe(accountTag("01936f2a-7b3d-7a11-9c02-5e6f7a8b9c0d"));
  });

  it("keeps a short id whole", () => {
    expect(accountTag("u1")).toBe("u1");
  });

  it("names an account by its name and tag", () => {
    expect(taggedName("Ada", "u1")).toBe("Ada · u1");
  });
});
