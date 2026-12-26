import type { Question } from "@metacensus/library-api";
import { Button, CheckIcon, PlusIcon, ProgressIcon, StatusChip } from "@metacensus/library-ui";
import { Link } from "@tanstack/react-router";
import { createContext, useContext, type MouseEvent } from "react";
import { HOLD_WORDS, useSetHold } from "../hooks/useEvidenceQuestions";
import { refusal } from "../model/refusal";
import { holdOf, holdsOf, stateLabel, stateOf, type QuestionState } from "../model/evidenceQuestion";

export type Person = { id: string; name: string };

/** The question last opened, and what opening one does; the page provides both, and a link without them is a plain link. */
export type OpenQuestionContext = { at: string; open: (event: MouseEvent<HTMLAnchorElement>, questionId: string) => void };
export const OpenQuestion = createContext<OpenQuestionContext>({ at: "", open: () => {} });

/** `queue` marks My queue's copy of a question, which the page scrolls to only when no other copy shows. */
export const QuestionLink = ({ topicId, question, copy = "view" }: { topicId: string; question: Question; copy?: "view" | "queue" }) => {
  const { at, open } = useContext(OpenQuestion);
  const last = question.id === at;
  return (
    <>
      <Link
        to="/topics/$topicId/topic-analysis/questions/$questionId"
        params={{ topicId, questionId: question.id }}
        onClick={(event) => open(event, question.id)}
        {...(last && { "aria-current": "location", "data-question-at": copy })}
      >
        {question.text}
      </Link>
      {last && <span className="text-sm text-muted-foreground">{" · Last opened"}</span>}
    </>
  );
};

export const referenceCount = (n: number) => `${n} ${n === 1 ? "reference" : "references"}`;

const stateGlyph = { unclaimed: PlusIcon, held: ProgressIcon, answered: CheckIcon } as const;

export const StateChip = ({ state }: { state: QuestionState }) => {
  const Glyph = stateGlyph[state];
  return (
    <span className="inline-flex items-center gap-1">
      <Glyph aria-hidden />
      <StatusChip tone="neutral">{stateLabel[state]}</StatusChip>
    </span>
  );
};

/** A state's glyph and its word; `bare` shows the glyph alone, the word heard and on hover. */
export const StateGlyph = ({ state, bare = false }: { state: QuestionState; bare?: boolean }) => {
  const Glyph = stateGlyph[state];
  return (
    <span className="inline-flex items-center gap-1 text-sm" title={bare ? stateLabel[state] : undefined}>
      <Glyph aria-hidden />
      <span className={bare ? "sr-only" : undefined}>{stateLabel[state]}</span>
    </span>
  );
};

const Swatch = ({ hue }: { hue: string }) => (
  <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: hue }} />
);

export const CategoryHue = ({ category, hue }: { category: string; hue: string }) => (
  <span className="inline-flex items-center gap-1.5 text-sm">
    <Swatch hue={hue} />
    <span>{category}</span>
  </span>
);

export const CategoryMark = ({ category, hue }: { category: string; hue: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <Swatch hue={hue} />
    {category}
  </span>
);

/** A member by name, or by id while the name is not at hand. */
export const personName = (people: readonly Person[], userId: string): string =>
  people.find((p) => p.id === userId)?.name ?? userId;

export const holderNames = (q: Question, people: readonly Person[]): string =>
  holdsOf(q).map((h) => personName(people, h.userId)).join(", ");

export const HoldButton = ({
  topicId,
  question,
  userId,
  onSaved,
  compact,
  describedBy,
}: {
  topicId: string;
  question: Question;
  userId: string | undefined;
  onSaved?: () => void;
  compact?: boolean;
  describedBy?: string;
}) => {
  const setHold = useSetHold(topicId);
  const hold = holdOf(question, userId);
  if (!userId || hold?.submitted) return null;
  const held = !hold;
  const label = hold ? "Leave" : stateOf(question) === "unclaimed" ? "Claim" : "Join";
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant="secondary"
        size={compact ? "compact" : "default"}
        aria-label={`${label}: ${question.text}`}
        aria-describedby={describedBy}
        disabled={setHold.isPending}
        onClick={() => setHold.mutate({ questionId: question.id, held }, { onSuccess: onSaved })}
      >
        {label}
      </Button>
      {setHold.isError && <span role="alert">{refusal(setHold.error, HOLD_WORDS)}</span>}
    </span>
  );
};
