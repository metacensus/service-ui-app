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
});

describe("taggedName", () => {
  it("puts the tag first, then the name isolated", () => {
    expect(taggedName("Ada", "u1")).toBe("u1 · \u2068Ada\u2069");
  });

  it("is the bare tag when the name is empty", () => {
    expect(taggedName("", "u1")).toBe("u1");
  });

  it("puts the real tag first whatever the name imitates or reverses", () => {
    const id = "user:01936f2a-7b3c-7d4e-8f90-a1b2c3d4e5f6";
    for (const name of ["Ada · 7a8b9c0d", "Ada\u202Efed4d3c"]) {
      const tagged = taggedName(name, id);
      expect(tagged.startsWith("c3d4e5f6 · \u2068")).toBe(true);
    }
  });

  it("strips the controls a name could use to close its isolate or reorder the text", () => {
    const tagged = taggedName("Ada\u2069\u202Exyz", "u1");
    expect(tagged).toBe("u1 · \u2068Adaxyz\u2069");
    expect(tagged.match(/\u2068/g)).toHaveLength(1);
    expect(tagged.match(/\u2069/g)).toHaveLength(1);
  });
});
