"use client";

import { useQuery } from "@tanstack/react-query";
import { filesQuery, isStanding } from "@/features/paper";
import { apiClient } from "@/lib/apiClient";
import type { PaperMeta } from "../types";

/**
 * The URL of the paper's PDF: the file its run read, or else the file its
 * publication holds, the first not removed, listed only once the paper's
 * evidence is open. The first file is the fallback until runs carry
 * `publicationFileId` for every paper. `undefined` while the paper or the
 * list is pending, and "" where there is none.
 */
export function usePaperPdf(
  paper: Pick<PaperMeta, "pdf" | "publication_id"> | undefined
): string | undefined {
  const publicationId = paper && !paper.pdf ? paper.publication_id : undefined;
  const files = useQuery({
    ...filesQuery(publicationId ?? ""),
    enabled: !!publicationId,
    staleTime: Infinity,
  });
  if (!paper) return undefined;
  if (!publicationId) return paper.pdf;
  if (files.isPending) return undefined;
  const file = files.data?.find(isStanding);
  return file ? apiClient.getPublicationFile({ publicationId, publicationFileId: file.id }) : "";
}
