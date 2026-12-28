import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { topicVotesKey } from "@/hooks/useProps";
import { apiClient } from "@/lib/apiClient";
import type { PropCitation, VoteSigned } from "@metacensus/library-api";
import {
  Button,
  Choice,
  Field,
  Label,
  StatusLine,
  Textarea,
  useToast,
} from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Prop } from "../../../types/Prop";
import { positionOf, positionsFor, voteSubject, type Position } from "./positions";
import { clearVoteDraft, keepVoteDraft, readVoteDraft, type VoteDraft } from "./voteDraft";
import {
  excerptForCitation,
  selectCitation,
  selectionIsBackward,
  selectionOffsetsWithin,
} from "./statementCitations";


const shortened = (text: string) => (text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text);

export type VoteFormProps = {
  topicId: string;
  statement: Prop;
  userId: string | undefined;
  /** The caller's current vote, which the form opens with. */
  mine: VoteSigned | undefined;
  /** Called once the vote is cast and the topic's votes are read again. */
  onCast?: () => void;
  /** When given, a Cancel button renders beside Cast vote. */
  onCancel?: () => void;
  /** Called with whether the vote is being signed; a host that closes on request waits for it. */
  onBusy?: (busy: boolean) => void;
  /** Takes focus on the quoted statement when the form mounts. */
  focusStatement?: boolean;
};

/**
 * Casting a vote on any prop: a second vote replaces the first, so the submit is the confirmation.
 * The form owns its draft, the citation of words in the statement, the signed write and the
 * votes' refresh. It never closes or navigates itself; the host unmounts it on `onCast` or `onCancel`.
 */
export function VoteForm({ topicId, statement, userId, mine, onCast, onCancel, onBusy, focusStatement }: VoteFormProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const canSign = useCanSign();
  const statementRef = useRef<HTMLParagraphElement>(null);
  const saved: VoteDraft = {
    position: (mine?.content && positionOf(mine.content.position)?.value) ?? null,
    explanation: mine?.content?.explanation ?? "",
    citation: mine?.content?.citations?.[0],
  };
  // What the form opens with is kept, and what the voter then changes is kept until it is cast.
  const [opened] = useState(saved);
  const [kept] = useState(() => readVoteDraft(statement.id));
  const [position, setPosition] = useState<Position | null>((kept ?? opened).position);
  const [explanation, setExplanation] = useState((kept ?? opened).explanation);
  const [citation, setCitation] = useState<PropCitation | undefined>((kept ?? opened).citation);
  const [casting, setCasting] = useState(false);
  useEffect(() => {
    if (!casting) keepVoteDraft(statement.id, { position, explanation, citation }, opened);
  }, [statement.id, position, explanation, citation, opened, casting]);

  const cast = useMutation({
    mutationFn: (chosen: Position) =>
      apiClient.setVote({
        topicId,
        propId: statement.id,
        content: {
          topicId,
          propId: statement.id,
          userId: userId!,
          position: chosen,
          explanation,
          citations: citation ? [citation] : [],
        },
      }),
    onMutate: () => onBusy?.(true),
    onSettled: () => onBusy?.(false),
    onSuccess: async (_, chosen) => {
      setCasting(true);
      clearVoteDraft(statement.id);
      await queryClient.invalidateQueries({ queryKey: topicVotesKey(topicId) });
      toast.show({
        title: "Vote recorded",
        body: `You voted ${positionOf(chosen)?.label} on “${shortened(statement.content.description)}”.`,
        tone: "positive",
      });
      onCast?.();
    },
  });

  useEffect(() => {
    if (focusStatement) statementRef.current?.focus();
  }, [focusStatement]);

  // Escape from any field of the form cancels it, unless the vote is being signed.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const form = formRef.current;
    if (!form || !onCancel || cast.isPending) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    form.addEventListener("keydown", escape);
    return () => form.removeEventListener("keydown", escape);
  }, [onCancel, cast.isPending]);

  // Rendering the mark collapses the native selection; a settled one is put back over the same words.
  const restored = useRef<(PropCitation & { backward: boolean }) | undefined>(undefined);
  useLayoutEffect(() => {
    const element = statementRef.current;
    const held = restored.current;
    restored.current = undefined;
    if (element && held && held.start === citation?.start && held.end === citation.end)
      selectCitation({ element, citation: held, backward: held.backward });
  }, [citation]);

  // A selection ends wherever the pointer is released, often past the statement's edge, or
  // changes with no pointer at all, as touch handles and the keyboard move it.
  useEffect(() => {
    let pressed = false;
    let settle: number | undefined;
    const capture = (release?: { x: number; y: number }) => {
      const element = statementRef.current;
      const offsets = element && selectionOffsetsWithin({ element, release });
      if (!offsets) return;
      // A selection that settled stays native, so it can still be adjusted.
      if (!release) restored.current = { ...offsets, backward: selectionIsBackward() };
      setCitation((held) =>
        held?.start === offsets.start && held.end === offsets.end ? held : offsets
      );
    };
    let within = false;
    const press = (event: PointerEvent) => {
      pressed = true;
      within = !!statementRef.current?.contains(event.target as Node);
    };
    const lift = () => (pressed = false);
    const release = (event: PointerEvent) => {
      pressed = false;
      window.clearTimeout(settle);
      capture(within ? { x: event.clientX, y: event.clientY } : undefined);
      restored.current = undefined;
      if (!within) return;
      // The highlight now shows the citation; a native selection left under it
      // would turn the next press into a drag of its text. Focus stays put.
      if (statementRef.current && window.getSelection()?.containsNode(statementRef.current, true))
        window.getSelection()?.removeAllRanges();
    };
    const change = () => {
      window.clearTimeout(settle);
      if (!pressed) settle = window.setTimeout(() => capture(), 150);
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("pointerup", release);
    document.addEventListener("pointercancel", lift);
    document.addEventListener("selectionchange", change);
    return () => {
      window.clearTimeout(settle);
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", lift);
      document.removeEventListener("selectionchange", change);
    };
  }, []);

  const text = statement.content.description;
  const excerpt = excerptForCitation({ statement: text, citation });

  return (
    <form
      aria-label={`Vote on ${voteSubject(statement.content.type).noun}`}
      className="grid gap-4"
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        if (position) cast.mutate(position);
      }}
    >
      <p
        ref={statementRef}
        className="select-text [overflow-wrap:anywhere] rounded-md border border-dashed border-mc-ink-secondary px-4 py-3"
        tabIndex={-1}
      >
        {citation ? (
          <>
            {text.slice(0, citation.start)}
            <mark className="rounded-sm bg-mc-fill-emphasis text-inherit">
              {text.slice(citation.start, citation.end)}
            </mark>
            {text.slice(citation.end)}
          </>
        ) : (
          text
        )}
      </p>

      <Choice look="cards"
        label="Your position"
        options={positionsFor(statement.content.type)}
        value={position}
        onChange={setPosition}
        disabled={cast.isPending}
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {excerpt ? (
          <>
            <span>Citing &ldquo;{excerpt}&rdquo;</span>
            <Button
              variant="text"
              onClick={() => {
                // A native selection left over the words would be read as a new citation.
                window.getSelection()?.removeAllRanges();
                setCitation(undefined);
              }}
            >
              Clear citation
            </Button>
          </>
        ) : (
          <span>Select the words your explanation refers to in {voteSubject(statement.content.type).noun} above to cite them.</span>
        )}
      </div>

      <Field>
        <Label>Explanation</Label>
        <Textarea
          value={explanation}
          onChange={(event) => setExplanation(event.target.value)}
          placeholder="Why this position?"
        />
      </Field>

      <StatusLine
        state={cast.isError && !isChoice(cast.error) ? "failed" : "idle"}
      >
        {cast.isError && !isChoice(cast.error)
          ? saveFailure(cast.error, "your vote", { kept: "your choice" })
          : mine?.content
              ? `You voted ${positionOf(mine.content.position)?.label}. A new vote replaces it.`
              : "You have not voted."}
        {kept && !cast.isError && " Draft kept."}
      </StatusLine>

      <div className={signRow}>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!position || !userId} {...signsProps(canSign, undefined, { busy: cast.isPending, signing: "the vote" })}>
            Cast vote
          </Button>
          {onCancel && (
            <Button variant="text" onClick={onCancel} disabled={cast.isPending}>
              Cancel
            </Button>
          )}
        </div>
        <SignPrompt
          signing="the vote"
          pending={cast.isPending}
          error={cast.error}
          choice="Not signed. Nothing was saved, and your choice is kept."
        />
      </div>
    </form>
  );
}
