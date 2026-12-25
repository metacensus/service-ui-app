"use client";

import { Checkbox, Field, Label, Select, SegmentedControl } from "@metacensus/library-ui";
import { byPaperName, useTopicPapers } from "@/features/papers";
import { Of } from "./Of";
import { fmt } from "../model/display";
import { kindHeading } from "../model/unitMeta";
import type { ReviewTaskKind } from "../data/reviewIndex";
import {
  REVIEW_LANDING_ALL,
  type ReviewLandingStatusFilter,
  type ReviewTaskFilters,
} from "../model/reviewTasks";

type ReviewLandingOption<T extends string = string> = {
  value: T;
  label: string;
};

type ReviewLandingFiltersProps = {
  topicId: string;
  filters: ReviewTaskFilters;
  paperIds: string[];
  kinds: ReviewTaskKind[];
  /** Unselected candidates in scope, which the toggle adds. */
  candidates: number;
  visibleCount: number;
  totalCount: number;
  onChange: (filters: ReviewTaskFilters) => void;
  /** Null where the toggle is not offered: the run has no approved version yet. */
  approvedOnly: boolean | null;
  onApprovedOnly: (only: boolean) => void;
  showCandidates: boolean;
  onShowCandidates: (show: boolean) => void;
};

const STATUS_OPTIONS: ReviewLandingOption<ReviewLandingStatusFilter>[] = [
  { value: REVIEW_LANDING_ALL, label: "All" },
  { value: "open", label: "Open" },
  { value: "decided", label: "Decided" },
];

const ReviewLandingFilters = ({
  topicId,
  filters,
  paperIds,
  kinds,
  candidates,
  visibleCount,
  totalCount,
  onChange,
  approvedOnly,
  onApprovedOnly,
  showCandidates,
  onShowCandidates,
}: ReviewLandingFiltersProps) => {
  const { name } = useTopicPapers(topicId);
  const options = paperIds.map((id) => ({ id, name: name(id) })).sort(byPaperName);
  const update = (patch: Partial<ReviewTaskFilters>) =>
    onChange({ ...filters, ...patch });

  // The count shows only while a filter narrows the list beyond the open tasks.
  const narrowed =
    filters.paperId !== REVIEW_LANDING_ALL || filters.kind !== REVIEW_LANDING_ALL || filters.status === "decided";

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex flex-wrap items-end gap-4">
        <Field>
          <Label htmlFor="review-paper-filter">Paper</Label>
          <Select
            id="review-paper-filter"
            value={filters.paperId}
            onChange={(event) => update({ paperId: event.target.value })}
          >
            <option value={REVIEW_LANDING_ALL}>All papers</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <Label htmlFor="review-kind-filter">Kind</Label>
          <Select
            id="review-kind-filter"
            value={filters.kind}
            onChange={(event) => update({ kind: event.target.value })}
          >
            <option value={REVIEW_LANDING_ALL}>All kinds</option>
            {kinds.map((kind) => (
              <option key={kind} value={kind}>
                {kindHeading(kind)}
              </option>
            ))}
          </Select>
        </Field>
        <SegmentedControl
          label="Status"
          options={STATUS_OPTIONS}
          value={filters.status}
          onChange={(status) => update({ status })}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {approvedOnly !== null && (
          <Checkbox
            label="Approved papers only"
            checked={approvedOnly}
            onChange={(event) => onApprovedOnly(event.target.checked)}
          />
        )}
        <Checkbox
          label={candidates > 0 ? `Show unselected candidates (+${fmt(candidates)})` : "Show unselected candidates"}
          checked={showCandidates}
          onChange={(event) => onShowCandidates(event.target.checked)}
        />
        {narrowed && (
          <span className="text-xs text-muted-foreground">
            Showing <Of count={visibleCount} total={totalCount} />
          </span>
        )}
      </div>
    </div>
  );
};

export default ReviewLandingFilters;
