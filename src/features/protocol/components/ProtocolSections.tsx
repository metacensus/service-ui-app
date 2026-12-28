import {
  Field,
  Input,
  Label,
  Choice,
  Textarea,
} from "@metacensus/library-ui";
import { useId } from "react";

import {
  ProtocolElement_Type,
  type Protocol,
  type ProtocolElement,
  type ProtocolSection,
} from "../model/protocol";

/** An element as an extractor meets it, its control disabled. */
function ElementPreview({ element }: { element: ProtocolElement }) {
  const label = element.required ? `${element.label} (required)` : element.label;
  const { placeholder } = element;
  switch (element.type) {
    case ProtocolElement_Type.Radio:
      return (
        <Choice
          label={label}
          disabled
          options={element.options}
          visible={element.options.length}
        />
      );
    case ProtocolElement_Type.Checkbox:
      return (
        <Choice multiple label={label} disabled options={element.options} visible={element.options.length} />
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

/** A protocol's sections as an extractor meets them, each under an h3. */
export const ProtocolSections = ({ protocol }: { protocol: Protocol }) => (
  <div className="flex flex-col gap-8">
    {protocol.sections.map((section) => (
      <SectionView key={section.sectionId} section={section} />
    ))}
  </div>
);
