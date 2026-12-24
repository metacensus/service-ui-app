import type { Names, Quote } from "./seam";

/** The element an Explain this sends, and its quote. */
export type Asked = { element: Element; quote: Quote };

const words = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/** What `?` on the focused `target` asks about: an element of the canvas
 *  that names its own quote in `data-wb-element` and `data-wb-text`, and what names it in the analysis in `data-wb-about`, else the
 *  focused element as it reads, named by its section's heading. None outside
 *  the canvas, in a field the member types in, or for an element with no words. */
export function askedOf(target: Element): Asked | undefined {
  if (!target.closest("[data-wb-canvas]") || target.closest("input, textarea, select") || (target as HTMLElement).isContentEditable) return undefined;
  const marked = target.closest("[data-wb-element]");
  if (marked) {
    const names = marked.getAttribute("data-wb-about");
    return {
      element: marked,
      quote: {
        element: marked.getAttribute("data-wb-element") ?? "",
        text: marked.getAttribute("data-wb-text") ?? words(marked.textContent),
        ...(names && { names: JSON.parse(names) as Names }),
      },
    };
  }
  const text = words(target.getAttribute("aria-label") ?? target.textContent);
  if (!text) return undefined;
  const heading = target.closest("section[aria-labelledby]")?.getAttribute("aria-labelledby");
  return { element: target, quote: { element: words(heading && target.ownerDocument.getElementById(heading)?.textContent) || "Canvas", text } };
}

/** Pulses `element` once, as it is sent to be explained (pulse.css). */
export function pulse(element: Element) {
  element.removeAttribute("data-wb-pulse");
  // A reflow between them restarts a pulse still running.
  void element.getBoundingClientRect();
  element.setAttribute("data-wb-pulse", "");
  element.addEventListener("animationend", () => element.removeAttribute("data-wb-pulse"), { once: true });
}
