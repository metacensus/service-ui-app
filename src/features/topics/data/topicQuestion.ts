import { Prop_Type, type PropSigned } from "@metacensus/library-api";
import type { Prop } from "../../../../types/Prop";

/** A topic's question: its newest `TopicQuestion` prop. */
export function topicQuestion(props: readonly PropSigned[]): Prop | undefined {
  return props
    .filter((prop): prop is Prop => prop.content?.type === Prop_Type.TopicQuestion)
    .reduce<Prop | undefined>(
      (newest, prop) => (!newest || (prop.recorded ?? "") > (newest.recorded ?? "") ? prop : newest),
      undefined
    );
}
