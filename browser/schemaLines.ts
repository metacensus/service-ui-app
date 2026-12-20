import type { Page } from "@playwright/test";
import { expect } from "./app";

type Box = { left: number; top: number; right: number; bottom: number };
type Sample = { ends: [number, number][]; points: [number, number][] };

/** Each line's sampled points and its two ends, and the boxes of every button, heading and detail in the diagram, in page coordinates. */
export const readDiagram = (page: Page) =>
  page.getByTestId("schema-diagram-grid").evaluate((grid) => {
    const box = (el: Element) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return { left, top, right, bottom };
    };
    const origin = grid.getBoundingClientRect();
    const lines = [...grid.querySelectorAll<SVGPathElement>('[data-testid="normalization-links"] path')].map((path) => {
      const length = path.getTotalLength();
      const at = (distance: number): [number, number] => {
        const point = path.getPointAtLength(distance);
        return [point.x + origin.left, point.y + origin.top];
      };
      return {
        ends: [at(0), at(length)],
        points: Array.from({ length: 81 }, (_, step) => at((length * step) / 80)),
      };
    });
    return {
      lines,
      boxes: [...grid.querySelectorAll("button, h2, h3, [data-detail], [data-obstacle]")].map(box),
      nodes: [...grid.querySelectorAll("button[data-label], button[data-field]")].map(box),
      group: box(grid.querySelector("button[data-group]")!),
    };
  });

const inside = ([x, y]: [number, number], box: Box) =>
  x > box.left + 1 && x < box.right - 1 && y > box.top + 1 && y < box.bottom - 1;
export const touches = ([x, y]: [number, number], box: Box) =>
  x >= box.left - 1.5 && x <= box.right + 1.5 && y >= box.top - 1.5 && y <= box.bottom + 1.5;

export const expectClearLines = (lines: Sample[], boxes: Box[]) => {
  for (const { ends, points } of lines) {
    const own = boxes.filter((box) => ends.some((end) => touches(end, box)));
    for (const point of points) {
      const crossed = boxes.find((box) => !own.includes(box) && inside(point, box));
      expect(crossed, `point ${point} crosses ${JSON.stringify(crossed)}`).toBeUndefined();
    }
  }
};
