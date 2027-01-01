import { useId, type ReactNode } from "react";
import type { AnalysisSpec_Part } from "@metacensus/library-api";
import type { AnalysisSpecChange } from "@metacensus/library-ui";
import type { Quote } from "../chat/seam";
import type { Marks } from "../proposals/model";
import type { SpecView } from "../spec/model";
import type { SpecHandle } from "../spec/useSpec";

/** What a previewed proposal changes: each part added, removed or changed,
 *  keyed as `specChanges` keys it (a filter's field, a step's `step`, a study's
 *  paper), so a section can mark the one row it changes. `Canvas` derives it
 *  from `view.proposed` against `spec.latest` through `specChanges`, and passes
 *  it only while a proposal is previewed. */
export type Proposed = readonly AnalysisSpecChange[];

/** The proposed change to one part, and for a part the spec holds many of, to the one with `key`. */
export const changeOf = (proposed: Proposed | undefined, part: AnalysisSpec_Part, key = "") =>
  proposed?.find((change) => change.part === part && change.key === key);

/** Wraps a sourced value in what opens its source. `reference` names the value,
 *  as `receipt.values[].ref` or a row's cell names it. */
export type SourceSlot = (props: { reference: string; children: ReactNode }) => ReactNode;

/** How a section reaches the chat. */
export type SectionChat = {
  /** Puts text in the composer for the member to edit and send, as the agent's fill does. */
  fill(text: string): void;
  /** Sends the element's quote to the agent as an Explain this; the answer arrives in the thread quoting it. */
  explain(quote: Quote): void;
};

/** Every section's props. A section renders `view`, the spec in view, and
 *  writes only through `spec`. The canvas passes `proposed` while a proposal
 *  is previewed, and `marks` at rest. The source layer passes `source` once sources open; a
 *  section draws its sourced values through it when it is given. */
export type SectionProps = {
  topicId: string;
  view: SpecView;
  spec: SpecHandle;
  chat: SectionChat;
  proposed?: Proposed;
  marks?: Marks;
  source?: SourceSlot;
};

/** A section of the canvas: a titled region drawn as a framed card, with
 *  `actions` at its top right, outside the flow so the title stays the section's first child. A class over the tokens and not library-ui's
 *  `Card`, which draws no region name and puts its actions below its body. */
export const Section = ({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className="relative flex min-w-0 flex-col gap-3 rounded-lg border border-(--mc-hairline) bg-(--mc-ground) p-4">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {actions && <div className="absolute top-3 right-4">{actions}</div>}
      {children}
    </section>
  );
};
