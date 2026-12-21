"use client";

import { useQuery } from "@tanstack/react-query";
import { filesQuery } from "@/features/paper";
import { apiClient } from "@/lib/apiClient";
import type { PaperMeta } from "../types";
import type { PaperPdf } from "./usePdfFile";

/**
 * The paper's PDF: the file its run read, or else the file its publication
 * holds, the first, listed only once the paper's evidence is
 * open. The first file is the fallback until runs carry `publicationFileId`
 * for every paper; it is returned with `fromPublication`, so a view can say
 * it is not the file the run read.
 */
export function usePaperPdf(paper: Pick<PaperMeta, "pdf" | "publication_id"> | undefined): PaperPdf {
  const publicationId = paper && !paper.pdf ? paper.publication_id : undefined;
  const files = useQuery({
    ...filesQuery(publicationId ?? ""),
    enabled: !!publicationId,
    staleTime: Infinity,
  });
  if (!paper) return "loading";
  if (!publicationId) return paper.pdf ? { url: paper.pdf } : "missing";
  if (files.isPending) return "loading";
  if (files.isError && !files.data) return "failed";
  const file = files.data?.[0];
  return file
    ? { url: apiClient.getPublicationFile({ publicationId, publicationFileId: file.id }), fromPublication: true }
    : "missing";
}
