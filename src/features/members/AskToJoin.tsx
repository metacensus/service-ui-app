import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { Button, StatusChip } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { proposeAdmissionMutation, selfAdmission } from "./admissions";
import { useAdmissions } from "./hooks";

/**
 * A non-member's way into a topic: a `UserAdmit` prop naming themself, which
 * the members vote on.
 * In a table row (`inRow`) the line beside the button speaks only while the press runs or after a cancel, so a column of buttons stays quiet before one is pressed.
 */
export function AskToJoin({ topicId, inRow = false }: { topicId: string; inRow?: boolean }) {
  const { standing } = useAdmissions(topicId);
  const self = useSelf().data;
  const canSign = useCanSign();
  const ask = useMutation(proposeAdmissionMutation(useQueryClient(), topicId));

  if (standing === "asking") return <StatusChip tone="neutral">Request pending</StatusChip>;
  if (standing !== "outside" || !self) return null;
  return (
    <div className={signRow}>
      <div>
        <Button
          badges={["user-signature"]}
          variant="secondary"
          {...signsProps(canSign, () => ask.mutate(selfAdmission(self)), { busy: ask.isPending, signing: "your request" })}
        >
          Ask to join
        </Button>
      </div>
      {ask.isError && !isChoice(ask.error) && (
        <p role="alert" className="text-xs text-mc-alert-ink">
          {saveFailure(ask.error, "your request")}
        </p>
      )}
      {/* The layout's notice says once why a device can't sign, not once per row. */}
      {(!inRow || ask.isPending || isChoice(ask.error)) && (
        <SignPrompt signing="your request" pending={ask.isPending} error={ask.error} choice="Not signed. Nothing was saved." />
      )}
    </div>
  );
}
