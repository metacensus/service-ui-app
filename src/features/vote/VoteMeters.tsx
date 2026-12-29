import { counted, Meter } from "@metacensus/library-ui";
import type { Member, PropSigned, VoteSigned } from "@metacensus/library-api";
import type { ComponentProps } from "react";
import { tally } from "@/features/topic-dashboard/model/tally";

const positions = [
  { key: "for", label: "For", tone: "positive" },
  { key: "against", label: "Against", tone: "problem" },
  { key: "abstain", label: "Abstain", tone: "neutral" },
] as const;

/**
 * The meters for `prop`: each position's count out of the members who could vote on it, counted as `tally` counts them; or,
 * when no member's vote stands, the sentence that says why there is nothing to show.
 */
export function voteMeters(prop: PropSigned, votes: readonly VoteSigned[], members: readonly Member[]) {
  const counts = tally(prop, votes, members);
  if (counts.for + counts.against + counts.abstain === 0) {
    const cast = votes.some((vote) => !vote.removal && vote.content?.propId === prop.id);
    return { empty: cast ? "No member has voted yet." : "No votes cast yet." };
  }
  return {
    meters: positions.map(({ key, label, tone }) => ({
      label,
      value: counts[key],
      max: counts.eligible,
      valueText: `${counts[key]} of ${counted(counts.eligible, "member", "members")}`,
      tone,
    }) satisfies ComponentProps<typeof Meter>),
  };
}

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
