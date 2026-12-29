import { ToastProvider } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ProposeQuestion from "./ProposeQuestion";

describe("ProposeQuestion", () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <ProposeQuestion topicId="t" setDrawerOpen={() => {}} />
      </ToastProvider>
    </QueryClientProvider>
  );

  it("names the question as the dashboard does", () => {
    expect(html).toMatch(/<label[^>]*>Scientific question<\/label>/);
    expect(html).not.toContain("Meta Analysis");
  });

  it("gives the field a placeholder that does not repeat its label", () => {
    expect(html).toContain('placeholder="Does … affect …?"');
  });
});
