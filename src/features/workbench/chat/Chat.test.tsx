import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Chat } from "./Chat";
import type { AgentReply } from "./seam";
import { ChatThread, type ChatState, type Entry } from "./thread";

const said = (reply: AgentReply): Entry => ({ from: "agent", reply });

/** The chat over a thread holding `state`, folded open. */
const draw = (state: Partial<ChatState>) => {
  const chat = Object.assign(new ChatThread({ list: async () => [], send: async () => { throw new Error("unused"); } }), {
    getState: (): ChatState => ({ thread: [], composer: "", working: false, ...state }),
  });
  return renderToStaticMarkup(
    <Chat chat={chat} meta={null} folded={false} onFoldedChange={() => undefined} proposal={() => null} open={() => undefined} />,
  );
};

describe("the chat's thread", () => {
  it("draws an agent's Markdown as formatted text", () => {
    const html = draw({ thread: [said({ kind: "text", text: "Pool **three** studies:\n\n- Arm A\n- Arm B" })] });
    expect(html).toContain("<strong>three</strong>");
    expect(html).toMatch(/<ul[^>]*>.*<li[^>]*>Arm A/);
  });

  it("draws raw HTML in agent text as text", () => {
    const html = draw({ thread: [said({ kind: "text", text: "<img src=x onerror=alert(1)>" })] });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("draws an explanation's text as Markdown and its quote plain", () => {
    const html = draw({ thread: [said({ kind: "explanation", quote: { element: "Arm A", text: "**kept**" }, text: "It is **pooled**." })] });
    expect(html).toContain("<strong>pooled</strong>");
    expect(html).toContain("**kept**");
  });

  it("draws a failure line as plain text, and no entry says the agent will answer", () => {
    const html = draw({ thread: [{ from: "member", text: "Hi" }, said({ kind: "status", text: "Not sent: **x** and <b>y</b>" })] });
    expect(html).toContain("Not sent: **x** and &lt;b&gt;y&lt;/b&gt;");
    expect(html).not.toContain("<strong>");
    expect(html).not.toContain("will answer");
  });

  it("draws the working line while a reply is due, and none otherwise", () => {
    expect(draw({ thread: [{ from: "member", text: "Hi" }], working: true })).toContain("Stats agent is reading your message");
    expect(draw({ thread: [{ from: "member", text: "Hi" }] })).not.toContain("is reading your message");
  });
});
