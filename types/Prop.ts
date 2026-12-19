import type { Prop as Content, PropSigned } from "@metacensus/library-api";

/**
 * A prop as the signed read serves it, standing, so its content is present: a removed prop has none.
 * `concluded` and `conclusion` are fields the contract's Prop lacks; the Client never fills them. They stay until the contract decides them.
 */
export type Prop = PropSigned & {
  content: Content;
  concluded?: string;
  conclusion?: "open" | "passed" | "failed" | "expired";
};
