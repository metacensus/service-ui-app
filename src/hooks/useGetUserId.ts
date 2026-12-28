import { selfQuery } from "./queries";
import { useQuery } from "@tanstack/react-query";

export const useSelf = () => useQuery(selfQuery);

export const useGetUserId = () => ({ userId: useSelf().data?.id });
