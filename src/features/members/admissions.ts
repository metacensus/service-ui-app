import { propsQuery } from "@/hooks/useProps";
import { taggedName } from "@/lib/accountTag";
import { apiClient } from "@/lib/apiClient";
import { Prop_Type, type Member, type PropSigned, type PropTarget } from "@metacensus/library-api";
import type { Prop } from "../../../types/Prop";
import { mutationOptions, type QueryClient } from "@tanstack/react-query";

/** A `UserAdmit` prop, which the store refuses without its user. */
export type Admission = Prop & { content: { target: PropTarget } };

/**
 * A topic's pending admissions: its `UserAdmit` props whose user is not yet a
 * member. A passed prop admits its user, so membership is what closes one.
 */
export const pendingAdmissions = (
  props: readonly PropSigned[],
  members: readonly Member[]
): Admission[] => {
  const memberIds = new Set(members.map((member) => member.id));
  return props.filter(
    (prop): prop is Admission =>
      prop.content?.type === Prop_Type.UserAdmit && !memberIds.has(prop.content.target!.userId)
  );
};

/** The users a member may propose: neither members nor already proposed. */
export const admissionCandidates = <U extends { id: string }>(
  users: readonly U[],
  members: readonly Member[],
  pending: readonly Admission[]
): U[] => {
  const excluded = new Set([
    ...members.map((member) => member.id),
    ...pending.map((admission) => admission.content.target.userId),
  ]);
  return users.filter((user) => !excluded.has(user.id));
};

export type NewAdmission = { userId: string; description: string };

/** A caller's own ask to join, which names them. */
export const selfAdmission = (self: { id: string; name: string }): NewAdmission => ({
  userId: self.id,
  description: `${taggedName(self.name, self.id)} asks to join this topic.`,
});

/** Proposes admitting `userId`, signed by the caller; the server records the caller as its author. */
export const proposeAdmissionMutation = (queryClient: QueryClient, topicId: string) =>
  mutationOptions({
    mutationFn: ({ userId, description }: NewAdmission) =>
      apiClient.createProp({
        topicId,
        content: { topicId, type: Prop_Type.UserAdmit, description, target: { userId } },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: propsQuery(topicId).queryKey }),
  });
