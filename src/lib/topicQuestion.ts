import { Prop_Type, type PropSigned } from "@metacensus/library-api";
import type { Prop } from "../../types/Prop";

/** The topic's scientific question: its newest `TopicQuestion` prop. */
export function questionOf(props: readonly PropSigned[]): Prop | null {
  return props
    .filter((prop): prop is Prop => prop.content?.type === Prop_Type.TopicQuestion)
    .reduce<Prop | null>(
      (newest, prop) => (!newest || (prop.recorded ?? "") > (newest.recorded ?? "") ? prop : newest),
      null
    );
}
