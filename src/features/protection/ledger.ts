import queryClient from "@/lib/queryClient";
import { routes, type Route } from "@metacensus/library-api";
import type { ContentType } from "./verify";
import { ledgerQuery } from "./queries";

export const keepsLedger = async (): Promise<boolean> => (await queryClient.fetchQuery(ledgerQuery)) === true;

/** A content type's record is served by the signed routes answering `<Name>Signed`; it is anchored where every one's `form` is `Anchored`. */
export function isAnchored(contentType: ContentType, manifest: readonly Pick<Route, "signed" | "response" | "form">[] = routes): boolean {
  const served = manifest.filter((route) => route.signed && route.response === `${contentType.split(".").pop()}Signed`);
  return served.length > 0 && served.every((route) => route.form === "Anchored");
}
