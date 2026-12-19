import { useMemo } from "react";
import type { VoteSigned } from "@metacensus/library-api";
import { citationsFromVotes } from "./statementCitations";

export const StatementHeatmap = ({
  statement = "",
  votes = [],
}: {
  statement: string;
  votes: readonly VoteSigned[];
}) => {
  const citations = useMemo(() => citationsFromVotes(votes), [votes]);

  const statementAsArray = statement.split("");

  const hue = 255;

  return (
    <div>
      <p className="tracking-wide">
        {statementAsArray.map((char, index) => {
          // how many times is this index in a citation? half-open [start, end)
          const weight = citations.reduce((acc, citation) => {
            if (index >= citation.start && index < citation.end) {
              return acc + 1;
            }
            return acc;
          }, 0);

          const lightness =
            citations.length === 0 || weight === 0
              ? 100
              : Math.max(
                  15,
                  Math.min(90, 100 - (weight / citations.length) * 70)
                );

          return (
            <span
              key={index}
              style={{
                backgroundColor: `hsla(${hue}, 100%, ${lightness}%, 0.5)`,
              }}
            >
              {char}
            </span>
          );
        })}
      </p>
    </div>
  );
};
