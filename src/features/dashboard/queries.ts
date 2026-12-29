import { queryOptions } from "@tanstack/react-query";
import { get } from "@/lib/indexdb";

export const recentQuery = queryOptions({
  queryKey: ["recently-viewed-topics"],
  queryFn: async () => (await get<string[]>("recentlyViewedTopics")) ?? [],
});
