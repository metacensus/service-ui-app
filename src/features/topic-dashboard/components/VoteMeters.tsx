import { Meter } from "@metacensus/library-ui";
import type { Member, PropSigned, VoteSigned } from "@metacensus/library-api";
import { voteMeters } from "../model";

export const tallyLoading = "Loading the tally";

const failure = (what: string, detail?: string) => (detail ? `${what}: ${detail}` : what);

export const membersFailure = (detail?: string) => failure("Could not load the members the votes are counted out of", detail);

export const votesFailure = (detail?: string) => failure("Could not load the votes", detail);

type VoteMetersProps = {
  prop: PropSigned;
  votes: readonly VoteSigned[];
  /** The topic's members: each meter is out of those who could vote on `prop`. */
  members: readonly Member[];
};

const VoteMeters = ({ prop, votes, members }: VoteMetersProps) => {
  const { meters, empty } = voteMeters(prop, votes, members);
  return meters ? (
    <div className="flex flex-col gap-2">
      {meters.map((meter) => (
        <Meter key={meter.label} {...meter} />
      ))}
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">{empty}</p>
  );
};

export default VoteMeters;
