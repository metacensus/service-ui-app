import { encode } from "uqr";

/** Modules of white around the code, which scanners need. */
const QUIET = 4;

/** A camera resolves a module of 3 CSS pixels on a 1× display. */
const MODULE_PX = 3;

/** A QR code of `value`, black on white in both themes, since scanners read dark on light. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const modules = encode(value, { ecc: "M", border: 0 }).data;
  const size = modules.length + QUIET * 2;
  const path = modules
    .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : [])))
    .join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="h-auto max-w-full" style={{ width: `${size * MODULE_PX}px` }}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
