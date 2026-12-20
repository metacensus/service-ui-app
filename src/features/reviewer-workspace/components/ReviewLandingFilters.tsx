"use client";

import { Field, Label, Select, SegmentedControl } from "@metacensus/library-ui";
import { useTopicPapers } from "@/features/papers";
import { Of } from "./Of";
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
  /** The papers to filter by, as paper ids. */
  paperOptions: string[];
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
  paperOptions,
  visibleCount,
  totalCount,
  onChange,
  approvedOnly,
  onApprovedOnly,
  showCandidates,
  onShowCandidates,
}: ReviewLandingFiltersProps) => {
  const { name } = useTopicPapers(topicId);
  const options = paperOptions
    .map((paperId) => ({ value: paperId, label: name(paperId) }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }) || (a.value < b.value ? -1 : 1));
  const update = (patch: Partial<ReviewTaskFilters>) =>
    onChange({ ...filters, ...patch });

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
              <option key={option.value} value={option.value}>
                {option.label}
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {approvedOnly !== null && (
          <label className="flex cursor-pointer items-center gap-1.5 text-foreground">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={approvedOnly}
              onChange={(event) => onApprovedOnly(event.target.checked)}
            />
            Approved papers only
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-1.5 text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={showCandidates}
            onChange={(event) => onShowCandidates(event.target.checked)}
          />
          Show unselected candidates
        </label>
        <span>
          Showing <Of count={visibleCount} total={totalCount} />
        </span>
      </div>
    </div>
  );
};

export default ReviewLandingFilters;
