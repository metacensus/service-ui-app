import { propsQuery, topicVotesKey } from "@/hooks/useProps";
import { taggedName } from "@/lib/accountTag";
import { apiClient } from "@/lib/apiClient";
import { Prop_Type, Vote_Position, type Member, type PropSigned, type PropTarget } from "@metacensus/library-api";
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

/** The line a person's ask to join carries when they give no note. */
export const selfAskLine = (self: { id: string; name: string }) => `${taggedName(self.name, self.id)} asks to join this topic.`;

/** A caller's own ask to join, which names them; their `note`, when given, is its description. */
export const selfAdmission = (self: { id: string; name: string }, note = ""): NewAdmission => ({
  userId: self.id,
  description: note.trim() || selfAskLine(self),
});

/**
 * What a person wrote with their own ask to join: the description unless it is the line the ask carries without a note.
 * `name` is the candidate's name; an admission another member proposed has no note of the candidate's.
 */
export const noteOf = (admission: Admission, name: string): string | undefined => {
  const { userId } = admission.content.target;
  if (admission.authorId !== userId) return undefined;
  const description = admission.content.description;
  return description === selfAskLine({ id: userId, name }) ? undefined : description;
};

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

/**
 * Proposes admitting `userId` and then votes For it, each signed. A proposal already made (`proposedId`) is not made again,
 * so a vote that failed after it is retried alone; `onProposed` hands the new proposal's id back as soon as it exists.
 */
export const proposeAndVoteMutation = (queryClient: QueryClient, topicId: string, self: string) =>
  mutationOptions({
    mutationFn: async ({
      admission,
      proposedId,
      onProposed,
    }: {
      admission: NewAdmission;
      proposedId?: string;
      onProposed: (id: string) => void;
    }) => {
      let propId = proposedId;
      if (!propId) {
        const prop = await apiClient.createProp({
          topicId,
          content: { topicId, type: Prop_Type.UserAdmit, description: admission.description, target: { userId: admission.userId } },
        });
        propId = prop.id;
        onProposed(propId);
        await queryClient.invalidateQueries({ queryKey: propsQuery(topicId).queryKey });
      }
      await apiClient.setVote({
        topicId,
        propId,
        content: { topicId, propId, userId: self, position: Vote_Position.For, explanation: "", citations: [] },
      });
      await queryClient.invalidateQueries({ queryKey: topicVotesKey(topicId) });
    },
  });
