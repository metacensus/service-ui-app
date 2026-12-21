import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PaperPdf } from "../hooks/usePdfFile";
import EvidencePanel from "./EvidencePanel";

const render = (pdfUrl: PaperPdf) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <EvidencePanel pdfUrl={pdfUrl} source={null} />
    </QueryClientProvider>
  );

describe("EvidencePanel", () => {
  it("says the PDF is the publication's file where the run named none", () => {
    expect(render({ url: "/f.pdf", fromPublication: true })).toContain("The run did not record which file it read");
  });

  it("says nothing of the source where the run's own file is shown", () => {
    expect(render({ url: "/f.pdf" })).not.toContain("did not record which file");
  });
});
