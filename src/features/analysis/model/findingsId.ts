/** The id of the findings a paper's count opens. A character outside `[A-Za-z0-9-]` becomes `_`, its code point in hex, and `_`,
 *  so `a/b`, `a-b` and `a_b` each get an id of their own. */
export const findingsId = (paperId: string): string =>
  `findings-${paperId.replace(/[^A-Za-z0-9-]/gu, (c) => `_${c.codePointAt(0)!.toString(16)}_`)}`;
