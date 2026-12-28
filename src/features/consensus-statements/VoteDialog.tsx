import { Dialog } from "@metacensus/library-ui";
import { useState } from "react";
import { voteSubject } from "./positions";
import { VoteForm, type VoteFormProps } from "./VoteForm";

type VoteDialogProps = Omit<VoteFormProps, "onCancel" | "onBusy" | "focusStatement"> & {
  open: boolean;
  onClose: () => void;
};

/** A vote form in a dialog, for the hosts that have no card to open it in. */
export function VoteDialog({ open, onClose, onCast, ...form }: VoteDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    // The dialog shrinks to its content, so it sets a width its fields read at.
    <Dialog
      open={open}
      onClose={onClose}
      title={`Vote on ${voteSubject(form.statement.content.type).noun}`}
      busy={busy}
      className="w-[40rem]"
    >
      {open && (
        <VoteForm
          {...form}
          onBusy={setBusy}
          onCancel={onClose}
          onCast={() => {
            onClose();
            onCast?.();
          }}
        />
      )}
    </Dialog>
  );
}
