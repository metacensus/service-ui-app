// Clean evidence card: tidy styling that keeps every piece of information
// needed to understand the provenance. Same data as EvidenceAside, same product EvidencePanel below.
//
// Everything that explains provenance is shown, open, in labelled sections:
// derivation kind, certainty, every source (with location quality and table
// cell), the rules behind the value and the passages each used, the reasoning,
// derivation inputs, and why a value is missing. For a shared value it also says
// which findings cite which source and name which rules. Only page chrome is
// dropped: the "Evidence inspection" kicker, field code, paper title (already
// the page title), row_index, and "Show in evidence panel" links (the quote is
// the button).

import { useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Prose } from "@metacensus/library-ui";
import EvidencePanel from "@/features/reviewer-workspace/components/EvidencePanel";
import { usePaperPdf } from "@/features/reviewer-workspace/hooks/usePaperPdf";
import {
  dataWorkspaceFieldValue,
  dataWorkspaceValueText,
  humanizeDataWorkspaceField,
} from "@/features/reviewer-workspace/model/dataWorkspace";
import type { PaperMeta, ProvSource, Row, RunLabels } from "@/features/reviewer-workspace/types";
import { ruleGroupsFor, sameSource, showsMigration, type Provenance } from "@/features/reviewer-workspace/model/valueRules";
import { PassageLink, SourceCard } from "./Passage";
import { useReducedMotion } from "@/lib/motion";
import { isQuote, locatedSentence, type Located } from "@/features/reviewer-workspace/model/pdfEvidence";
import { MigrationNote, RulesList } from "./ValueRules";
import { firstSourceFor, selectionKey, type Selection } from "./selection";
import { displayText, fieldLabel, isPopulated, sharedSourcesFor } from "@/features/reviewer-workspace/model/drilldown/groupedFindings";
import { prettyValue } from "@/features/reviewer-workspace/model/drilldown/displayLabel";
import { identityOf, leafLevel, valueText, type Reader } from "@/features/reviewer-workspace/model/drilldown/shape";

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
    tone: "bg-amber-50 text-amber-800",
  },
};

const CERTAINTY: Record<string, { label: string; tone: string }> = {
  clean: { label: "Clean", tone: "bg-mc-tint-grey-fill text-mc-tint-grey-ink" },
  ambiguous: { label: "Ambiguous", tone: "bg-amber-50 text-amber-800" },
  abstained: { label: "Abstained", tone: "bg-mc-alert-fill text-mc-alert-ink" },
};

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
function spread(values: (string | undefined)[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value ?? "not recorded", (counts.get(value ?? "not recorded") ?? 0) + 1);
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
  labels,
  reader,
  activeSource,
  onSourceSelect: select,
  onClose,
}: {
  paper: PaperMeta;
  selection: Selection;
  rowsByIndex: Map<number, Row>;
  labels: RunLabels;
  reader: Reader;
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
  const reduced = useReducedMotion();
  const behavior = reduced ? "auto" : "smooth";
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
    paperRef.current?.scrollIntoView({ block: "nearest", behavior });
  };
  const onSourceSelect = (source: ProvSource) => press(source, null);
  const backToRules = () => {
    const button = pressedRef.current;
    if (!button?.isConnected) return;
    button.scrollIntoView({ block: "nearest", behavior });
    button.focus({ preventScroll: true });
  };

  const value = anchor
    ? dataWorkspaceValueText(dataWorkspaceFieldValue(anchor, field), provenance ?? undefined)
    : "No value extracted";

  // Which finding this is, in the tree's own words.
  const findingContext =
    selection.kind === "row" && anchor
      ? reader === "fieldMap"
        ? ["entity_id", "outcome_id"]
            .filter((name) => name !== field && isPopulated(anchor, name))
            .map((name) => prettyValue(labels, displayText(anchor, name), name, anchor.fields[name]))
            .join(" · ")
        : identityOf(labels, anchor, leafLevel(anchor))
            .filter((entry) => entry.field !== field)
            .map((entry) => valueText(labels, anchor, entry.field))
            .join(" · ")
      : null;

  const shared = selection.kind === "shared" ? sharedSourcesFor(scopeRows, field) : null;
  const sources = provenance?.sources ?? [];
  const kind = KIND[provenance?.derivation_kind ?? ""];
  const certainty = CERTAINTY[provenance?.extraction_certainty ?? ""];
  // A shared value covers several findings, each with its own provenance record.
  const scopeProv = scopeRows.map((row) => row.provenance[field] as Provenance | undefined);
  const kindSpread = selection.kind === "shared" ? spread(scopeProv.map((entry) => entry?.derivation_kind)) : null;
  const certaintySpread =
    selection.kind === "shared" ? spread(scopeProv.map((entry) => entry?.extraction_certainty)) : null;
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
          missing={Boolean(provenance?.missing_reason)}
          noun={noun}
          shown={listed}
          column={(name) =>
            anchor && isPopulated(anchor, name)
              ? prettyValue(labels, displayText(anchor, name), name, anchor.fields[name])
              : undefined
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
      <section className="rounded-lg border bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{fieldLabel(labels, field)}</span>
            </div>
            <div className="mt-1 break-words text-xl font-semibold tracking-tight text-foreground">
              {prettyValue(labels, value, field, anchor?.fields[field])}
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
            {kindSpread && <span className="basis-full text-xs text-amber-800">Across these findings: {kindSpread}</span>}
            {certaintySpread && (
              <span className="basis-full text-xs text-amber-800">Certainty across these findings: {certaintySpread}</span>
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
                    key={`${entry.location}:${entry.page}:${index}`}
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
                    key={`${entry.location}:${entry.page}:${index}`}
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
              <p className="text-xs text-amber-800">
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
        {provenance?.source_components?.length ? (
          <Section label="Derivation inputs">
            <ul className="space-y-1">
              {provenance.source_components.map((component, index) => (
                <li key={`${component.label}:${index}`} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-muted-foreground">{humanizeDataWorkspaceField(component.label)}</span>
                  <span className="font-medium text-foreground">{dataWorkspaceValueText(component.value)}</span>
                  {component.sources.map((entry, sourceIndex) => (
                    <button
                      key={`${entry.location}:${entry.page}:${sourceIndex}`}
                      type="button"
                      onClick={() => onSourceSelect(entry)}
                      className="rounded-sm border border-transparent px-1 text-xs font-medium text-mc-ink-accent hover:border-mc-line-accent hover:bg-secondary"
                    >
                      p. {entry.page}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {provenance?.missing_reason && <Section label="Why there is no value">{provenance.missing_reason}</Section>}
      </section>

      <div ref={paperRef} className="flex min-h-[620px] scroll-mb-4 flex-col gap-2 xl:h-[calc(100vh-8rem)]">
        {pressed && (
          <div role="group" aria-label="Value and rule shown in the paper" className="flex shrink-0 flex-col gap-0.5 rounded-lg border bg-white px-3 py-2 text-sm shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 [overflow-wrap:anywhere]">
                <span className="font-semibold text-foreground">
                  {fieldLabel(labels, field)} {value}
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
