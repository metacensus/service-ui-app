/** `text` closed by `mark`: its own ?, ! or ellipsis stands, and its own . , ; or : gives way to `mark`. */
export function withMark(text: string, mark: "." | ":"): string {
  const trimmed = text.trimEnd();
  if (/[?!…]$|\.\.\.$/.test(trimmed)) return trimmed;
  return trimmed.replace(/[.,;:]$/, "") + mark;
}
