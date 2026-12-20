import { SegmentedControl } from "@metacensus/library-ui";
import { byPaperName, PaperLink, useTopicPapers } from "@/features/papers";
import type { FrameRead } from "../../data/api-schema";
import { frameName } from "../../model/schemaFrames";

type FramePickerProps = {
  frames: FrameRead[];
  /** The digest of the schema shown. */
  selected: string;
  onSelect: (sha256: string) => void;
  topicId: string;
};

/**
 * The run's schemas, each by its label and digest with its paper count; one
 * schema is a quiet line, not a choice. The papers whose results name the
 * schema shown open beneath.
 */
export function FramePicker({ frames, selected, onSelect, topicId }: FramePickerProps) {
  const { name } = useTopicPapers(topicId);
  const frame = frames.find((entry) => entry.sha256 === selected);
  if (!frame) return null;
  const papers = frame.paperIds.map((id) => ({ id, name: name(id) })).sort(byPaperName);
  return (
    <div className="mt-4 text-sm" data-testid="schema-frames">
      {frames.length > 1 ? (
        <SegmentedControl
          label="Schema"
          value={selected}
          options={frames.map((entry) => ({ value: entry.sha256, label: `${frameName(entry)} · ${entry.paperIds.length}` }))}
          onChange={onSelect}
        />
      ) : (
        <p className="font-mono text-xs text-muted-foreground">{frameName(frame)}</p>
      )}
      <details className="mt-2" key={frame.sha256}>
        <summary className="w-fit cursor-pointer text-xs text-foreground">
          {`${papers.length} ${papers.length === 1 ? "paper" : "papers"}`}
        </summary>
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {papers.map((paper) => (
            <li key={paper.id}>
              <PaperLink topicId={topicId} paperId={paper.id} />
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
