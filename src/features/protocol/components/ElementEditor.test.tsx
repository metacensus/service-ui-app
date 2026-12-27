import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ElementEditor } from "./ElementEditor";

describe("ElementEditor", () => {
  it("gives the Name field, with its help text, the full row", () => {
    const markup = renderToStaticMarkup(
      <ElementEditor
        element={{ type: 1, label: "Age", name: "age", required: false, placeholder: "" } as never}
        onChange={() => {}}
      />,
    );
    const field = markup.slice(0, markup.indexOf("What this answer is called"));
    expect(field.slice(field.lastIndexOf('<div class="mc-field '))).toContain("sm:col-span-2");
  });
});
