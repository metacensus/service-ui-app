import type { CSSProperties } from "react";

// stand-in, for the confirmed state and code: https://github.com/metacensus/library-ui/issues/608
/** The Workbench's colour roles, each light and dark, set on its root and read
 *  as `var(--wb-…)`: the agent's mark, which is library-ui's `--mc-agent`, the member's confirmed state, and code. */
export const ROLES = {
  "--wb-agent": "var(--mc-agent)",
  "--wb-confirmed": "light-dark(var(--mc-blue-bold), var(--mc-blue-mid))",
  "--wb-code": "light-dark(var(--mc-grey-tint), color-mix(in srgb, var(--mc-grey-bold) 45%, var(--mc-ground)))",
} as CSSProperties;
