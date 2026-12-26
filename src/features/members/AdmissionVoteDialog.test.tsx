import { Prop_Type, Vote_Position, type VoteSigned } from "@metacensus/library-api";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/date";
import { MAJORITY_RULE } from "../topic-dashboard/model/tally";
import { WhoIsAsking } from "./AdmissionVoteDialog";
import { selfAskLine, type Admission } from "./admissions";

const admission = (authorId: string, description: string) =>
  ({
    id: "p1",
    authorId,
    recorded: "2026-03-05T00:00:00Z",
    content: { topicId: "t1", type: Prop_Type.UserAdmit, description, target: { userId: "u3" } },
  }) as Admission;
const user = { id: "u3", recorded: "2026-01-02T00:00:00Z", name: "Cy", email: "cy@example.org", country: "GB" };
const vote = (userId: string, position: Vote_Position) =>
  ({ id: `v${userId}`, recorded: "2026-03-06T00:00:00Z", content: { topicId: "t1", propId: "p1", userId, position, explanation: "", citations: [] } }) as VoteSigned;
const members = [{ id: "u1" }, { id: "u2" }];
const render = (a: Admission, u: typeof user | null = user, votes: VoteSigned[] = []) =>
  renderToStaticMarkup(<WhoIsAsking admission={a} name="Cy" user={u ?? undefined} proposer="Ada" votes={votes} members={members} />);

describe("WhoIsAsking", () => {
  it("shows the person, their note as a quote, the tally and the rule", () => {
    const markup = render(admission("u3", "I screen sleep papers."), user, [vote("u1", Vote_Position.For), vote("u2", Vote_Position.Abstain)]);
    expect(markup).toContain("Cy");
    expect(markup).toContain("United Kingdom");
    expect(markup).toContain(formatDate(user.recorded));
    expect(markup).toMatch(/<blockquote[^>]*>I screen sleep papers\.<\/blockquote>/);
    expect(markup).toContain("Their note");
    expect(markup).toMatch(/1 admit, 0 do not admit, 1 abstain\./);
    expect(markup).toContain(MAJORITY_RULE);
    expect(markup).not.toMatch(/passes|admits them/);
  });

  it("says there is no note when the ask carries only its default line", () => {
    const markup = render(admission("u3", selfAskLine({ id: "u3", name: "Cy" })));
    expect(markup).toContain("No note.");
    expect(markup).not.toContain("<blockquote");
  });

  it("shows another member's reason with its proposer", () => {
    const markup = render(admission("u1", "Cy screens papers."));
    expect(markup).toContain("Why they were proposed");
    expect(markup).toContain("Cy screens papers.");
    expect(markup).toContain("Ada");
  });

  it("leaves country and date unavailable while the user is unread", () => {
    expect(render(admission("u3", "x"), null)).toContain("Not available");
  });
});
