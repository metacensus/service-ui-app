import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CURRENT, OTHER, TopicFlowNavView } from "./TopicFlowNav";

vi.mock("@/components/shared/Link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

const links = (pathname: string) => {
  const html = renderToStaticMarkup(<TopicFlowNavView topicId="t1" pathname={pathname} />);
  return [...html.matchAll(/<a [^>]*class="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(([, classes, name]) => ({ name, classes }));
};

describe("the topic stage bar", () => {
  it("marks the current stage alone, and draws a stage before it as it draws one after", () => {
    const drawn = links("/topics/t1/topic-analysis");
    expect(drawn.filter((l) => l.classes.includes(CURRENT)).map((l) => l.name)).toEqual(["Analysis"]);
    for (const name of ["Dashboard", "Papers", "Extraction", "Workbench", "Statements"])
      expect(drawn.find((l) => l.name === name)!.classes).toContain(OTHER);
  });

  it("gives every link a 44px target", () => {
    for (const { classes } of links("/topics/t1/topic-dashboard")) expect(classes).toContain("min-h-11");
  });
});
