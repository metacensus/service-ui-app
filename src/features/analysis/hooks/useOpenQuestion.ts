import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import type { OpenQuestionContext } from "../components/shared";
import type { AnalysisPlace } from "../model/place";

/** A plain click on a question writes it to the address as `at`, replacing the entry, then opens it, so Back returns to the page with `at` in its address. */
export function useOpenQuestion(
  topicId: string,
  at: string,
  setPlace: (patch: Partial<AnalysisPlace>) => Promise<void>,
): OpenQuestionContext {
  const navigate = useNavigate();
  const open = useCallback<OpenQuestionContext["open"]>(
    (event, questionId) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      void setPlace({ at: questionId }).then(() =>
        navigate({ to: "/topics/$topicId/topic-analysis/questions/$questionId", params: { topicId, questionId } }),
      );
    },
    [topicId, setPlace, navigate],
  );
  return { at, open };
}

/** Once, when the questions have loaded: brings the `at` question's link into view and focuses it, the copy in a view before My queue's. */
export function useScrollToAt(at: string, ready: boolean) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    if (at === "") return;
    const frame = requestAnimationFrame(() => {
      const link =
        document.querySelector<HTMLElement>('[data-question-at="view"]') ?? document.querySelector<HTMLElement>('[data-question-at="queue"]');
      link?.scrollIntoView({ block: "center" });
      link?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [at, ready]);
}
