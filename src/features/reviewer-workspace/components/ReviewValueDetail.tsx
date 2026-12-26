"use client";

import { Card, DescriptionList, SourceRef, type Evidence } from "@metacensus/library-ui";
import type { ReviewSource } from "../data/reviewIndex";
import { passageSubject } from "../model/reviewEvidence";
import type { ValueRuleSet } from "../model/valueRules";
import { MigrationNote, RulesList } from "./data/drilldown/ValueRules";

type ReviewValueDetailProps = {
  evidence: Evidence;
  subject: string;
  value: string;
  /** The rules behind the value; undefined where no cell names one, which says nothing of whether one applied. */
  rules: ValueRuleSet | undefined;
  /** The document's sources, which a rule's passages are objects of. */
  sources: readonly ReviewSource[];
  /** What kind of item this is and where its source line sits. */
  meta: string;
};

const ReviewValueDetail = ({
  evidence,
  subject,
  value,
  rules,
  sources,
  meta,
}: ReviewValueDetailProps) => {
  const cited = evidence.links.some((link) => link.subject === subject);
  const items = [
    {
      label: "Value",
      value: (
        <>
          <SourceRef evidence={evidence} subject={subject}>
            {value}
          </SourceRef>
          {!cited && (
            <span data-testid="value-detail-quotes-empty">
              {" "}
              · no direct source citation
            </span>
          )}
        </>
      ),
    },
  ];

  return (
    <Card
      as="section"
      level={2}
      title="Where the value comes from"
      meta={meta || undefined}
      className="[overflow-wrap:anywhere]"
    >
      <div data-testid="value-detail">
        <DescriptionList items={items} />
        {rules?.migration && (
          <section className="mt-4 border-t pt-4">
            <MigrationNote version={rules.migration} />
          </section>
        )}
        {rules && rules.groups.length > 0 && (
          <section className="mt-4 border-t pt-4">
            <h3 className="mb-2 text-base font-bold text-foreground">
              How the extraction reached {rules.several ? "these values" : "this value"}
            </h3>
            <RulesList
              groups={rules.groups}
              withoutRules={rules.withoutRules.length}
              total={rules.groups.reduce((n, g) => n + g.rowIndexes.length, rules.withoutRules.length)}
              shared={false}
              stated={rules.stated}
              missing={Boolean(rules.missing)}
              noun={rules.several ? "values" : "value"}
              shown={[]}
              column={(name) => rules.columns[name]}
              entity=""
              passage={(passage, where) => {
                const index = sources.indexOf(passage as ReviewSource);
                if (where.kind === "again")
                  return (
                    <p className="text-sm text-foreground">
                      <SourceRef evidence={evidence} subject={passageSubject(index)}>
                        {where.label}
                        <span className="sr-only">: “{passage.quote}”</span>
                      </SourceRef>
                    </p>
                  );
                return (
                  <p className="text-sm leading-6 text-foreground">
                    <span>“{passage.quote}”</span>{" "}
                    <span className="text-xs text-muted-foreground">{passage.location}</span>{" "}
                    <span className="text-xs font-semibold">
                      <SourceRef evidence={evidence} subject={passageSubject(index)}>
                        Show in paper
                      </SourceRef>
                    </span>
                  </p>
                );
              }}
            />
          </section>
        )}
      </div>
    </Card>
  );
};

export default ReviewValueDetail;
