import type { RunFrame_Field, Value, Vocabulary } from "@metacensus/library-api";
import type { RunField, RunValue, RunVocabulary } from "@metacensus/library-ui";

// The records a page hands `runTerms` as the contract serves them: the check holds them assignable to library-ui's run input types, so a change to their fields that the translation could not read fails the build here.
export const shapes = [
  {} as Vocabulary satisfies RunVocabulary,
  {} as Value satisfies RunValue,
  {} as RunFrame_Field satisfies RunField,
];
