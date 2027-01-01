import {
  Button,
  Choice,
  ErrorState,
  Field,
  Label,
  LoadingState,
  Notice,
  Select,
} from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useTopics } from "@/hooks/useTopics";
import { protocolQuery } from "../data/queries";
import { copyProtocol, newProtocol, type Protocol } from "../model/protocol";
import { ProtocolEditor } from "./ProtocolEditor";

type Start = "scratch" | "copy";

const STARTS = [
  {
    value: "scratch",
    label: "From scratch",
    description: "One empty section, to fill in.",
  },
  {
    value: "copy",
    label: "From another topic's protocol",
    description: "Its sections and elements, copied for this topic to change.",
  },
] as const;

/** Where a new protocol starts: empty, or a copy of another topic's. */
function StartChooser({
  topicId,
  onStart,
  onCancel,
}: {
  topicId: string;
  onStart: (draft: Protocol) => void;
  onCancel: () => void;
}) {
  const [start, setStart] = useState<Start>("scratch");
  const [sourceId, setSourceId] = useState("");
  const topics = useTopics();
  const others = (topics.data ?? []).filter((t) => t.id !== topicId);
  const source = useQuery({
    ...protocolQuery(sourceId),
    enabled: start === "copy" && sourceId !== "",
  });
  const copied = start === "copy" ? source.data : undefined;

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (start === "scratch") onStart(newProtocol(topicId));
        else if (copied) onStart(copyProtocol(copied, topicId));
      }}
    >
      <Choice look="cards" label="Start" options={STARTS} value={start} onChange={setStart} />
      {start === "copy" && (
        <Field error={topics.isError ? "The topics could not be loaded." : undefined}>
          <Label>Topic to copy from</Label>
          <Select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
            <option value="">Choose a topic</option>
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {start === "copy" &&
        sourceId !== "" && (
          <LoadingState label="Loading its protocol" count={1} loading={source.isPending || source.isFetching}>
            {!source.isPending &&
              (source.isError ? (
                <ErrorState onRetry={() => void source.refetch()}>
                  Its protocol could not be loaded.
                </ErrorState>
              ) : copied === null ? (
                <Notice tone="info">That topic has no protocol yet.</Notice>
              ) : (
                copied && (
                  <p className="text-sm">
                    Its sections and elements are copied for this topic, to change before
                    you create it.
                  </p>
                )
              ))}
          </LoadingState>
        )}
      <div className="flex flex-wrap gap-4">
        <Button type="submit" disabled={start === "copy" && !copied}>
          Continue
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Creates `topicId`'s protocol, from scratch or from another topic's. */
export function ProtocolCreate({
  topicId,
  onDone,
}: {
  topicId: string;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<Protocol | null>(null);
  return draft ? (
    <ProtocolEditor topicId={topicId} initial={draft} onDone={onDone} />
  ) : (
    <StartChooser topicId={topicId} onStart={setDraft} onCancel={onDone} />
  );
}
