import { Meter } from "@metacensus/library-ui";
import type { Member, PropSigned, VoteSigned } from "@metacensus/library-api";
import { voteMeters } from "../model";

type VoteMetersProps = {
  prop: PropSigned;
  votes: readonly VoteSigned[];
  /** The topic's members: each meter is out of those who could vote on `prop`. */
  members: readonly Member[];
};

const VoteMeters = ({ prop, votes, members }: VoteMetersProps) => {
  const meters = voteMeters(prop, votes, members);
  return meters.length === 0 ? (
    <p className="text-sm text-muted-foreground">
      {votes.some((vote) => !vote.removal) ? "No member has voted yet." : "No votes cast yet."}
    </p>
  ) : (
    <div className="flex flex-col gap-2">
      {meters.map((meter) => (
        <Meter key={meter.label} {...meter} />
      ))}
    </div>
  );
};

export default VoteMeters;
