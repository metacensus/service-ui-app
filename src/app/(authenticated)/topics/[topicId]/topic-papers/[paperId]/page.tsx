"use client";
import { Paper } from "@/features/paper/page";

export default function TopicPaper({ params }: { params: { topicId: string; paperId: string } }) {
  return <Paper topicId={params.topicId} paperId={params.paperId} />;
}
