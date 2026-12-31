import { saveFailure, sealedBadges } from "@/components/shared/SignedWrite";
import { useRouterLink } from "@/lib/routerLink";
import { stageLabels, uploadReason, uploadFile } from "@/features/paper/files";
import { pdfError, pdfHint } from "@/features/paper/pdf";
import { filesQuery, versionsQuery, maxFileBytesQuery } from "@/features/paper/queries";
import {
  ApiError,
  type Publication,
  PublicationVersion_Stage as Stage,
} from "@metacensus/library-api";
import {
  Button,
  DescriptionList,
  Dialog,
  Field,
  Input,
  Label,
  Select,
  StatusLine,
  Textarea,
  publicationDateText,
} from "@metacensus/library-ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { addPaper, lookUpPublication } from "../data/papers";
import { paperPath } from "./PaperLink";
import { type Entries, notIdentifier, parseEntries } from "../model/identifiers";
import { authorsLine, identifiersLine, requestOf, resolveError } from "../model/publication";
import { IdentifierRows } from "./IdentifierRows";
import { papersQuery, resolvedKey } from "../data/queries";

type AddPaperDialogProps = {
  open: boolean;
  onClose: () => void;
  topicId: string;
  topicName: string | undefined;
};

export function AddPaperDialog({ open, onClose, topicId, topicName }: AddPaperDialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={topicName ? `Add a paper to ${topicName}` : "Add a paper"}
      busy={busy}
    >
      {open && <AddPaperForm topicId={topicId} onDone={onClose} onBusy={setBusy} />}
    </Dialog>
  );
}

type AddPaperFormProps = {
  topicId: string;
  onDone: () => void;
  onBusy?: (busy: boolean) => void;
};

const addRefusal = (error: unknown): string | undefined =>
  error instanceof ApiError && error.status === 409 ? "This paper is already in the topic." : undefined;

/**
 * One DOI or PMID, looked up, then added to the topic, with an optional PDF
 * uploaded after; or several, each looked up and the chosen ones added at once.
 */
export function AddPaperForm({ topicId, onDone, onBusy }: AddPaperFormProps) {
  const queryClient = useQueryClient();
  const link = useRouterLink();
  const [entry, setEntry] = useState("");
  const [invalid, setInvalid] = useState<string>();
  // The identifiers of a lookup of several, which `IdentifierRows` resolves.
  const [listed, setListed] = useState<Entries>();
  // Counts the lookups of a list, so each starts its rows afresh.
  const [lookups, setLookups] = useState(0);
  const [adding, setAdding] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<Exclude<Stage, Stage.Unspecified>>(Stage.VersionOfRecord);
  const { data: maxFileBytes } = useQuery(maxFileBytesQuery);
  const fileError = pdfError(files, maxFileBytes);
  const pdf = fileError ? undefined : files[0];

  const lookUp = useMutation({ mutationFn: lookUpPublication });
  const upload = useMutation({
    mutationFn: ({ publication, file }: { publication: Publication; file: File }) =>
      uploadFile(publication.id, { stage, published: publicationDateText(publication.published) ?? "" }, file),
    onSuccess: async (_, { publication }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: filesQuery(publication.id).queryKey }),
        queryClient.invalidateQueries({ queryKey: versionsQuery(publication.id).queryKey }),
      ]);
    },
  });
  const add = useMutation({
    mutationFn: (publication: Publication) => addPaper(topicId, publication.id),
    onSuccess: async (_, publication) => {
      await queryClient.invalidateQueries({ queryKey: papersQuery(topicId).queryKey });
      if (pdf) upload.mutate({ publication, file: pdf });
    },
  });
  // The step after the add: the paper is in, and nothing is left to upload.
  const added = add.isSuccess && (!pdf || upload.isSuccess) ? add.data : undefined;

  const busy = add.isPending || upload.isPending || adding;
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);

  const another = () => {
    setEntry("");
    setFiles([]);
    setListed(undefined);
    lookUp.reset();
    add.reset();
    upload.reset();
  };

  const choose = (chosen: FileList | null | undefined) => {
    setFiles(Array.from(chosen ?? []));
    upload.reset();
  };

  // A dropped file goes into the input, which then names it as a chosen one would.
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (busy) return;
    if (input.current) input.current.files = event.dataTransfer.files;
    choose(event.dataTransfer.files);
  };

  const onLookUp = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseEntries(entry);
    const [only] = parsed.entries;
    setListed(undefined);
    lookUp.reset();
    if (!only) return setInvalid("Enter a DOI or a PMID.");
    if (parsed.entries.length > 1) {
      // Removing the old answers aborts a run still resolving, so no entry is asked twice,
      // and looking up again asks the server again, so a lookup that failed can be tried.
      queryClient.removeQueries({ queryKey: resolvedKey });
      setInvalid(undefined);
      setLookups((count) => count + 1);
      return setListed(parsed);
    }
    // One entry that is neither a DOI nor a PMID is named in the field; any other goes to the server.
    setInvalid(parsed.invalid.length ? notIdentifier(only) : undefined);
    if (!parsed.invalid.length) lookUp.mutate(requestOf(only)!);
  };

  const publication = listed ? undefined : lookUp.data;
  const items = publication
    ? ([
        { label: "Title", value: publication.title },
        { label: "Identifiers", value: identifiersLine(publication.identifiers) },
        { label: "Authors", value: authorsLine(publication.authors, Infinity) },
        { label: "Journal", value: publication.journal },
        { label: "Published", value: publicationDateText(publication.published) },
        { label: "Abstract", value: publication.abstract },
      ].filter((item) => item.value) satisfies ComponentProps<typeof DescriptionList>["items"])
    : [];

  const failed = add.isError || upload.isError;
  const status = add.isError
    ? saveFailure(add.error, "the paper", { detail: addRefusal(add.error), signed: false })
    : upload.isError
      ? `The paper was added. ${saveFailure(upload.error, "its PDF", { kept: "the file", detail: uploadReason(upload.error), signed: false })}`
      : add.isSuccess
        ? pdf
          ? "The paper was added. Its PDF is not uploaded yet."
          : "The paper was added. Choose its PDF to upload it."
        : "Adding it puts it in the topic for screening.";

  if (added) {
    const paper = link(paperPath(topicId, added.id));
    return (
      <div className="grid gap-4">
        <StatusLine state="done">{pdf ? "Added with its PDF." : "Added."}</StatusLine>
        <div className="flex flex-wrap gap-2">
          <Button href={paper.href} {...paper.linkProps}>
            Open the paper
          </Button>
          <Button variant="secondary" onClick={another}>
            Add another
          </Button>
          <Button variant="text" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <form className="grid gap-2" onSubmit={onLookUp}>
        <Field error={invalid} description="One, or several separated by spaces, commas or new lines.">
          <Label>DOI or PMID</Label>
          <div className="flex items-start gap-2">
            <Textarea
              value={entry}
              rows={2}
              disabled={busy}
              onChange={(event) => {
                setEntry(event.target.value);
                setInvalid(undefined);
                setListed(undefined);
                lookUp.reset();
                add.reset();
                upload.reset();
              }}
              // Enter looks up; Shift+Enter starts the next identifier on a line of its own.
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.shiftKey) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
              placeholder="10.1000/xyz123 or 12345678"
              autoComplete="off"
            />
            <Button type="submit" variant="secondary" disabled={lookUp.isPending || busy}>
              Look up
            </Button>
          </div>
        </Field>
        <StatusLine state={lookUp.isPending ? "busy" : lookUp.isError ? "failed" : "idle"}>
          {lookUp.isPending
            ? "Looking it up…"
            : lookUp.isError
              ? (resolveError(lookUp.error) ?? "The lookup failed. Try again.")
              : "Look up fills in the paper from its DOI or PMID."}
        </StatusLine>
      </form>

      {listed && <IdentifierRows key={`${lookups} ${listed.entries.join(" ")}`} topicId={topicId} entries={listed} onBusy={setAdding} onDone={onDone} />}

      {publication && (
        <div className="grid gap-4" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
          <DescriptionList items={items} />
          <Field error={fileError} description={`Optional. ${pdfHint(maxFileBytes)} Dropped here or chosen.`}>
            <Label>PDF</Label>
            <Input
              ref={input}
              type="file"
              accept="application/pdf,.pdf"
              disabled={busy}
              onChange={(event) => choose(event.target.files)}
            />
          </Field>
          {pdf && (
            <Field>
              <Label>Version</Label>
              <Select
                value={stage}
                disabled={busy}
                onChange={(event) => setStage(event.target.value as typeof stage)}
              >
                {Object.entries(stageLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <StatusLine state={failed ? "failed" : "idle"}>
            {status}
          </StatusLine>
          <div>
            {add.isSuccess ? (
              <Button
                onClick={() => pdf && upload.mutate({ publication, file: pdf })}
                aria-busy={busy || undefined}
                badges={sealedBadges}
                disabled={!pdf || busy}
              >
                Upload the PDF
              </Button>
            ) : (
              <Button
                onClick={() => add.mutate(publication)}
                aria-busy={busy || undefined}
                badges={pdf ? sealedBadges : undefined}
                disabled={!!fileError || busy}
              >
                Add to topic
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
