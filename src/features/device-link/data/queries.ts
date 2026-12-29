import { DeviceLink_State } from "@metacensus/library-api";
import { queryOptions } from "@tanstack/react-query";

import { apiClient } from "@/lib/apiClient";
import { isGone } from "../model/step";

/** How often both devices read a link's state. */
const POLL_MS = 1000;

/** The link, read again every `POLL_MS` until it is Approved or gone. A failed read is tried again: a 404 ends the polling, and the page decides what an absent link means. */
export const deviceLinkQuery = (id: string) =>
  queryOptions({
    queryKey: ["device-link", id],
    queryFn: () => apiClient.unsigned.getDeviceLink({ deviceLinkId: id }),
    retry: false,
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.state === DeviceLink_State.Approved || isGone(state.error)
        ? false
        : POLL_MS,
  });

/** A link read by its code, for the approver to check; the one the caller claimed also answers. */
export const lookupQuery = (code: string) =>
  queryOptions({
    queryKey: ["device-link", "lookup", code],
    queryFn: () => apiClient.unsigned.lookupDeviceLink({ code }),
    retry: false,
    staleTime: 0,
    // A miss counts against the account's lookups, so only a press asks again.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
