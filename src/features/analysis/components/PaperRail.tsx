import { Tabs, type NavLink } from "@metacensus/library-ui";
import { useRouterLink } from "@/lib/routerLink";
import { paperDone, type Asked, type Choices, type WalkQuestion } from "../model/review";

/** The question's papers in a row above the paper's form, the current one
 *  marked, each done one saying so, under a count of those done; choosing one
 *  opens its form. */
export function PaperRail({
  topicId,
  question,
  paperId,
  criteria,
  choices,
  name,
}: {
  topicId: string;
  question: WalkQuestion;
  paperId: string;
  criteria: readonly Asked[];
  choices: Choices;
  name: (paperId: string) => string;
}) {
  const routerLink = useRouterLink();
  const papers = question.paperIds.map((id) => ({ id, done: paperDone(criteria, choices, id) }));
  const done = papers.filter((paper) => paper.done).length;
  const n = papers.length;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-muted-foreground">
        {done} of {n} {n === 1 ? "paper" : "papers"} done
      </p>
      <Tabs
        label="Papers of this question"
        variant="secondary"
        links={papers.map(({ id, done }): NavLink => {
          const { href, linkProps } = routerLink(
            `/topics/${topicId}/topic-analysis/questions/${question.id}/papers/${id}`,
          );
          return { label: done ? `✓ ${name(id)} · done` : name(id), href, linkProps, current: id === paperId };
        })}
      />
    </div>
  );
}
