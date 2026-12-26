import { Meter } from "@metacensus/library-ui";
import type { Member, PropSigned, VoteSigned } from "@metacensus/library-api";
import { voteMeters } from "../model";

/** The word every card waits for its votes and members with. */
export const tallyLoading = "Loading the tally";

/** The sentence every card gives when the members its votes are counted out of cannot be read; `detail` is the error's message. */
export const membersFailure = (detail: string) => `Could not load the members the votes are counted out of: ${detail}`;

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
