import type { UserRecord } from "@metacensus/library-api";
import { memberName } from "@/features/members";

/** A member by tag and name, and by the raw name a table sorts and searches on; "Loading…" while the users load, and the id for a user the loaded read lacks. */
export const memberLabel = (users: { data?: readonly UserRecord[]; isPending?: boolean }, id: string) => {
  const user = users.data?.find((u) => u.id === id);
  if (!user && !users.isPending) return { label: id, name: id };
  const label = memberName({ id, user, userPending: users.isPending });
  return { label, name: user?.name || (user ? id : label) };
};
