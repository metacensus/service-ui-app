import { expect } from "./app";
import type { Locator } from "@playwright/test";

/** Waits out the paper's scroll to a passage: the target's bounding box holds still across two frames. */
export const settledBox = (target: Locator) =>
  expect
    .poll(() =>
      target.evaluate(
        (el) =>
          new Promise<boolean>((done) => {
            const box = () => JSON.stringify(el.getBoundingClientRect());
            const before = box();
            requestAnimationFrame(() => requestAnimationFrame(() => done(box() === before)));
          }),
      ),
    )
    .toBe(true);

/** Asserts the target is in view once the paper's scroll has ended. */
export const shown = async (target: Locator) => {
  await settledBox(target);
  await expect(target).toBeInViewport({ ratio: 0.99 });
};

/** A one-page PDF that says `text`, its xref offsets counted. */
export function pdfSaying(text: string): Buffer {
  const stream = `BT /F1 18 Tf 20 100 Td (${text}) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}
