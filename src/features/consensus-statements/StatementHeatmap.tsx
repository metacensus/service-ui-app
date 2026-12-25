import { useMemo } from "react";
import type { VoteSigned } from "@metacensus/library-api";
import { citationsFromVotes } from "./statementCitations";

/** The statement in runs of equal weight: a run's weight is how many citations cover it. */
export const runsOf = (statement: string, citations: readonly { start: number; end: number }[]) => {
  const runs: { text: string; weight: number }[] = [];
  let at = 0;
  while (at < statement.length) {
    // Half-open [start, end): a citation covers the index when start <= index < end.
    const weightAt = (index: number) => citations.filter((c) => index >= c.start && index < c.end).length;
    const weight = weightAt(at);
    let end = at + 1;
    while (end < statement.length && weightAt(end) === weight) end += 1;
    runs.push({ text: statement.slice(at, end), weight });
    at = end;
  }
  return runs;
};

export const StatementHeatmap = ({
  statement = "",
  votes = [],
}: {
  statement: string;
  votes: readonly VoteSigned[];
}) => {
  const citations = useMemo(() => citationsFromVotes(votes), [votes]);
  const runs = useMemo(() => runsOf(statement, citations), [statement, citations]);

  return (
    <p className="tracking-wide">
      {runs.map(({ text, weight }, index) =>
        weight === 0 ? (
          text
        ) : (
          <span
            key={index}
            style={{
              backgroundColor: `color-mix(in srgb, var(--mc-fill-emphasis) ${Math.max(25, Math.round((weight / citations.length) * 100))}%, transparent)`,
            }}
          >
            {text}
          </span>
        )
      )}
    </p>
  );
};
