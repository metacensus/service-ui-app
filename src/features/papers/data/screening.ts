import { apiClient } from "@/lib/apiClient";
import { type ScreeningType } from "../model/screening";

/** A member proposes that the paper passes a screening. */
export const proposeScreening = (topicId: string, paperId: string, type: ScreeningType, description: string) =>
  apiClient.createProp({
    topicId,
    content: { topicId, type, description, subject: { paperId } },
  });
