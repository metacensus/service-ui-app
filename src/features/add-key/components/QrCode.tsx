import { encode } from "uqr";

/** Modules of white around the code, which scanners need. */
const QUIET = 4;

/** A QR code of `value`, drawn as one path that fills its parent; black on white in both themes, since scanners read dark on light. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const modules = encode(value, { ecc: "M", border: 0 }).data;
  const size = modules.length + QUIET * 2;
  const path = modules
    .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : [])))
    .join("");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="size-full">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
