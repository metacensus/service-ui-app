import { Button, Notice, StatusLine } from "@metacensus/library-ui";
import { useState } from "react";

import { saveError, useSaveProtocol } from "../data/queries";
import { problems, type Protocol } from "../model/protocol";
import { ProtocolBuilder } from "./ProtocolBuilder";

/** The builder over a draft of `initial`, saved whole. */
export function ProtocolEditor({
  topicId,
  initial,
  onDone,
}: {
  topicId: string;
  initial: Protocol;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const save = useSaveProtocol(topicId);
  const exists = initial.id !== "";
  const blocking = tried ? problems(draft) : [];

  const status = save.isPending
    ? (["busy", "Saving the protocol"] as const)
    : save.isError
      ? (["failed", `Not saved. ${saveError(save.error)}`] as const)
      : (["idle", "Not saved yet"] as const);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      aria-busy={save.isPending}
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (problems(draft).length > 0 || save.isPending) return;
        save.mutate(draft, { onSuccess: onDone });
      }}
    >
      <ProtocolBuilder protocol={draft} onChange={setDraft} />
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
        <Button type="submit">{exists ? "Save protocol" : "Create protocol"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <StatusLine state={status[0]}>{status[1]}</StatusLine>
      </div>
    </form>
  );
}
