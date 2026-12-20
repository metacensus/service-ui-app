// Review-state types for the local reviewer-workspace port.
// These keep the non-visual data/model layer independent from any one domain's frozen fixture.

export type SourceRect = { x: number; y: number; w: number; h: number };
export type SourceLocation = { page: number; rects: SourceRect[] }[];

export type CertaintyCounts = Record<string, number>;
export type TierCounts = Record<string, number>;

export interface PaperMeta {
  paper_id: string;
  document_id: string;
  title: string;
  pdf: string;
  page_count: number;
  row_count: number;
  abstained_count: number;
  field_fill_rate: number;
  certainty_counts: CertaintyCounts;
  tier_counts: TierCounts;
  pdf_available?: boolean;
  /** The paper's publication, whose files hold its PDF when the run names none. */
  publication_id?: string;
  highlight_stats?: Partial<RectStats>;
}

export interface GateInfo {
  blocking_total: number;
  by_tier: Record<string, number>;
}

export type SchemaSemanticRole =
  | "citation"
  | "study"
  | "population"
  | "exposure"
  | "comparator"
  | "outcome"
  | "subgroup"
  | "count"
  | "percentage"
  | "continuous_result"
  | "effect_estimate"
  | "uncertainty"
  | "reported_value"
  | "standardized_value"
  | "provenance"
  | "technical";

export interface RectStats {
  exact?: number;
  table_region?: number;
  page_only?: number;
  pdf_missing?: number;
  not_resolved_for_demo?: number;
}

/**
 * Display labels for one run, drawn from the run's vocabularies.
 * Stored values stay in tooltips and in "All extracted fields"; anything unlabeled shows as stored.
 */
export interface RunLabels {
  field_labels: Record<string, string>;
  /** Field → stored ID → label. */
  id_labels: Record<string, Record<string, string>>;
  /** effect_size_type → the measure's short name on a result ("OR"). */
  measure_labels: Record<string, string>;
  /** comparison_group_type → the genetic model shown on a result ("per allele"). */
  frame_tags: Record<string, string>;
}

/** One entry of a vocabulary the run serves, with the fields of the entity that hold the vocabulary, by the names a row gives them. */
export type SchemaGroupLabel = { vocabulary: string; id: string; label: string; aliases: string[]; fields: string[] };

/** One entity of the run's latest frame, placed under its parent. */
export type SchemaGroup = {
  /** The entity's name. */
  name: string;
  title: string;
  /** 0 for a root: an entity whose parent is not in the frame. */
  depth: number;
  /** Its fields, by their names in the schema summary. */
  fields: string[];
  /** The vocabularies its fields name. */
  vocabularies: string[];
  /** The entries of those the run serves. */
  labels: SchemaGroupLabel[];
};

export interface IdentityDimension {
  field: string;
  description: string;
}

export interface Manifest {
  run_id: string;
  domain: string;
  snapshot_format_version: string;
  exported_at: string;
  blind: boolean;
  schema_version: string;
  has_eval: boolean;
  identity_dimensions?: IdentityDimension[];
  papers: PaperMeta[];
  tier_totals: Record<string, number>;
  gate: GateInfo;
  rect_stats: RectStats;
}

export interface Identity {
  document_id?: string;
  site_region_raw?: string;
  intervention_raw?: string;
  outcome_raw?: string;
  result_group_id?: string;
  [k: string]: unknown;
}

export type ResolutionKind =
  | "exact"
  | "partial_quote"
  | "table_region"
  | "page_only"
  | "not_resolved_for_demo";

export interface ProvSource {
  quote: string;
  location: string;
  page: number;
  cell?: { row: string; column: string };
  resolution?: ResolutionKind;
  highlight?: SourceLocation;
}

export interface ReviewHistoryEntry {
  action?: string;
  [k: string]: unknown;
}

export interface SourceComponent {
  label: string;
  value: unknown;
  sources: ProvSource[];
}

export interface ProvenanceEntry {
  type: "paper" | "derived";
  derivation?: string;
  derivation_kind?: "verbatim" | "derived" | "inferred";
  extraction_certainty?: "clean" | "ambiguous" | "abstained";
  reasoning?: string;
  source_components?: SourceComponent[];
  review_history?: ReviewHistoryEntry[];
  sources: ProvSource[];
}

/** One row of a finding's lineage, a top-level row first and the finding last. */
export interface RowLevel {
  entity: string;
  key: string;
  /** The names, in `Row.fields`, of the fields whose values identify the row within its parent. */
  keyFields: string[];
  /** The names, in `Row.fields`, of the entity's fields in the schema's order. */
  fields: string[];
}

/** A quantity as the run read it: its printed form, its scale and its bounds. */
export interface QuantityValue {
  asPrinted: string;
  scale: string;
  /** A decimal; empty when the quantity is a range. */
  value: string;
  lower?: { asPrinted: string; value: string };
  upper?: { asPrinted: string; value: string };
}

export interface Row {
  row_index: number;
  identity: Identity;
  /** By field name: bare, or qualified by its entity (`entity.field`) where two entities of the run share it. */
  fields: Record<string, unknown>;
  provenance: Record<string, ProvenanceEntry>;
  /** The rows the finding is read from, from the run's schema; unset for a finding that comes from elsewhere. */
  lineage?: RowLevel[];
}

export type UnitKind =
  | "read_item"
  | "verify_table"
  | "verify_section"
  | "vocab_mapping"
  | "vocab_normalization"
  | "abstention_policy"
  | "spot_check";

export type UnitTier = 1 | 2 | 3;

export type SuggestedAction =
  | "verify_then_approve"
  | "read_each"
  | "decide_mapping"
  | "decide_policy"
  | "spot_check_then_approve"
  | "bulk_approve";

export interface UnitMember {
  row_index: number;
  field: string;
}

export interface UnitAnchor {
  location?: string;
  page?: number;
  table_title?: string;
  validation?: string;
  field?: string;
  label?: string;
  fields?: string[];
  [k: string]: unknown;
}

export interface ReviewUnit {
  id: string;
  kind: UnitKind;
  tier: UnitTier;
  gate_blocking: boolean;
  title: string;
  why: string;
  paper_id: string | null;
  anchor?: UnitAnchor;
  members: UnitMember[];
  member_count: number;
  sample?: UnitMember[];
  suggested_action: SuggestedAction;
}

export interface TopValue {
  value: string;
  count: number;
}

export interface NumericStats {
  min: number;
  max: number;
  count_non_null: number;
}

export interface SchemaField {
  name: string;
  type: string | null;
  required: boolean | null;
  identity_dimension: boolean | null;
  description: string | null;
  non_null_count: number;
  total_count: number;
  fill_rate: number;
  papers_populating: number;
  distinct_values: number;
  numeric?: NumericStats;
  top_values?: TopValue[];
}

export interface SchemaSummary {
  /** The schema's digest, which identifies it. */
  sha256: string;
  /** The schema's label inside its run. */
  version: string;
  field_count: number;
  top_n: number;
  fields: SchemaField[];
}

export type ReviewComment = {
  id: number;
  run_id: string;
  paper_id: string;
  row_index: number | null;
  field: string | null;
  unit_id?: string;
  author: string;
  text: string;
  created_at: string;
};

export type NewReviewComment = Omit<ReviewComment, "id" | "created_at">;

export type StoredComments = {
  version: 1;
  comments: ReviewComment[];
};

export type ReviewerPersistenceAdapter = {
  getStorageMode(): Promise<"persistent" | "memory">;
  listComments(runId: string): Promise<ReviewComment[]>;
  addComment(comment: NewReviewComment): Promise<ReviewComment>;
};
