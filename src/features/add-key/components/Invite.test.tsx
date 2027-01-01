import { encodeBase64 } from "@metacensus/library-api";
import { renderToString } from "react-dom/server";
import { encode } from "uqr";
import { describe, expect, it } from "vitest";

import { addKeyLink, LINK_CREDENTIALS, mintRequestId } from "../model/link";
import { Invite } from "./Invite";

const bytes = (length: number, fill: number) => encodeBase64(new Uint8Array(length).fill(fill), true);

/** The drawn width in CSS pixels of the code in `link`'s invite, and the modules across it, its quiet zone of 4 on each side included. */
function drawn(link: string) {
  const html = renderToString(<Invite link={link} />);
  return {
    html,
    width: Number(/<svg[^>]*style="width:(\d+)px/.exec(html)?.[1]),
    across: encode(link, { ecc: "M", border: 0 }).size + 8,
  };
}

describe("Invite", () => {
  it("draws a link of 10 credential ids of 64 bytes, version 27, at 3 pixels a module or more, and shows its text with it", () => {
    const link = addKeyLink("https://app.metacensus.example", {
      id: mintRequestId(),
      userId: `user:${"0".repeat(36)}`,
      userHandle: bytes(64, 3),
      credentialIds: Array.from({ length: LINK_CREDENTIALS }, (_, i) => bytes(64, i)),
    });
    const { html, width, across } = drawn(link);
    expect(across).toBe(133);
    expect(width).toBeGreaterThanOrEqual(across * 3);
    expect(html).toContain(`<code`);
    expect(html).toContain(link);
  });

  it("draws a short link at 3 pixels a module as well", () => {
    const link = "https://app.metacensus.example/add-key#a.b.c.d";
    const { width, across } = drawn(link);
    expect(width).toBe(across * 3);
  });

  it("shows a link of 10 credential ids of 240 bytes, over a code's capacity, as text below a line saying it is too long, with no code", () => {
    const link = addKeyLink("https://app.metacensus.example", {
      id: mintRequestId(),
      userId: `user:${"0".repeat(36)}`,
      userHandle: bytes(64, 3),
      credentialIds: Array.from({ length: LINK_CREDENTIALS }, (_, i) => bytes(240, i)),
    });
    expect(() => encode(link, { ecc: "M", border: 0 })).toThrow();
    const html = renderToString(<Invite link={link} />);
    expect(html).not.toContain("QR code of the link");
    expect(html.indexOf(link)).toBeGreaterThan(-1);
    expect(html.indexOf("too long for a QR code")).toBeLessThan(html.indexOf(link));
    expect(html).toContain("Copy link");
  });
});
