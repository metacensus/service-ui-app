import { useQuery } from "@tanstack/react-query";
import { Dialog, ErrorState, LoadingState, Notice } from "@metacensus/library-ui";
import { PdfReader } from "@metacensus/library-ui/pdf";
import { usePaperSource, type PaperFile } from "./data";
import { passageQuery } from "./queries";
import { whereOf, type Printed } from "./model";

const PASSAGE_MARK = "passage";

export type FocusModeProps = {
  open: boolean;
  onClose: () => void;
  printed: Printed;
  /** The study's name. */
  study: string;
  /** The file the run read; none where the run did not record it. */
  file: PaperFile | undefined;
  /** What to search the PDF for, best first. */
  sought: readonly string[];
};

const opening = <LoadingState label="Opening the paper" count={6} />;

const Reader = ({ file, sought, where }: { file: PaperFile; sought: readonly string[]; where: string }) => {
  const paper = usePaperSource(file);
  if (paper.isPending) return opening;
  if (paper.isError) return <ErrorState onRetry={() => void paper.refetch()}>The paper's files could not be read.</ErrorState>;
  if (!paper.source) return <Notice tone="info">The publication no longer lists the file the run read.</Notice>;
  return <Passage source={paper.source} sought={sought} where={where} />;
};

const Passage = ({ source, sought, where }: { source: NonNullable<ReturnType<typeof usePaperSource>["source"]>; sought: readonly string[]; where: string }) => {
  const passage = useQuery(passageQuery(source, sought));
  if (passage.isPending) return opening;
  if (passage.isError) return <ErrorState onRetry={() => void passage.refetch()}>The paper's file could not be opened.</ErrorState>;
  const anchor = passage.data;
  return (
    <>
      {!anchor && <Notice tone="info">The passage's words were not found in this PDF, so it opens at its first page.</Notice>}
      <PdfReader
        source={source}
        marks={anchor ? [{ id: PASSAGE_MARK, anchor, label: `${where}: ${sought[0] ?? ""}` }] : []}
        target={anchor ? { mark: PASSAGE_MARK } : { page: 1 }}
        className="h-[480px] min-h-0"
      />
    </>
  );
};

/** A passage in focus mode, a breadcrumb in its header naming the study and
 *  where in it the passage is, whose study steps back to the canvas, over its
 *  PDF with the passage marked on its page. */
export function FocusMode({ open, onClose, printed, study, file, sought }: FocusModeProps) {
  const where = whereOf(printed.evidence);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-2 text-base font-normal">
          <button type="button" className="underline" onClick={onClose}>
            {study}
          </button>
          <span>›</span>
          <span aria-current="location">{where}</span>
        </span>
      }
      className="w-240"
    >
      <div className="flex max-h-[540px] flex-col gap-3">
        {open &&
          (file ? (
            <Reader file={file} sought={sought} where={where} />
          ) : (
            <Notice tone="info">The run did not record which file of this paper it read, so its passage cannot open.</Notice>
          ))}
      </div>
    </Dialog>
  );
}
