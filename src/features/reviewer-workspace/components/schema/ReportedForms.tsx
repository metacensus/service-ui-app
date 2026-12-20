import { useEffect, useId, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Button } from "@metacensus/library-ui";
import type { ReportedForm } from "../../data/api-schema";
import { byPaperName, PaperLink, useTopicPapers } from "@/features/papers";
import { concernKey, readConcerns, writeConcerns } from "../../model/schemaConcerns";

const count = (cells: number) =>
  `${cells.toLocaleString("en-US")} ${cells === 1 ? "cell" : "cells"}`;

/** Papers named in a form's line before the rest open in a popover. */
/** Papers named inline in a form's line; the rest open in the popover. */
const SHOWN_PAPERS = 3;

/** How long the popover waits to close once the pointer or focus has left. */
const CLOSE_DELAY_MS = 140;

/**
 * A label's reported forms: each printed spelling with its cell count and its
 * papers, named inline and in a popover, which is a peek opened by hover or
 * focus and held open by a click. Its links are reached by pointer; the Papers
 * page lists every paper for the keyboard. Each printed form carries a flag for
 * a concern about its mapping to `label`, kept in this browser.
 */
export function ReportedForms({
  forms,
  label,
  runId,
  topicId,
}: {
  forms: ReportedForm[] | undefined;
  /** The vocabulary entry the forms are of. */
  label: { vocabulary: string; id: string };
  runId: string;
  topicId: string;
}) {
  const { name } = useTopicPapers(topicId);
  const [concerns, setConcerns] = useState(() => readConcerns(topicId, runId));
  const [flagged, setFlagged] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const editorId = useId();
  const keyOf = (printed: string) => concernKey(label.vocabulary, label.id, printed);

  const openEditor = (printed: string) => {
    if (flagged === printed) return closeEditor(printed);
    setFlagged(printed);
    setDraft(concerns[keyOf(printed)] ?? "");
  };
  const flagButtons = useRef(new Map<string, HTMLButtonElement>());
  const closeEditor = (printed: string) => {
    flagButtons.current.get(printed)?.focus();
    setFlagged(null);
  };
  // Each change starts from storage, so another tab's notes survive it.
  const changeConcern = (printed: string, note: string) => {
    const { [keyOf(printed)]: _removed, ...rest } = readConcerns(topicId, runId);
    const next = note ? { ...rest, [keyOf(printed)]: note } : rest;
    writeConcerns(topicId, runId, next);
    setConcerns(next);
    closeEditor(printed);
  };
  const saveConcern = (printed: string, saved: boolean) => {
    const note = draft.trim();
    if (note || saved) changeConcern(printed, note);
  };

  const [open, setOpen] = useState<string | null>(null);
  // One popover is open at a time, so one heading id names it.
  const headingId = useId();
  const pinned = useRef<string | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(closeTimer.current ?? undefined), []);

  const show = (printed: string) => {
    clearTimeout(closeTimer.current ?? undefined);
    if (pinned.current !== printed) pinned.current = null;
    setOpen(printed);
  };
  const hideSoon = (printed: string) => {
    if (pinned.current === printed) return;
    clearTimeout(closeTimer.current ?? undefined);
    closeTimer.current = setTimeout(() => setOpen(null), CLOSE_DELAY_MS);
  };
  const pin = (printed: string) => {
    show(printed);
    pinned.current = printed;
  };
  const hide = () => {
    pinned.current = null;
    setOpen(null);
  };

  return (
    <div className="mt-3" data-testid="reported-forms">
      <h3 className="text-xs font-bold uppercase text-muted-foreground">
        Reported forms
      </h3>
      {forms === undefined ? (
        <p className="mt-1 text-sm text-muted-foreground">
          No cell of the results read carries this label.
        </p>
      ) : (
        <ul className="mt-1 space-y-1">
          {forms.map((form) => {
            const papers = form.paperIds
              .map((id) => ({ id, name: name(id) }))
              .sort(byPaperName);
            const shown = papers.slice(0, SHOWN_PAPERS);
            const more = papers.length - shown.length;
            const popoverOpen = open === form.printed;
            const saved = Boolean(concerns[keyOf(form.printed)]);
            return (
              <li data-form={form.printed} key={form.printed}>
                <div className="flex items-baseline gap-3 text-sm">
                  {form.printed === "" ? (
                    <span className="min-w-0 flex-1 text-muted-foreground">
                      printed form not recorded
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1 font-mono text-foreground [overflow-wrap:anywhere]">
                      {form.printed}
                    </span>
                  )}
                  <span className="flex max-w-[60%] shrink-0 flex-wrap items-baseline justify-end gap-x-3 gap-y-2.5 text-xs text-muted-foreground">
                    {shown.map((paper) => (
                      <PaperLink key={paper.id} topicId={topicId} paperId={paper.id} />
                    ))}
                  </span>
                  {more > 0 && (
                    <Popover.Root
                      open={popoverOpen}
                      onOpenChange={(next) => {
                        if (!next) hide();
                      }}
                    >
                      <Popover.Anchor asChild>
                        <button
                          aria-expanded={popoverOpen}
                          aria-haspopup="dialog"
                          className="shrink-0 cursor-pointer border-b border-dotted border-mc-ink-secondary bg-transparent p-0 text-xs text-foreground transition-colors hover:border-mc-blue-mid hover:text-mc-tint-blue-ink focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                          data-papers={form.printed}
                          type="button"
                          onBlur={() => hideSoon(form.printed)}
                          onClick={() => pin(form.printed)}
                          onFocus={() => show(form.printed)}
                          onMouseEnter={() => show(form.printed)}
                          onMouseLeave={() => hideSoon(form.printed)}
                        >
                          {`and ${more} more`}
                        </button>
                      </Popover.Anchor>
                      <Popover.Portal>
                        <Popover.Content
                          align="start"
                          aria-labelledby={headingId}
                          className="z-50 flex max-h-[var(--radix-popper-available-height)] w-[min(390px,calc(100vw-2rem))] flex-col rounded-lg border border-border bg-white p-4 text-left shadow-md outline-hidden"
                          collisionPadding={{ top: 72, right: 16, bottom: 96, left: 16 }}
                          side="bottom"
                          sideOffset={8}
                          onEscapeKeyDown={(event) => {
                            event.stopPropagation();
                            hide();
                          }}
                          onMouseEnter={() => show(form.printed)}
                          onMouseLeave={() => hideSoon(form.printed)}
                          onOpenAutoFocus={(event) => event.preventDefault()}
                        >
                          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-mc-tint-blue-ink" id={headingId}>
                            Reported in {papers.length} papers
                          </p>
                          <ul className="mt-2 min-h-0 space-y-2.5 overflow-y-auto" data-testid="form-papers">
                            {papers.map((paper) => (
                              <li className="text-xs text-foreground" data-paper-id={paper.id} key={paper.id}>
                                <PaperLink topicId={topicId} paperId={paper.id} />
                              </li>
                            ))}
                          </ul>
                        </Popover.Content>
                      </Popover.Portal>
                    </Popover.Root>
                  )}
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {count(form.cells)}
                  </span>
                  {form.printed !== "" && (
                    <button
                      aria-expanded={flagged === form.printed}
                      aria-label={`${saved ? "Edit concern for" : "Flag concern about"} ${form.printed}`}
                      className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center self-center rounded-md border transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
                        saved
                          ? "border-mc-line-accent bg-mc-fill-emphasis text-mc-ink-accent"
                          : "border-border bg-white text-muted-foreground hover:border-mc-blue-mid hover:text-mc-tint-blue-ink aria-expanded:border-mc-blue-mid aria-expanded:text-mc-tint-blue-ink"
                      }`}
                      data-flag={form.printed}
                      ref={(node) => {
                        if (node) flagButtons.current.set(form.printed, node);
                        else flagButtons.current.delete(form.printed);
                      }}
                      type="button"
                      onClick={() => openEditor(form.printed)}
                    >
                      <svg
                        aria-hidden="true"
                        className="h-[15px] w-[15px]"
                        fill={saved ? "currentColor" : "none"}
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.8}
                        viewBox="0 0 24 24"
                      >
                        <path d="M5 21V4m0 1c2.5-2 4.5-2 7 0s4.5 2 7 0v11c-2.5 2-4.5 2-7 0s-4.5-2-7 0" />
                      </svg>
                    </button>
                  )}
                </div>
                {flagged === form.printed && (
                  <div className="mt-1.5 rounded-lg border border-border bg-white px-3 py-2">
                    <label className="text-xs font-bold text-foreground" htmlFor={editorId}>
                      Concern about this standardized mapping
                    </label>
                    <textarea
                      className="mc-control mt-1.5 h-20 text-sm"
                      id={editorId}
                      placeholder="What should be checked?"
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Escape") return;
                        event.nativeEvent.stopPropagation();
                        closeEditor(form.printed);
                      }}
                    />
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      <Button size="compact" type="button" variant="primary" onClick={() => saveConcern(form.printed, saved)}>
                        Save concern
                      </Button>
                      <Button size="compact" type="button" variant="secondary" onClick={() => closeEditor(form.printed)}>
                        Cancel
                      </Button>
                      {saved && (
                        <Button size="compact" type="button" variant="secondary" onClick={() => changeConcern(form.printed, "")}>
                          Remove flag
                        </Button>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground" data-testid="concern-local-note">
                      Flags and concern notes stay in this browser and do not change the schema or review state.
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
