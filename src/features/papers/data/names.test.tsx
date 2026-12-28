import { PaperNames } from "@metacensus/library-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { publicationsOf } from "../model/names";
import { papersQuery, type PaperRow } from "./queries";
import { useTopicPapers } from "./names";

const row = (id: string, recorded: string, title: string): PaperRow =>
  ({
    id,
    recorded,
    publicationId: `pub:${id}`,
    publication: {
      id: `pub:${id}`,
      title,
      published: { year: "2023", month: "Mar", day: "4", season: "", medlineDate: "" },
      authors: [{ family: "Smith", given: "A", literal: "" }],
      identifiers: [],
    },
  }) as unknown as PaperRow;

const rows = [row("papr:1", "2024-01-01", "Dose"), row("papr:2", "2024-02-01", "Sleep")];

function Names() {
  const { name } = useTopicPapers("topc:1");
  return <p>{["papr:1", "papr:2", "papr:9"].map(name).join(" | ")}</p>;
}

describe("useTopicPapers", () => {
  it("reads two papers of one year and author apart, and an unknown id as no year and its id", () => {
    const client = new QueryClient();
    client.setQueryData(papersQuery("topc:1").queryKey, rows);
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <PaperNames papers={publicationsOf(rows)}>
          <Names />
        </PaperNames>
      </QueryClientProvider>,
    );
    expect(html).toMatch(/2023a\sSmith \| 2023b\sSmith \| n\.d\.\spapr:9/);
  });
});
