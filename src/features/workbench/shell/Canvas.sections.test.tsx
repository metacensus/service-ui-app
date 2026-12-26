import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { compareFixture } from "../compare/fixtures";
import { shelfOf } from "../shelf/fixtures";
import { draftFor } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";
import type { SectionProps } from "./section";

const { seen, section } = vi.hoisted(() => {
  const seen = new Map<string, SectionProps>();
  return { seen, section: (name: string) => ({ default: (props: SectionProps) => (seen.set(name, props), <i data-part={name} />) }) };
});
vi.mock("../shelf/Shelf", () => ({
  default: (props: SectionProps & { children: ReactNode }) => (seen.set("shelf", props), props.children),
}));
vi.mock("../your-data/YourData", () => section("your-data"));
vi.mock("../model-steps/ModelSteps", () => section("model-steps"));
vi.mock("../studies/Studies", () => section("studies"));
vi.mock("../result/Result", () => section("result"));

import Canvas from "./Canvas";

describe("the canvas's sections", () => {
  it("each reach the chat through the handle the canvas is given", () => {
    const view = { content: draftFor("run-1", "s001") };
    const spec = { view, latest: undefined, isPending: false, error: null } as unknown as SpecHandle;
    const chat = { fill: vi.fn(), explain: vi.fn() };
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Canvas topicId="t1" spec={spec} chat={chat} shelf={shelfOf()} />
      </QueryClientProvider>,
    );
    expect([...seen.keys()].sort()).toEqual(["model-steps", "result", "shelf", "studies", "your-data"]);
    for (const props of seen.values()) expect(props).toMatchObject({ topicId: "t1", view, spec, chat });
  });

  it("mounts Results first, the open result inside it, and the plan after it with a finished result in view", () => {
    const [complete] = compareFixture().analyses;
    seen.clear();
    const spec = { view: { content: draftFor("run-1", "s001") }, latest: undefined, isPending: false, error: null } as unknown as SpecHandle;
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Canvas topicId="t1" spec={spec} chat={{ fill: vi.fn(), explain: vi.fn() }} shelf={{ ...shelfOf([complete!]), selected: complete }} />
      </QueryClientProvider>,
    );
    expect([...seen.keys()]).toEqual(["shelf", "result", "your-data", "model-steps", "studies"]);
  });

  it("draws Your data, a hairline and the model in one Data and model section, in no grid", () => {
    const spec = { view: { content: draftFor("run-1", "s001") }, latest: undefined, isPending: false, error: null } as unknown as SpecHandle;
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <Canvas topicId="t1" spec={spec} chat={{ fill: vi.fn(), explain: vi.fn() }} shelf={shelfOf()} />
      </QueryClientProvider>,
    );
    expect(html.match(/<h2[^>]*>Data and model<\/h2>/g)).toHaveLength(1);
    const section = html.slice(html.indexOf(">Data and model<"), html.indexOf('data-part="studies"'));
    expect(section.indexOf('data-part="your-data"')).toBeLessThan(section.indexOf("<hr"));
    expect(section.indexOf("<hr")).toBeLessThan(section.indexOf('data-part="model-steps"'));
    expect(html).not.toContain("grid-cols");
  });
});
