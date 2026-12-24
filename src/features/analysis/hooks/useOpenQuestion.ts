import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef } from "react";
import type { OpenQuestionContext } from "../components/shared";
import type { SetPlace } from "./usePlace";

/** A plain click on a question writes it to the address as `at`, replacing the entry, then opens it, so Back returns to the page with `at` in its address. */
export function useOpenQuestion(
  topicId: string,
  at: string,
  setPlace: SetPlace,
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

/** Once per mount that began with an `at`, when the questions have loaded: brings the `at` question's link into view at once, as Back restores a page, and focuses it, the copy in a view before My queue's. */
export function useScrollToAt(at: string, ready: boolean) {
  // A mount that began with no `at` never scrolls: opening a question sets it on the way out.
  const done = useRef(at === "");
  useEffect(() => {
    if (!ready || done.current) return;
    const frame = requestAnimationFrame(() => {
      done.current = true;
      const link =
        document.querySelector<HTMLElement>('[data-question-at="view"]') ?? document.querySelector<HTMLElement>('[data-question-at="queue"]');
      link?.scrollIntoView({ block: "center", behavior: "instant" });
      link?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [at, ready]);
}
