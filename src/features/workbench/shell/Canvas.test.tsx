import { AnalysisMeasure_Kind, UnsignedClient } from "@metacensus/library-api";
import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createFake } from "../fake/fake";
import { TOPIC } from "../fake/fixtures";
import { fakeFetch } from "../fake/serve";
import { shelfOf } from "../shelf/fixtures";
import { SpecStore } from "../spec/store";
import type { SpecHandle } from "../spec/useSpec";
import Canvas from "./Canvas";

vi.mock("../your-data/useRunData", () => ({ useRunData: () => ({ data: undefined, error: null }) }));

describe("the canvas", () => {
  it("renders a previewed proposal as the spec in view", async () => {
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake()) });
    const store = new SpecStore(api, TOPIC);
    const latest = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    store.read({ spec: latest });
    store.preview({ question: "Risk by dose, adults", selection: { measure: AnalysisMeasure_Kind.RiskRatio } });
    const spec: SpecHandle = {
      view: store.view(),
      latest,
      content: store.content(),
      write: store.write,
      preview: store.preview,
      saving: false,
      notice: undefined,
      isPending: false,
      error: null,
      refetch: () => {},
    };
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <Canvas topicId={TOPIC} spec={spec} chat={{ fill: () => {}, explain: () => {} }} shelf={shelfOf()} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(markup).toMatch(/<h1[^>]*>Risk by dose, adults<\/h1>/);
    expect(markup).toContain("Risk ratio");
    expect(markup).toContain("was Odds ratio");
    expect(markup.match(/data-proposed/g)).toHaveLength(2);
    expect(markup).toMatch(/data-proposed[^>]*>.*Measure/);
    expect(markup).toMatch(/<p[^>]*data-proposed[^>]*>.*confirmed · rev 3/);
  });

  it("marks nothing while no proposal is previewed", async () => {
    const api = new UnsignedClient({ baseUrl: "", fetch: fakeFetch(createFake()) });
    const latest = await api.getAnalysisSpec({ topicId: TOPIC, analysisSpecId: "as2" });
    const store = new SpecStore(api, TOPIC);
    store.read({ spec: latest });
    const spec = { view: store.view(), latest, isPending: false, error: null } as unknown as SpecHandle;
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <Canvas topicId={TOPIC} spec={spec} chat={{ fill: () => {}, explain: () => {} }} shelf={shelfOf()} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(markup).not.toContain("data-proposed");
  });
});
