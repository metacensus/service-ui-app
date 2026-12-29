import { useQuery } from "@tanstack/react-query";
import { selfQuery } from "./queries";

export const useSelf = () => useQuery(selfQuery);

export const useGetUserId = () => ({ userId: useSelf().data?.id });
