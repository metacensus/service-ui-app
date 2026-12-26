import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { useProtocol } from "@/features/protocol";
import { codedFailure } from "@/test/codedFailure";
import { failed, loaded, pending } from "../queryFixtures";
import Protocol from "./Protocol";

const noop = () => {};
type Query = ReturnType<typeof useProtocol>;
const saved = { id: "prtc:1", topicId: "t1", sections: [{ sectionId: "psec:1", title: "PICO", elements: [{}, {}] }] };
const render = (query: Query = loaded(saved) as Query, member = true) =>
  renderToStaticMarkup(<Protocol protocolQuery={query} onCreate={noop} onView={noop} onEdit={noop} member={member} />);

describe("Protocol", () => {
  it("is loading while the protocol is pending", () => {
    expect(render(pending() as Query)).toContain("Loading the protocol");
  });

  it("offers a retry when the protocol fails", () => {
    const html = render(failed() as Query);
    expect(html).toContain("Could not load the protocol.");
    expect(html).toContain("Try again");
  });

  it("says protocols are not available when the read answers 503 coded unavailable", () => {
    const unavailable = codedFailure("GET", "/protocol", 503, "unavailable");
    const html = render({ ...failed(), error: unavailable } as Query);
    expect(html).toContain("Protocols are not available yet.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("Could not load the protocol.");
  });

  it("offers to create one when there is none", () => {
    const html = render(loaded(null) as Query);
    expect(html).toContain("Create protocol");
    expect(html).not.toContain("Edit protocol");
  });

  it("views and edits the protocol it has", () => {
    const html = render();
    expect(html).toContain("PICO");
    expect(html).toContain("2 elements");
    expect(html).toContain("View protocol");
    expect(html).toContain("Edit protocol");
  });

  it("offers a non-member only the view", () => {
    const html = render(undefined, false);
    expect(html).toContain("View protocol");
    expect(html).not.toContain("Edit protocol");
    const none = render(loaded(null) as Query, false);
    expect(none).toContain("This topic has no protocol yet.");
    expect(none).not.toContain("Create protocol");
  });
});
