import type { UserRecord } from "@metacensus/library-api";
import { taggedName } from "@/lib/accountTag";

/** A member by tag and name, and by the raw name a table sorts and searches on; the id for a user the read lacks. */
export const memberLabel = (users: readonly UserRecord[] | undefined, id: string) => {
  const user = users?.find((u) => u.id === id);
  return { label: user ? taggedName(user.name, id) : id, name: user?.name || id };
};
