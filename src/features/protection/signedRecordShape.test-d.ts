import type { PropSigned, PublicationFile, TopicSigned, VoteSigned } from "@metacensus/library-api";
import type { SignedRecordShape } from "@metacensus/library-ui";

// The records a page hands `SignedRecordMark` as the contract serves them: a change to their signature fields that the mark could not read fails the build here.
export const shapes = [
  {} as PropSigned satisfies SignedRecordShape,
  {} as TopicSigned satisfies SignedRecordShape,
  {} as VoteSigned satisfies SignedRecordShape,
  {} as PublicationFile satisfies SignedRecordShape,
];
