import { queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { apiClient } from "@/lib/apiClient";
import queryClient from "@/lib/queryClient";
import { RETURN_PARAM } from "@/lib/returnPath";
import { routes } from "@/lib/routes";

/**
 * The keys the account holds besides the one it signed up with, which `ListKeys`
 * does not list: an empty list is an account with one key.
 */
export const keysQuery = queryOptions({
  queryKey: ["keys"],
  queryFn: () => apiClient.listKeys({}),
});

/** The redirect to the account page's Keys section, carrying `href`, which the page returns to once a key joins. */
const toKeys = (href: string) => redirect({ to: routes.app.account, hash: "keys", search: { [RETURN_PARAM]: href } });

/**
 * The authenticated layout's gate: an account with no listed key reaches only
 * the account page, where adding one is the Keys section. The list is read once
 * and cached, and read again after enrolment. A read that fails sends the account
 * to the page too, which shows the error with a retry.
 */
export async function gateKeys(pathname: string, href: string = pathname): Promise<void> {
  const onAccount = pathname === routes.app.account;
  let holdsSecond: boolean;
  try {
    holdsSecond = (await queryClient.ensureQueryData(keysQuery)).length > 0;
  } catch {
    if (onAccount) return;
    throw toKeys(href);
  }
  if (!holdsSecond && !onAccount) throw toKeys(href);
}
