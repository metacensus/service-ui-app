import { apiClient, is4xx, isUnserved, sessionHeaders } from "@/lib/apiClient";
import {
  ApiError,
  PublicationVersion_Stage as Stage,
  type PublicationFile,
  type PublicationFileSigned,
  type PublicationVersion,
} from "@metacensus/library-api";
import type { PdfSource } from "@metacensus/library-ui/pdf";
import { queryOptions } from "@tanstack/react-query";

export const versionsQuery = (publicationId: string) =>
  queryOptions({
    queryKey: ["publication-versions", publicationId],
    queryFn: () => apiClient.unsigned.listPublicationVersions({ publicationId }),
  });

export const filesQuery = (publicationId: string) =>
  queryOptions({
    queryKey: ["publication-files", publicationId],
    queryFn: () => apiClient.listPublicationFilesSigned({ publicationId }),
    // As the app's default, and an unavailable route is not retried either.
    retry: (count, error) => !is4xx(error) && !isUnserved(error) && count < 2,
  });

/** A file as the signed read serves it, standing, so its content is present: a removed file has none. */
export type StandingFile = PublicationFileSigned & { content: PublicationFile };

export const isStanding = (file: PublicationFileSigned): file is StandingFile => !file.removal && !!file.content;

/** Each stage as NISO's Journal Article Versions names it. */
export const stageLabels: Record<Exclude<Stage, Stage.Unspecified>, string> = {
  [Stage.AuthorsOriginal]: "Author's original",
  [Stage.SubmittedManuscriptUnderReview]: "Submitted manuscript under review",
  [Stage.AcceptedManuscript]: "Accepted manuscript",
  [Stage.Proof]: "Proof",
  [Stage.VersionOfRecord]: "Version of record",
  [Stage.CorrectedVersionOfRecord]: "Corrected version of record",
  [Stage.EnhancedVersionOfRecord]: "Enhanced version of record",
};

export const stageLabel = (stage: Stage): string =>
  stage === Stage.Unspecified ? "Unknown stage" : stageLabels[stage];

/** A version as one line: its stage, then its date when it has one. */
export const versionLabel = ({ stage, published }: PublicationVersion): string =>
  [stageLabel(stage), published].filter(Boolean).join(" · ");

export const fileSource = (publicationId: string, publicationFileId: string, sha256: string) =>
  ({
    url: apiClient.getPublicationFile({ publicationId, publicationFileId }),
    sha256,
    headers: sessionHeaders,
  }) satisfies PdfSource;

/** The contract's cap on a file's bytes. */
export const maxBytes = 32 * 1024 * 1024;

const hex = (digest: ArrayBuffer) =>
  Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

export const sha256Hex = async (bytes: Uint8Array<ArrayBuffer>) =>
  hex(await crypto.subtle.digest("SHA-256", bytes));

/** Either a version the publication holds, or one to find or create by stage and date. */
export type VersionChoice = { id: string } | { stage: Stage; published: string };

/** Names the version, then signs and posts the file as a copy of it. */
export async function uploadFile(publicationId: string, version: VersionChoice, file: File) {
  const publicationVersionId =
    "id" in version
      ? version.id
      : (
          await apiClient.unsigned.createPublicationVersion({
            publicationId,
            identifiers: [],
            ...version,
          })
        ).id;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sha256 = await sha256Hex(bytes);
  return apiClient.createPublicationFile({
    publicationVersionId,
    content: { publicationVersionId, sha256, name: file.name },
    bytes,
  });
}

/** What a refused upload says of itself, or nothing when the refusal has no words of its own. */
export function uploadReason(error: unknown): string | undefined {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return "The file was refused: it is not a PDF, or its bytes changed on the way.";
      case 404:
        // Naming a new version posts to the publication; the file posts to the version.
        return error.url.endsWith("/version")
          ? "This publication is no longer there."
          : "That version is no longer there. Pick another.";
      case 413:
        return "The file is larger than 32 MiB.";
    }
    if (isUnserved(error)) return "Uploading files is not available yet.";
  }
  return undefined;
}

