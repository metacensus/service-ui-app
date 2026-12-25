import type { CSSProperties } from "react";

// stand-in: https://github.com/metacensus/library-ui/issues/608
/** The Workbench's colour roles, each light and dark, set on its root and read
 *  as `var(--wb-…)`: the chat's surface, the agent's mark, the member's
 *  confirmed state, and code. */
export const ROLES = {
  "--wb-chat-surface":
    "light-dark(color-mix(in srgb, var(--mc-purple-tint) 25%, var(--mc-white)), color-mix(in srgb, var(--mc-purple-bold) 30%, var(--mc-ground)))",
  "--wb-agent": "light-dark(var(--mc-purple-bold), var(--mc-purple-tint))",
  "--wb-confirmed": "light-dark(var(--mc-blue-bold), var(--mc-blue-mid))",
  "--wb-code": "light-dark(var(--mc-grey-tint), color-mix(in srgb, var(--mc-grey-bold) 45%, var(--mc-ground)))",
} as CSSProperties;
