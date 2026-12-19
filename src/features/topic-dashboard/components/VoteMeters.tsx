import { Meter } from "@metacensus/library-ui";
import type { VoteSigned } from "@metacensus/library-api";
import { voteMeters } from "../model";

const VoteMeters = ({ votes }: { votes: readonly VoteSigned[] }) => {
  const meters = voteMeters(votes);
  return meters.length === 0 ? (
    <p className="text-sm text-muted-foreground">No votes cast yet.</p>
  ) : (
    <div className="flex flex-col gap-2">
      {meters.map((meter) => (
        <Meter key={meter.label} {...meter} />
      ))}
    </div>
  );
};

export default VoteMeters;
