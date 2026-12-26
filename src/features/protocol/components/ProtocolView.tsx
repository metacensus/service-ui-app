import {
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Label,
  LoadingState,
  RadioGroup,
  Textarea,
} from "@metacensus/library-ui";
import { useId } from "react";

import { isUnserved } from "@/lib/apiClient";
import { useProtocol } from "../data/queries";
import {
  ProtocolElement_Type,
  type Protocol,
  type ProtocolElement,
  type ProtocolSection,
} from "../model/protocol";
import { NotAvailable } from "./NotAvailable";

/** An element as an extractor meets it, its control disabled. */
function ElementPreview({ element }: { element: ProtocolElement }) {
  const label = element.required ? `${element.label} (required)` : element.label;
  const { placeholder } = element;
  switch (element.type) {
    case ProtocolElement_Type.Radio:
      return (
        <RadioGroup
          label={label}
          disabled
          options={element.options}
        />
      );
    case ProtocolElement_Type.Checkbox:
      return (
        <fieldset disabled className="mc-radio-group">
          <legend className="mc-label">{label}</legend>
          {element.options.map((o) => (
            <Checkbox key={o.value} label={o.label} value={o.value} />
          ))}
        </fieldset>
      );
    case ProtocolElement_Type.Textarea:
      return (
        <Field>
          <Label>{label}</Label>
          <Textarea disabled placeholder={placeholder} />
        </Field>
      );
    default:
      return (
        <Field>
          <Label>{label}</Label>
          <Input
            disabled
            placeholder={placeholder}
            type={
              element.type === ProtocolElement_Type.Number
                ? "number"
                : element.type === ProtocolElement_Type.Date
                  ? "date"
                  : "text"
            }
          />
        </Field>
      );
  }
}

function SectionView({ section }: { section: ProtocolSection }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-4">
      <h3 id={heading} className="text-lg font-semibold">
        {section.title}
      </h3>
      {section.elements.map((element) => (
        <ElementPreview key={element.elementId} element={element} />
      ))}
    </section>
  );
}

/** A topic's protocol, read-only, or the empty state when it has none. */
export function ProtocolView({ topicId }: { topicId: string }) {
  const { data: protocol, isPending, isError, error, refetch } = useProtocol(topicId);
  if (isPending) return <LoadingState label="Loading the protocol" />;
  if (isUnserved(error)) return <NotAvailable onRetry={() => void refetch()} />;
  if (isError)
    return (
      <ErrorState onRetry={() => void refetch()}>
        The protocol could not be loaded.
      </ErrorState>
    );
  if (protocol === null)
    return (
      <EmptyState title="No protocol yet">
        This topic has no protocol. Create one to say what is extracted from each paper.
      </EmptyState>
    );
  return <ProtocolSections protocol={protocol} />;
}

/** A protocol's sections as an extractor meets them, each under an h3. */
export const ProtocolSections = ({ protocol }: { protocol: Protocol }) => (
  <div className="flex flex-col gap-8">
    {protocol.sections.map((section) => (
      <SectionView key={section.sectionId} section={section} />
    ))}
  </div>
);
