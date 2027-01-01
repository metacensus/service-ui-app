import { encode } from "uqr";

/** Modules of white around the code, which scanners need. */
const QUIET = 4;

/** A camera resolves a module of 3 CSS pixels on a 1× display. */
const MODULE_PX = 3;

/** The modules of a QR code of `value`, or undefined when it is over the capacity of the largest code. */
export function qrModules(value: string): boolean[][] | undefined {
  try {
    return encode(value, { ecc: "M", border: 0 }).data;
  } catch {
    return undefined;
  }
}

/** The CSS pixels a code of `modules` takes across at the smallest module a camera resolves, its quiet zone included. */
export const qrMinWidth = (modules: boolean[][]) => (modules.length + QUIET * 2) * MODULE_PX;

/** A QR code of `modules`, black on white in both themes, since scanners read dark on light. */
export function QrCode({ modules, label }: { modules: boolean[][]; label: string }) {
  const size = modules.length + QUIET * 2;
  const path = modules
    .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : [])))
    .join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="h-auto max-w-full" style={{ width: `${qrMinWidth(modules)}px` }}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
