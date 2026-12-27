import { useId, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { AnalysisSelection } from "@metacensus/library-api";
import { byPaperName, useTopicPapers } from "@/features/papers";
import type { RunData } from "./model";
import { paperList } from "./papers";
import { usePaperPreview } from "./usePaperPreview";

/** The papers the selection keeps: "Papers · 4 of 6 kept", opening a list of every paper, each kept one by name and each
 *  other with why it is left out. It follows the selection as it is edited, before it is saved. Where the preview is not
 *  served or fails, it says the list is unavailable and leaves the rest of Your data as it was. */
export const PapersLine = ({ topicId, data, shown }: { topicId: string; data: RunData | undefined; shown: AnalysisSelection | undefined }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { name } = useTopicPapers(topicId);
  const preview = usePaperPreview(topicId, data, shown);
  const listed = data && !preview.unavailable && !preview.waiting ? paperList(data, shown, preview.papers) : undefined;
  const status = listed ? `${listed.kept} of ${listed.papers.length} kept` : preview.unavailable ? "unavailable" : "reading";
  const sorted = listed?.papers.map((paper) => ({ ...paper, id: paper.paperId, name: name(paper.paperId) })).sort((a, b) => Number(b.kept) - Number(a.kept) || byPaperName(a, b));
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div data-papers="" aria-busy={preview.busy} className="min-w-0">
      <button
        type="button"
        aria-expanded={listed ? open : undefined}
        aria-controls={listed ? id : undefined}
        disabled={!listed}
        onClick={() => setOpen((was) => !was)}
        className="flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-sm hover:bg-(--wb-code) disabled:cursor-default disabled:hover:bg-transparent"
      >
        <Chevron aria-hidden className={`size-4 ${listed ? "" : "opacity-40"}`} />
        <span>
          <span className="text-xs font-semibold">Papers</span> · {status}
        </span>
      </button>
      {preview.unavailable && <p className="px-2 text-xs text-muted-foreground">{preview.unavailable}</p>}
      {listed && open && (
        <ul id={id} className="mt-1 flex flex-col gap-1 px-2">
          {sorted!.map((paper) => (
            <li key={paper.id} data-paper={paper.kept ? "kept" : "left-out"} className={`min-w-0 text-sm ${paper.kept ? "" : "text-muted-foreground"}`}>
              <span className="break-words">{paper.name}</span>
              {paper.reason && <span className="block text-xs break-words">{paper.reason}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
