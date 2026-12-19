import { isChoice, saveFailure, signRow, SignPrompt, signsProps } from "@/components/shared/SignedWrite";
import { useCanSign } from "@/hooks/useCanSign";
import { useToast } from "@/hooks/use-toast";
import { PublicationVersion_Stage as Stage, type PublicationVersion } from "@metacensus/library-api";
import { Button, Field, Input, Label, RadioGroup, Select, StatusLine } from "@metacensus/library-ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type DragEvent, type FormEvent, useId, useRef, useState } from "react";
import {
  filesQuery,
  maxBytes,
  stageLabels,
  uploadReason,
  uploadFile,
  versionLabel,
  versionsQuery,
  type VersionChoice,
} from "./files";

/** The version select's value before a version is picked. */
const choose = "";
const another = "another";

const preferred = (versions: PublicationVersion[]) =>
  versions.find((version) => version.stage === Stage.VersionOfRecord)?.id ?? choose;

type Named = Exclude<Stage, Stage.Unspecified>;

const stageOptions = Object.entries(stageLabels).map(([value, label]) => ({
  value: value as Named,
  label,
}));

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** One PDF, uploaded as a file of a version the publication holds or of one named here. */
export function Upload({
  publicationId,
  versions,
}: {
  publicationId: string;
  versions: PublicationVersion[];
}) {
  const heading = useId();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canSign = useCanSign();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [picked, setPicked] = useState<string>();
  const versionId = picked ?? preferred(versions);
  const [stage, setStage] = useState<Named | null>(null);
  const [published, setPublished] = useState("");
  const [tried, setTried] = useState(false);

  const upload = useMutation({
    mutationFn: ({ version, file }: { version: VersionChoice; file: File }) =>
      uploadFile(publicationId, version, file),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: filesQuery(publicationId).queryKey }),
        queryClient.invalidateQueries({ queryKey: versionsQuery(publicationId).queryKey }),
      ]);
      toast({ title: "File uploaded" });
      if (input.current) input.current.value = "";
      setFile(undefined);
      setPicked(undefined);
      setStage(null);
      setPublished("");
      setTried(false);
    },
  });

  const fileError = !file
    ? "Choose a PDF."
    : !isPdf(file)
      ? "The file must be a PDF."
      : file.size > maxBytes
        ? "The file is larger than 32 MiB."
        : undefined;
  const versionError = versionId === choose ? "Choose the version." : undefined;
  const stageError =
    versionId === another && stage === null ? "Choose the version's stage." : undefined;

  const chooseFile = (chosen: File | undefined) => {
    setFile(chosen);
    upload.reset();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const version =
      versionId !== another ? { id: versionId } : stage && { stage, published: published.trim() };
    if (fileError || versionError || !version || !file) return;
    upload.mutate({ version, file });
  };

  // A dropped file goes into the input, which then names it as a chosen one would.
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (input.current) input.current.files = event.dataTransfer.files;
    chooseFile(event.dataTransfer.files[0]);
  };

  return (
    <form
      aria-labelledby={heading}
      className="grid gap-3"
      onSubmit={onSubmit}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <h3 id={heading} className="font-semibold">
        Upload a file
      </h3>
      <Field error={tried ? fileError : undefined} description="One PDF, at most 32 MiB.">
        <Label>PDF</Label>
        <Input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => chooseFile(event.target.files?.[0])}
        />
      </Field>
      <Field error={tried ? versionError : undefined}>
        <Label>Version</Label>
        <Select value={versionId} onChange={(event) => setPicked(event.target.value)}>
          <option value={choose} disabled>
            Choose
          </option>
          {versions.map((version) => (
            <option key={version.id} value={version.id}>
              {versionLabel(version)}
            </option>
          ))}
          <option value={another}>Another version</option>
        </Select>
      </Field>
      {versionId === another && (
        <>
          <Field error={tried ? stageError : undefined}>
            <RadioGroup
              label="Stage"
              options={stageOptions}
              value={stage}
              onChange={setStage}
            />
          </Field>
          <Field description="As its publisher or repository dates it, like 2021 Mar 4.">
            <Label>Published</Label>
            <Input value={published} onChange={(event) => setPublished(event.target.value)} />
          </Field>
        </>
      )}
      <StatusLine state={upload.isError && !isChoice(upload.error) ? "failed" : "idle"}>
        {upload.isError && !isChoice(upload.error)
          ? saveFailure(upload.error, "the file", { kept: "the file", detail: uploadReason(upload.error) })
            : "Your key signs the upload, so the file is recorded as yours."}
      </StatusLine>
      <div className={signRow}>
        <div>
          <Button badges={["user-signature"]} type="submit" {...signsProps(canSign, undefined, { busy: upload.isPending, signing: "the file" })}>
            Upload
          </Button>
        </div>
        <SignPrompt
          signing="the file"
          pending={upload.isPending}
          error={upload.error}
          preparing="Preparing the file…"
          choice="Not signed. The file was not uploaded, and it is still chosen."
        />
      </div>
    </form>
  );
}
