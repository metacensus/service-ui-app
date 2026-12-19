import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { nextWrite } from "@/lib/signingActivity";
import { useCanSign } from "@/hooks/useCanSign";
import { useToast } from "@/hooks/use-toast";
import {
  filesQuery,
  stageLabels,
  uploadReason,
  uploadFile,
  versionsQuery,
} from "@/features/paper/files";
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
} from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { addPaper, lookUpPublication, papersQuery } from "../data/papers";
import { pdfError } from "../model/pdf";
import { authorsLine, identifiersLine, requestOf, resolveError } from "../model/publication";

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

/** One DOI or PMID, looked up, then added to the topic by a signed write, with an optional PDF uploaded after. */
export function AddPaperForm({ topicId, onDone, onBusy }: AddPaperFormProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canSign = useCanSign();
  const [entry, setEntry] = useState("");
  const [invalid, setInvalid] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [stage, setStage] = useState<Exclude<Stage, Stage.Unspecified>>(Stage.VersionOfRecord);
  const fileError = pdfError(files);
  const pdf = fileError ? undefined : files[0];

  const lookUp = useMutation({ mutationFn: lookUpPublication });
  const upload = useMutation({
    mutationFn: ({ publication, file }: { publication: Publication; file: File }) =>
      uploadFile(publication.id, { stage, published: publication.published }, file),
    onSuccess: async (_, { publication }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: filesQuery(publication.id).queryKey }),
        queryClient.invalidateQueries({ queryKey: versionsQuery(publication.id).queryKey }),
      ]);
      toast({ title: "Paper added with its PDF" });
      onDone();
    },
  });
  const add = useMutation({
    mutationFn: (publication: Publication) => addPaper(topicId, publication.id),
    onSuccess: async (_, publication) => {
      await queryClient.invalidateQueries({ queryKey: papersQuery(topicId).queryKey });
      if (pdf) {
        nextWrite();
        upload.mutate({ publication, file: pdf });
      } else {
        toast({ title: "Paper added" });
        onDone();
      }
    },
  });

  const busy = add.isPending || upload.isPending;
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);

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
    const request = requestOf(entry);
    setInvalid(request === null);
    if (request) lookUp.mutate(request);
  };

  const publication = lookUp.data;
  const items = publication
    ? ([
        { label: "Title", value: publication.title },
        { label: "Identifiers", value: identifiersLine(publication.identifiers) },
        { label: "Authors", value: authorsLine(publication.authors, Infinity) },
        { label: "Journal", value: publication.journal },
        { label: "Published", value: publication.published },
        { label: "Abstract", value: publication.abstract },
      ].filter((item) => item.value) satisfies ComponentProps<typeof DescriptionList>["items"])
    : [];

  const failed = (add.isError && !isChoice(add.error)) || (upload.isError && !isChoice(upload.error));
  const status =
    add.isError && !isChoice(add.error)
      ? saveFailure(add.error, "the paper", { detail: addRefusal(add.error) })
      : upload.isError && !isChoice(upload.error)
        ? `The paper was added. ${saveFailure(upload.error, "its PDF", { kept: "the file", detail: uploadReason(upload.error) })}`
        : add.isSuccess
          ? pdf
            ? "The paper was added. Its PDF is not uploaded yet."
            : "The paper was added. Choose its PDF to upload it."
          : "Adding it puts it in the topic for screening.";

  return (
    <div className="grid gap-4">
      <form className="grid gap-2" onSubmit={onLookUp}>
        <Field error={invalid ? "Enter a DOI or a PMID." : undefined}>
          <Label>DOI or PMID</Label>
          <div className="flex gap-2">
            <Input
              value={entry}
              disabled={busy}
              onChange={(event) => {
                setEntry(event.target.value);
                setInvalid(false);
                lookUp.reset();
                add.reset();
                upload.reset();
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

      {publication && (
        <div className="grid gap-4" onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
          <DescriptionList items={items} />
          <Field error={fileError} description="Optional. One PDF, at most 32 MiB, dropped here or chosen.">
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
          <div className={signRow}>
            <div>
              {add.isSuccess ? (
                <Button
                  badges={["user-signature"]}
                  {...signsProps(canSign, () => pdf && upload.mutate({ publication, file: pdf }), {
                    busy,
                    signing: "the PDF",
                  })}
                  disabled={!pdf}
                >
                  Upload the PDF
                </Button>
              ) : (
                <Button
                  badges={["user-signature"]}
                  {...signsProps(canSign, () => add.mutate(publication), {
                    busy,
                    signing: pdf ? "the paper and its PDF" : "the paper",
                  })}
                  disabled={!!fileError}
                >
                  Add to topic
                </Button>
              )}
            </div>
            <SignPrompt
              signing={add.isPending ? "the paper" : "the PDF"}
              pending={busy}
              error={add.error ?? upload.error}
              asks={pdf && !add.isSuccess ? ["the paper", "its PDF"] : undefined}
              preparing={upload.isPending ? "Preparing the PDF…" : "Getting ready…"}
              choice={
                add.isSuccess
                  ? "Not signed. The paper was added; its PDF was not, and your file is kept."
                  : undefined
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
