import {
  Button,
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  Field,
  IconButton,
  Input,
  Label,
  PlusIcon,
} from "@metacensus/library-ui";

import {
  addElement,
  addSection,
  moveElement,
  moveSection,
  removeElement,
  removeSection,
  retitleSection,
  TYPE_LABELS,
  updateElement,
  type Protocol,
} from "../model/protocol";
import { ElementEditor } from "./ElementEditor";

/** Move up and down, as the library's chevrons turned a quarter. */
function MoveButtons({
  what,
  index,
  count,
  onMove,
}: {
  what: string;
  index: number;
  count: number;
  onMove: (by: number) => void;
}) {
  return (
    <>
      <IconButton
        type="button"
        variant="text"
        icon={<ChevronLeftIcon className="rotate-90" />}
        label={`Move ${what} up`}
        disabled={index === 0}
        onClick={() => onMove(-1)}
      />
      <IconButton
        type="button"
        variant="text"
        icon={<ChevronRightIcon className="rotate-90" />}
        label={`Move ${what} down`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      />
    </>
  );
}

/** Adds, titles, reorders and removes sections, and the elements in each. */
export function ProtocolBuilder({
  protocol,
  onChange,
}: {
  protocol: Protocol;
  onChange: (protocol: Protocol) => void;
}) {
  const { sections } = protocol;
  return (
    <div className="flex flex-col gap-6">
      {sections.map((section, s) => (
        <Card
          key={section.sectionId}
          as="section"
          level={3}
          title={`Section ${s + 1} · ${section.title.trim() || "Untitled"}`}
          action={
            <>
              <MoveButtons
                what="section"
                index={s}
                count={sections.length}
                onMove={(by) => onChange(moveSection(protocol, section.sectionId, by))}
              />
              <Button
                type="button"
                variant="text"
                onClick={() => onChange(removeSection(protocol, section.sectionId))}
              >
                Remove section
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <Field>
              <Label>Section title</Label>
              <Input
                autoComplete="off"
                value={section.title}
                onChange={(event) =>
                  onChange(retitleSection(protocol, section.sectionId, event.target.value))
                }
              />
            </Field>
            {section.elements.map((element, e) => (
              <Card
                key={element.elementId}
                level={4}
                title={`Element ${e + 1} · ${element.label.trim() || "Untitled"}`}
                meta={TYPE_LABELS[element.type]}
                action={
                  <>
                    <MoveButtons
                      what="element"
                      index={e}
                      count={section.elements.length}
                      onMove={(by) =>
                        onChange(
                          moveElement(protocol, section.sectionId, element.elementId, by)
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="text"
                      onClick={() =>
                        onChange(
                          removeElement(protocol, section.sectionId, element.elementId)
                        )
                      }
                    >
                      Remove element
                    </Button>
                  </>
                }
              >
                <ElementEditor
                  element={element}
                  onChange={(next) =>
                    onChange(
                      updateElement(protocol, section.sectionId, element.elementId, () => next)
                    )
                  }
                />
              </Card>
            ))}
            <div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => onChange(addElement(protocol, section.sectionId))}
              >
                <PlusIcon /> Add element
              </Button>
            </div>
          </div>
        </Card>
      ))}
      <div>
        <Button type="button" variant="secondary" onClick={() => onChange(addSection(protocol))}>
          <PlusIcon /> Add section
        </Button>
      </div>
    </div>
  );
}
