import { Button, Notice, StatusLine } from "@metacensus/library-ui";
import { useState } from "react";

import { saveError, useSaveProtocol } from "../data/queries";
import { problems, type Protocol } from "../model/protocol";
import { ProtocolBuilder } from "./ProtocolBuilder";

/** The builder over the page's draft, saved whole; the page holds the draft, so the registration panel knows of its edits. */
export function ProtocolDraft({
  topicId,
  draft,
  dirty,
  onChange,
  onSaved,
  onDiscard,
}: {
  topicId: string;
  draft: Protocol;
  dirty: boolean;
  onChange: (draft: Protocol) => void;
  onSaved: () => void;
  onDiscard: () => void;
}) {
  const [tried, setTried] = useState(false);
  const save = useSaveProtocol(topicId);
  const blocking = tried ? problems(draft) : [];

  const status = save.isPending
    ? (["busy", "Saving the draft"] as const)
    : save.isError
      ? (["failed", `Not saved. ${saveError(save.error)}`] as const)
      : dirty
        ? (["idle", "Unsaved changes"] as const)
        : save.isSuccess
          ? (["done", "Draft saved"] as const)
          : (["idle", "No unsaved changes"] as const);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      aria-busy={save.isPending}
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (problems(draft).length > 0 || save.isPending) return;
        save.mutate(draft, { onSuccess: onSaved });
      }}
    >
      <ProtocolBuilder protocol={draft} onChange={onChange} />
      {blocking.length > 0 && (
        <Notice role="alert" tone="problem" title="Before it can be saved">
          <ul className="list-disc pl-5">
            {blocking.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit">Save draft</Button>
        {dirty && (
          <Button type="button" variant="secondary" onClick={onDiscard}>
            Discard changes
          </Button>
        )}
        <StatusLine state={status[0]}>{status[1]}</StatusLine>
      </div>
    </form>
  );
}
