import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { Button, Field, Label, StatusChip, Textarea } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { proposeAdmissionMutation, selfAdmission } from "./admissions";
import { useAdmissions } from "./hooks";

/**
 * Where the caller stands with a topic, and a non-member's way into it: a `UserAdmit` prop naming themself, which
 * the members vote on.
 * With `withNote` it offers a note for the members, sent as the request's description.
 * In a table row (`inRow`) the line beside the button speaks only while the press runs or after a cancel, so a column of buttons stays quiet before one is pressed.
 */
export function AskToJoin({ topicId, inRow = false, withNote = false }: { topicId: string; inRow?: boolean; withNote?: boolean }) {
  const { standing, isError, refetch } = useAdmissions(topicId);
  const self = useSelf().data;
  const canSign = useCanSign();
  const [note, setNote] = useState("");
  const ask = useMutation(proposeAdmissionMutation(useQueryClient(), topicId));

  if (standing === undefined && isError)
    return (
      <span className="text-xs text-mc-alert-ink">
        Couldn&apos;t check your membership{" "}
        <Button variant="text" onClick={refetch}>
          Try again
        </Button>
      </span>
    );
  if (standing === "member") return <StatusChip tone="positive">Member</StatusChip>;
  if (standing === "asking") return <StatusChip tone="neutral">Request pending</StatusChip>;
  if (standing !== "outside" || !self) return null;
  return (
    <div className={signRow}>
      {withNote && (
        <Field>
          <Label>Note for the members (optional)</Label>
          <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Members see this note with your request." />
        </Field>
      )}
      <div>
        <Button
          variant="secondary"
          {...signsProps(canSign, () => ask.mutate(selfAdmission(self, note), { onSuccess: () => setNote("") }), { busy: ask.isPending, signing: "your request" })}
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
