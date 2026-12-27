import { Info } from "lucide-react";
import { Tooltip } from "@metacensus/library-ui";

/** An info button after a group's name: its `text` opens on hover and on focus, and is the button's name. */
export const InfoTip = ({ text }: { text: string }) => (
  <Tooltip label={text}>
    <button type="button" className="inline-flex size-5 items-center justify-center rounded-full align-middle">
      <Info aria-hidden className="size-4" />
    </button>
  </Tooltip>
);
