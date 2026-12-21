import type { Stray } from "../data/api-schema";

/** A schema's digest as a reader tells it apart: its first hex characters. */
export const shortDigest = (sha256: string) => sha256.replace(/^sha256:/, "").slice(0, 8);

export const frameName = (frame: { version: string; sha256: string }) => `${frame.version} · ${shortDigest(frame.sha256)}`;

export function strayLine({ results, rows }: Stray): string {
  const parts = [
    results > 0 && `${results} ${results === 1 ? "result names" : "results name"} a schema this run does not hold`,
    rows > 0 && `${rows} ${rows === 1 ? "row belongs" : "rows belong"} to no entity of its schema`,
  ].filter(Boolean);
  return parts.length ? `${parts.join("; ")}.` : "";
}
