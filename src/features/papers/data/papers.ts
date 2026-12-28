import { apiClient } from "@/lib/apiClient";
import type { PublicationCreateRequest } from "@metacensus/library-api";

/** The publication an identifier resolves to, stored on first lookup. */
export const lookUpPublication = (request: PublicationCreateRequest) =>
  apiClient.unsigned.createPublication(request);

export const addPaper = (topicId: string, publicationId: string) =>
  apiClient.unsigned.createPaper({ topicId, publicationId });
