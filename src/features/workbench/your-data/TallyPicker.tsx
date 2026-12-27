import { useState } from "react";
import { Select } from "@metacensus/library-ui";
import { NONE_TALLY, fieldName, type RunData } from "./model";

/** The number field a selection totals, chosen by the member alone: the same fields Counts offers. Unchosen it is the text
 *  button "Total a number", which lists them; chosen it is a picker of them with None at its foot. A frame with no such
 *  field shows nothing. Choosing writes at once. */
export const TallyPicker = ({ data, tally, onChange }: { data: RunData; tally: string; onChange: (tally: string) => void }) => {
  const [open, setOpen] = useState(false);
  if (data.countFields.length === 0) return null;
  if (tally === "")
    return (
      <div className="flex flex-col items-start gap-1">
        <button type="button" className="text-sm underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          Total a number
        </button>
        {open && (
          <ul aria-label="Number fields" className="flex flex-col gap-0.5">
            {data.countFields.map((field) => (
              <li key={field}>
                <button type="button" className="text-sm underline" onClick={() => onChange(field)}>
                  {field}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  return (
    <Select aria-label="Total of" value={tally} onChange={(event) => onChange(event.target.value)}>
      {!data.countFields.includes(tally) && <option value={tally}>{fieldName(data, tally)}</option>}
      {data.countFields.map((field) => (
        <option key={field} value={field}>
          {field}
        </option>
      ))}
      <option value={NONE_TALLY}>None</option>
    </Select>
  );
};
