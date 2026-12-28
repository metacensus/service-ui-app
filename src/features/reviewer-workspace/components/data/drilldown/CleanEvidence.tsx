// Clean evidence card: tidy styling that keeps every piece of information
// needed to understand the provenance. Same data as EvidenceAside, same product EvidencePanel below.
//
// Everything that explains provenance is shown, open, in labelled sections:
// derivation kind, certainty, every source (with location quality and table
// cell), the rules behind the value and the passages each used, the reasoning, and
// why a value is missing. For a shared value it also says which findings cite
// which source and name which rules. Only page chrome is
// dropped: the "Evidence inspection" kicker, field code, paper title (already
// the page title), row_index, and "Show in evidence panel" links (the quote is
// the button).

import { useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Prose, runFieldNames, type RunTerms } from "@metacensus/library-ui";
import EvidencePanel from "@/features/reviewer-workspace/components/EvidencePanel";
import { usePaperPdf } from "@/features/reviewer-workspace/hooks/usePaperPdf";
import type { PaperMeta, ProvSource, Row } from "@/features/reviewer-workspace/types";
import { ruleGroupsFor, sameSource, showsMigration, type Provenance } from "@/features/reviewer-workspace/model/valueRules";
import { PassageLink, SourceCard } from "./Passage";
import { isQuote, locatedSentence, type Located } from "@/features/reviewer-workspace/model/pdfEvidence";
import { MigrationNote, RulesList } from "./ValueRules";
import { firstSourceFor, selectionKey, type Selection } from "./selection";
import { displayText, isPopulated, missingText, sharedSourcesFor } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { fieldNameOf, identityOf, leafLevel } from "@/features/reviewer-workspace/model/drilldown/shape";

/** How the value relates to the paper. Glosses are authored presentation text. */
const KIND: Record<string, { label: string; gloss: string; tone: string }> = {
  verbatim: {
    label: "Verbatim",
    gloss: "copied as printed",
    tone: "bg-mc-tint-blue-fill text-mc-tint-blue-ink",
  },
  derived: {
    label: "Derived",
    gloss: "computed or converted from printed values",
    tone: "bg-mc-tint-purple-fill text-mc-tint-purple-ink",
  },
  inferred: {
    label: "Inferred",
    gloss: "interpreted by the extractor, not printed as such",
    tone: "bg-mc-tone-caution-fill text-mc-tone-caution-ink",
  },
};

/** Tones for the certainty tags; the words come from the run's terms where it has them. */
const CERTAINTY_TONE: Record<string, string> = {
  clean: "bg-mc-tint-grey-fill text-mc-tint-grey-ink",
  ambiguous: "bg-mc-tone-caution-fill text-mc-tone-caution-ink",
  abstained: "bg-mc-alert-fill text-mc-alert-ink",
};

/** The words of an extraction certainty: the run's, where it has them; the app's own for clean and ambiguous. */
function certaintyLabel(terms: RunTerms, certainty: string): string {
  if (certainty === "abstained") return terms.certainty("Missing");
  return certainty === "ambiguous" ? "Ambiguous" : "Clean";
}

function Section({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3
        className={
          strong
            ? "border-t pt-4 text-base font-bold text-foreground"
            : "text-xs font-bold uppercase tracking-wide text-muted-foreground"
        }
      >
        {label}
      </h3>
      <div className="mt-1.5 text-sm leading-6 text-foreground">{children}</div>
    </section>
  );
}

function Tag({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${tone}`}>{children}</span>;
}

/** "4 verbatim, 2 derived" when a shared value's findings disagree. */
function spread(values: (string | undefined)[], label: (value: string) => string = (value) => value, unrecorded = "not recorded"): string | null {
  const counts = new Map<string, number>();
  for (const value of values) {
    const key = value === undefined ? unrecorded : label(value);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size < 2) return null;
  return [...counts.entries()].map(([value, count]) => `${count} ${value}`).join(", ");
}

const MOST_WORDS = 90;

/** The words of a passage, shortened where long. */
const words = (source: ProvSource) => {
  const text = source.quote.trim().replace(/\s+/g, " ");
  return `“${text.length > MOST_WORDS ? `${text.slice(0, MOST_WORDS).trimEnd()}…` : text}”`;
};

const rulePassages = (row: Row, field: string) =>
  ((row.provenance[field] as Provenance | undefined)?.rules ?? []).flatMap((rule) => rule.passages);

/** How many findings cite a passage, and how many more reach it through a rule. */
function citedBy(entry: { rowIndexes: number[]; source: ProvSource }, rows: Row[], field: string) {
  const through = rows.filter(
    (row) => !entry.rowIndexes.includes(row.row_index) && rulePassages(row, field).some((p) => sameSource(entry.source, p))
  ).length;
  return `cited by ${entry.rowIndexes.length} of ${rows.length} findings${through > 0 ? `, and used by the rules of ${through} more` : ""}`;
}

/** The findings that cite no source of their own, and how many of them have rules. */
function noOwnSource(without: number[], rows: Row[], field: string) {
  const ruled = rows.filter((row) => without.includes(row.row_index) && rulePassages(row, field).length > 0).length;
  return `${without.length} of ${rows.length} findings cite no source of their own for this value${ruled > 0 ? `; ${ruled} of them name rules, below` : ""}.`;
}

export default function CleanEvidence({
  paper,
  selection,
  rowsByIndex,
  terms,
  activeSource,
  onSourceSelect: select,
  onClose,
}: {
  paper: PaperMeta;
  selection: Selection;
  rowsByIndex: Map<number, Row>;
  terms: RunTerms;
  activeSource: ProvSource | null;
  onSourceSelect: (source: ProvSource) => void;
  onClose: () => void;
}) {
  const scopeRows = (selection.kind === "row" ? [selection.rowIndex] : selection.rowIndexes)
    .map((index) => rowsByIndex.get(index))
    .filter((row): row is Row => Boolean(row));
  const anchor = scopeRows[0] ?? null;
  const field = selection.field;
  const provenance = (anchor?.provenance[field] ?? null) as Provenance | null;
  const shown = activeSource ?? firstSourceFor(selection, rowsByIndex);
  const pdf = usePaperPdf(paper);
  // Pressing a passage opens it in the paper below the panel. The paper comes into view as far as it needs, and its strip keeps the value, and the rule when the passage was a rule's, in view with it. A press belongs to the value it was made on.
  // The paper sits in the Evidence pane, a scroller of its own inside the page's, and a glide cannot run in both at once: the pane's stops short and leaves the paper's foot cut off. So the scroll is one step.
  const paperRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef<HTMLElement | null>(null);
  const here = selectionKey(selection);
  const [pressedAt, setPressed] = useState<{ on: string; rule?: string; button: boolean } | null>(null);
  const pressed = pressedAt?.on === here ? pressedAt : null;
  const [found, setFound] = useState<{ source: ProvSource | null; located: Located } | null>(null);
  const press = (source: ProvSource, button: HTMLElement | null, rule?: string) => {
    select(source);
    pressedRef.current = button;
    setPressed({ on: here, rule, button: button !== null });
    paperRef.current?.scrollIntoView({ block: "nearest", behavior: "auto" });
  };
  const backToRules = () => {
    const button = pressedRef.current;
    if (!button?.isConnected) return;
    button.scrollIntoView({ block: "nearest", behavior: "auto" });
    button.focus({ preventScroll: true });
  };

  const value = anchor ? displayText(terms, anchor, field) : "No value extracted";
  const fieldName = anchor ? fieldNameOf(anchor, field) : runFieldNames("", [field])[0];
  const missingReason = anchor ? missingText(terms, anchor, field) : "";

  // Which finding this is, in the tree's own words.
  const findingContext =
    selection.kind === "row" && anchor
      ? identityOf(terms, anchor, leafLevel(anchor))
          .filter((entry) => entry.field !== field)
          .map((entry) => entry.text)
          .join(" · ")
      : null;

  const shared = selection.kind === "shared" ? sharedSourcesFor(scopeRows, field) : null;
  const sources = provenance?.sources ?? [];
  const kind = KIND[provenance?.derivation_kind ?? ""];
  const certaintyWord = provenance?.extraction_certainty;
  const certainty = certaintyWord
    ? { label: certaintyLabel(terms, certaintyWord), tone: CERTAINTY_TONE[certaintyWord] }
    : undefined;
  // A shared value covers several findings, each with its own provenance record.
  const scopeProv = scopeRows.map((row) => row.provenance[field] as Provenance | undefined);
  const kindSpread = selection.kind === "shared" ? spread(scopeProv.map((entry) => entry?.derivation_kind)) : null;
  const certaintySpread =
    selection.kind === "shared" ? spread(
            scopeProv.map((entry) => entry?.extraction_certainty),
            (value) => certaintyLabel(terms, value),
            terms.certainty("")
          ) : null;
  const differing = (pick: (entry?: Provenance) => string | undefined) =>
    new Set(scopeProv.map((entry) => pick(entry) ?? "")).size > 1;
  // Identical sources can be listed twice; highlight only the first match.
  const ownSources = shared ? shared.sources.length : sources.length;
  const listed = shared ? shared.sources.map((entry) => entry.source) : sources;
  const activeIndex = listed.findIndex((entry) => sameSource(shown, entry));
  const explainedFor =
    selection.kind === "shared" && anchor
      ? differing((entry) => entry?.derivation) || differing((entry) => entry?.reasoning)
        ? ` · finding ${anchor.row_index + 1}; differs on other findings`
        : ` · same on all ${scopeRows.length} findings`
      : "";

  const ruled = ruleGroupsFor(scopeRows, field);
  const cellValues = anchor?.fields[field];
  const noun = Array.isArray(cellValues) && cellValues.length > 1 ? "values" : "value";
  const rulesSection =
    ruled.groups.length === 0 ? null : (
      <Section strong label={`How the extraction reached ${noun === "values" ? "these values" : "this value"}`}>
        <RulesList
          groups={ruled.groups}
          withoutRules={ruled.withoutRules.length}
          total={scopeRows.length}
          shared={Boolean(shared)}
          stated={provenance?.stated}
          missing={missingReason !== ""}
          noun={noun}
          shown={listed}
          entity={anchor ? leafLevel(anchor).entity : ""}
          column={(name) =>
            anchor && isPopulated(anchor, name) ? displayText(terms, anchor, name) : undefined
          }
          passage={(passage, where, rule) =>
            where.kind === "again" ? (
              <PassageLink source={passage} label={where.label} active={false} onSelect={(button) => press(passage, button, rule.rule)} />
            ) : (
              <SourceCard source={passage} index={0} total={1} active={sameSource(shown, passage)} onSelect={(button) => press(passage, button, rule.rule)} />
            )
          }
        />
      </Section>
    );

  return (
    <div className="flex flex-col gap-4 xl:sticky xl:top-4">
      <section className="rounded-lg border bg-card p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{fieldName}</span>
            </div>
            <div className="mt-1 break-words text-xl font-semibold tracking-tight text-foreground">
              {value}
            </div>
            {findingContext && <div className="mt-1 text-sm text-muted-foreground">{findingContext}</div>}
            {selection.kind === "shared" && (
              <div className="mt-1 text-sm text-muted-foreground">Same on {scopeRows.length} findings</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence"
            title="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {provenance && (kind || certainty || kindSpread) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t pt-4 text-sm text-foreground">
            {kind && <Tag tone={kind.tone}>{kind.label}</Tag>}
            {kind && <span>{kind.gloss}</span>}
            {certainty && <Tag tone={certainty.tone}>{certainty.label}</Tag>}
            {kindSpread && <span className="basis-full text-xs text-mc-tone-caution-ink">Across these findings: {kindSpread}</span>}
            {certaintySpread && (
              <span className="basis-full text-xs text-mc-tone-caution-ink">Certainty across these findings: {certaintySpread}</span>
            )}
          </div>
        )}

        <Section
          label={`Sources${
            shared ? ` (${shared.sources.length})` : sources.length > 1 ? ` (${sources.length})` : ""
          }`}
        >
          <div className="space-y-2">
            {shared
              ? shared.sources.map((entry, index) => (
                  <SourceCard
                    key={`${entry.location}:${index}`}
                    source={entry.source}
                    index={index}
                    total={shared.sources.length}
                    active={index === activeIndex}
                    note={citedBy(entry, scopeRows, field)}
                    onSelect={(button) => press(entry.source, button)}
                  />
                ))
              : sources.map((entry, index) => (
                  <SourceCard
                    key={`${entry.location}:${index}`}
                    source={entry}
                    index={index}
                    total={sources.length}
                    active={index === activeIndex}
                    onSelect={(button) => press(entry, button)}
                  />
                ))}
            {ownSources === 0 && ruled.groups.length > 0 && (
              <p className="text-muted-foreground">This value cites no passage of its own. The rules behind it are below.</p>
            )}
            {showsMigration(provenance?.migration, ownSources) ? (
              <MigrationNote version={provenance!.migration!} />
            ) : (
              ownSources === 0 &&
              ruled.groups.length === 0 && <p className="text-muted-foreground">No source quote recorded.</p>
            )}
            {shared && shared.rowsWithoutSource.length > 0 && shared.sources.length > 0 && (
              <p className="text-xs text-mc-tone-caution-ink">
                {noOwnSource(shared.rowsWithoutSource, scopeRows, field)}
              </p>
            )}
          </div>
        </Section>

        {rulesSection}
        {provenance?.reasoning && (
          <Section label={`Reasoning${explainedFor}`}>
            <Prose size="compact">
              <p>{provenance.reasoning}</p>
            </Prose>
          </Section>
        )}
        {missingReason && <Section label="Why there is no value">{missingReason}</Section>}
      </section>

      <div ref={paperRef} className="flex min-h-[620px] scroll-mb-4 flex-col gap-2 xl:h-[calc(100vh-8rem)]">
        {pressed && (
          <div role="group" aria-label="Value and rule shown in the paper" className="flex shrink-0 flex-col gap-0.5 rounded-lg border bg-card px-3 py-2 text-sm shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 [overflow-wrap:anywhere]">
                <span className="font-semibold text-foreground">
                  {fieldName} {value}
                </span>
                {pressed.rule && <span className="text-muted-foreground"> · {pressed.rule}</span>}
              </p>
              {pressed.button && (
                <button
                  type="button"
                  onClick={backToRules}
                  className="text-xs font-semibold text-mc-ink-accent underline-offset-2 hover:underline"
                >
                  {pressed.rule ? "Back to the rules" : "Back to the sources"}
                </button>
              )}
            </div>
            {shown && (
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {isQuote(shown) && `${words(shown)} `}{locatedSentence(shown, found?.source === shown ? found.located : undefined)}
              </p>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1">
          <EvidencePanel
            key={pdf === "loading" ? "finding" : "found"}
            pdfUrl={pdf}
            source={shown}
            onLocated={(source, located) => setFound({ source, located })}
          />
        </div>
      </div>
    </div>
  );
}
