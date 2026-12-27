import { Notice } from "@metacensus/library-ui";
import { AskToJoin } from "./AskToJoin";
import { useAdmissions } from "./hooks";

/** On every topic page, a non-member's way in, with a note for the members; a member, and a read still pending or failed, see no band. */
export function JoinBand({ topicId }: { topicId: string }) {
  const { standing } = useAdmissions(topicId);
  if (standing !== "outside" && standing !== "asking") return null;
  return (
    <section aria-label="Join this topic" className="mt-4">
      <Notice tone="info">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <p>Only the topic&apos;s members vote on its statements and papers.</p>
          <AskToJoin topicId={topicId} withNote />
        </div>
      </Notice>
    </section>
  );
}
