import type { PaperRow } from "@/features/papers";
import { Prop_Type, type PropSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { failed, loaded, pending } from "../queryFixtures";
import Papers from "./Papers";

const paper = (id: string) => ({ id, topicId: "t1", publicationId: id, recorded: "", publication: { id, title: id } }) as PaperRow;
const screening = (type: Prop_Type, paperId: string, recorded = ""): PropSigned => ({
  id: `${type}-${paperId}`,
  authorId: "u1",
  recorded,
  content: { topicId: "t1", type, description: "", subject: { paperId } },
});

const render = (papers = loaded<PaperRow[]>([]), props = loaded<PropSigned[]>([]), member = true) =>
  renderToStaticMarkup(
    <Papers papersQuery={papers} screeningQuery={props} onBulkImport={() => {}} onSubmit={() => {}} member={member} />
  );

describe("Papers", () => {
  it("is loading while a read is pending", () => {
    expect(render(pending())).toContain("Loading the papers");
    expect(render(loaded([paper("p1")]), pending())).toContain("Loading the papers");
  });

  it("offers a retry when a read fails", () => {
    for (const html of [render(failed()), render(loaded([paper("p1")]), failed())]) {
      expect(html).toContain("Could not load the papers.");
      expect(html).toContain("Try again");
    }
  });

  it("offers adding papers to members only", () => {
    for (const label of ["Import from PubMed", "Add paper"]) {
      expect(render()).toContain(label);
      expect(render(loaded([]), loaded([]), false)).not.toContain(label);
    }
  });

  it("says when no paper is in, and to a non-member who adds them", () => {
    expect(render(loaded([]), loaded([]), false)).toContain("members add its papers.");
    expect(render()).toContain("No papers have been submitted");
  });

  it("counts the papers by their latest screening proposal, in the papers list's words", () => {
    const html = render(
      loaded([paper("p1"), paper("p2"), paper("p3"), paper("p4")]),
      loaded([
        screening(Prop_Type.PaperScreen, "p2"),
        // p3's latest is its title and abstract proposal, though full text was proposed first.
        screening(Prop_Type.PaperEligible, "p3", "2026-01-01T00:00:00Z"),
        screening(Prop_Type.PaperScreen, "p3", "2026-01-02T00:00:00Z"),
        screening(Prop_Type.PaperScreen, "p4"),
      ])
    );
    expect(html).toMatch(/No screening proposed<\/dt><dd[^>]*>1</);
    expect(html).toMatch(/Title and abstract proposed<\/dt><dd[^>]*>3</);
    expect(html).toMatch(/Full text proposed<\/dt><dd[^>]*>0</);
    expect(html).toContain("Import from PubMed");
    expect(html).toContain("Add paper");
  });
});
