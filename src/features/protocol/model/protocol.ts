import {
  ProtocolElement_Type,
  type Protocol,
  type ProtocolElement,
  type ProtocolOption,
  type ProtocolSection,
} from "@metacensus/library-api";

import { draftKey, isDraft } from "./ids";

export {
  ProtocolElement_Type,
  type Protocol,
  type ProtocolElement,
  type ProtocolOption,
  type ProtocolSection,
};

/** The types a builder offers, in the order it offers them. */
export const ELEMENT_TYPES = [
  ProtocolElement_Type.Text,
  ProtocolElement_Type.Textarea,
  ProtocolElement_Type.Number,
  ProtocolElement_Type.Date,
  ProtocolElement_Type.Radio,
  ProtocolElement_Type.Checkbox,
] as const;

export const TYPE_LABELS: Record<ProtocolElement_Type, string> = {
  Unspecified: "Unspecified",
  Text: "Short text",
  Textarea: "Long text",
  Number: "Number",
  Date: "Date",
  Radio: "One choice",
  Checkbox: "Several choices",
};

/** Radio and Checkbox choose among options; no other type has any. */
export const hasOptions = (type: ProtocolElement_Type) =>
  type === ProtocolElement_Type.Radio || type === ProtocolElement_Type.Checkbox;

/** Text, Textarea and Number show a placeholder; no other type does. */
export const hasPlaceholder = (type: ProtocolElement_Type) =>
  type === ProtocolElement_Type.Text ||
  type === ProtocolElement_Type.Textarea ||
  type === ProtocolElement_Type.Number;

/** The key a label suggests: lower case, words joined by `_`. */
const keyOf = (label: string) =>
  label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** A key follows its label until someone types a key of their own. */
const follow = (key: string, label: string, next: string) =>
  key === "" || key === keyOf(label) ? keyOf(next) : key;

/** `list` with the item at `from` moved by `by` places; unchanged past either end. */
export function move<T>(list: readonly T[], from: number, by: number): T[] {
  const to = from + by;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length)
    return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

const blankOption = (): ProtocolOption => ({ value: "", label: "" });

const newSection = (): ProtocolSection => ({
  sectionId: draftKey(),
  title: "",
  elements: [],
});

const newElement = (
  type: ProtocolElement_Type = ProtocolElement_Type.Text
): ProtocolElement => ({
  elementId: draftKey(),
  type,
  name: "",
  label: "",
  placeholder: "",
  required: false,
  options: hasOptions(type) ? [blankOption()] : [],
});

/** A new protocol for `topicId`, opening on one empty section. */
export const newProtocol = (topicId: string): Protocol => ({
  id: "",
  topicId,
  sections: [newSection()],
});

/** `source`'s sections and elements for `topicId`, each a draft. */
export const copyProtocol = (source: Protocol, topicId: string): Protocol => ({
  id: "",
  topicId,
  sections: source.sections.map((section) => ({
    ...section,
    sectionId: draftKey(),
    elements: section.elements.map((element) => ({
      ...element,
      elementId: draftKey(),
      options: element.options.map((option) => ({ ...option })),
    })),
  })),
});

/** `draft`'s sections as a save posts them. */
export const toSections = (draft: Protocol): ProtocolSection[] =>
  draft.sections.map((section) => ({
    ...section,
    sectionId: isDraft(section.sectionId) ? "" : section.sectionId,
    elements: section.elements.map((element) => ({
      ...element,
      elementId: isDraft(element.elementId) ? "" : element.elementId,
    })),
  }));

const indexOf = (protocol: Protocol, sectionId: string) =>
  protocol.sections.findIndex((s) => s.sectionId === sectionId);

const withSections = (
  protocol: Protocol,
  sections: ProtocolSection[]
): Protocol => ({ ...protocol, sections });

const withSection = (
  protocol: Protocol,
  sectionId: string,
  edit: (section: ProtocolSection) => ProtocolSection
): Protocol =>
  withSections(
    protocol,
    protocol.sections.map((s) => (s.sectionId === sectionId ? edit(s) : s))
  );

export const addSection = (protocol: Protocol): Protocol =>
  withSections(protocol, [...protocol.sections, newSection()]);

export const removeSection = (protocol: Protocol, sectionId: string) =>
  withSections(
    protocol,
    protocol.sections.filter((s) => s.sectionId !== sectionId)
  );

export const moveSection = (protocol: Protocol, sectionId: string, by: number) =>
  withSections(protocol, move(protocol.sections, indexOf(protocol, sectionId), by));

export const retitleSection = (
  protocol: Protocol,
  sectionId: string,
  title: string
) => withSection(protocol, sectionId, (s) => ({ ...s, title }));

export const addElement = (
  protocol: Protocol,
  sectionId: string,
  type?: ProtocolElement_Type
) =>
  withSection(protocol, sectionId, (s) => ({
    ...s,
    elements: [...s.elements, newElement(type)],
  }));

export const removeElement = (
  protocol: Protocol,
  sectionId: string,
  elementId: string
) =>
  withSection(protocol, sectionId, (s) => ({
    ...s,
    elements: s.elements.filter((e) => e.elementId !== elementId),
  }));

export const moveElement = (
  protocol: Protocol,
  sectionId: string,
  elementId: string,
  by: number
) =>
  withSection(protocol, sectionId, (s) => ({
    ...s,
    elements: move(
      s.elements,
      s.elements.findIndex((e) => e.elementId === elementId),
      by
    ),
  }));

export const updateElement = (
  protocol: Protocol,
  sectionId: string,
  elementId: string,
  edit: (element: ProtocolElement) => ProtocolElement
) =>
  withSection(protocol, sectionId, (s) => ({
    ...s,
    elements: s.elements.map((e) => (e.elementId === elementId ? edit(e) : e)),
  }));

// Edits of one element, for `updateElement`.

export const relabel = (
  element: ProtocolElement,
  label: string
): ProtocolElement => ({
  ...element,
  label,
  name: follow(element.name, element.label, label),
});

/** Options are kept only for Radio and Checkbox, a placeholder only where one shows. */
export const retype = (
  element: ProtocolElement,
  type: ProtocolElement_Type
): ProtocolElement => ({
  ...element,
  type,
  placeholder: hasPlaceholder(type) ? element.placeholder : "",
  options: !hasOptions(type)
    ? []
    : element.options.length > 0
      ? element.options
      : [blankOption()],
});

export const addOption = (element: ProtocolElement): ProtocolElement => ({
  ...element,
  options: [...element.options, blankOption()],
});

export const removeOption = (
  element: ProtocolElement,
  index: number
): ProtocolElement => ({
  ...element,
  options: element.options.filter((_, i) => i !== index),
});

export const relabelOption = (
  element: ProtocolElement,
  index: number,
  label: string
): ProtocolElement => ({
  ...element,
  options: element.options.map((o, i) =>
    i === index ? { label, value: follow(o.value, o.label, label) } : o
  ),
});

export const revalueOption = (
  element: ProtocolElement,
  index: number,
  value: string
): ProtocolElement => ({
  ...element,
  options: element.options.map((o, i) => (i === index ? { ...o, value } : o)),
});

/** What stops `protocol` being saved, in words, in the order it reads. */
export function problems(protocol: Protocol): string[] {
  const found: string[] = [];
  if (protocol.sections.length === 0) found.push("Add a section.");
  const names = new Set<string>();
  protocol.sections.forEach((section, s) => {
    const where = `Section ${s + 1}`;
    if (section.title.trim() === "") found.push(`${where} needs a title.`);
    if (section.elements.length === 0)
      found.push(`${where} needs at least one element.`);
    section.elements.forEach((element, e) => {
      const at = `${where}, element ${e + 1}`;
      if (element.label.trim() === "") found.push(`${at} needs a label.`);
      if (element.name.trim() === "") found.push(`${at} needs a name.`);
      else if (names.has(element.name))
        found.push(`${at} repeats the name "${element.name}".`);
      names.add(element.name);
      if (!hasOptions(element.type)) return;
      if (element.options.length === 0) found.push(`${at} needs an option.`);
      const values = new Set<string>();
      element.options.forEach((option, o) => {
        if (option.label.trim() === "" || option.value.trim() === "")
          found.push(`${at}, option ${o + 1} needs a label and a value.`);
        else if (values.has(option.value))
          found.push(`${at} repeats the option value "${option.value}".`);
        values.add(option.value);
      });
    });
  });
  return found;
}
