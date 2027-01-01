import { describe, expect, it } from "vitest";

import { logInHref, returnPath, toLogIn } from "./returnPath";

describe("returnPath", () => {
  it.each([
    "/dashboard",
    "/topics/t1#keys",
    "/topics?x=1&y=2#a",
    "/topics/t%3A1/topic-papers",
    "/a//b",
    "/?next=//evil.example",
  ])("returns the app path %s", (path) => {
    expect(returnPath(path)).toBe(path);
  });

  it.each([
    ["nothing", undefined],
    ["a number", 7],
    ["an empty string", ""],
    ["a relative path", "dashboard"],
    ["an absolute URL", "https://evil.example/"],
    ["a scheme-relative URL", "//evil.example"],
    ["a scheme-relative URL with a backslash", "/\\evil.example"],
    ["a backslash pair", "\\\\evil.example"],
    ["a tab inside the slashes", "/\t/evil.example"],
    ["a newline inside the slashes", "/\n/evil.example"],
    ["a space", "/ /evil.example"],
    ["a script URL", "javascript:alert(1)"],
    ["a script URL after a slash", "/javascript:alert(1)\u0000"],
    ["a data URL", "data:text/html,x"],
  ])("sends %s to the dashboard", (_, raw) => {
    expect(returnPath(raw)).toBe("/dashboard");
  });
});

describe("toLogIn", () => {
  it("redirects to log-in carrying the path, search and hash", () => {
    expect(toLogIn("/topics/t1?a=1#keys").options).toMatchObject({
      to: "/log-in",
      search: { redirect: "/topics/t1?a=1#keys" },
    });
  });
});

describe("logInHref", () => {
  it("writes log-in's URL carrying the path, search and hash", () => {
    expect(logInHref("/topics/t1?a=1#keys")).toBe("/log-in?redirect=%2Ftopics%2Ft1%3Fa%3D1%23keys");
  });
});
