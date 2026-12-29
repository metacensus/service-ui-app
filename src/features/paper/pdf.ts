
const MIB = 1024 * 1024;

const sizeText = (bytes: number) => `${Number((bytes / MIB).toFixed(1))} MiB`;

/** What the file field says of the cap: nothing of size where the server reports none. */
export const pdfHint = (maxFileBytes?: number | null): string =>
  maxFileBytes ? `One PDF, at most ${sizeText(maxFileBytes)}.` : "One PDF.";

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Why the files chosen or dropped are not one PDF the API takes; none for no file, which is allowed. */
export function pdfError(files: readonly File[], maxFileBytes?: number | null): string | undefined {
  if (files.length > 1) return "One file is accepted. Choose a single PDF.";
  const [file] = files;
  if (!file) return undefined;
  if (!isPdf(file)) return "The file must be a PDF.";
  if (maxFileBytes && file.size > maxFileBytes) return `The file is larger than ${sizeText(maxFileBytes)}.`;
  return undefined;
}
