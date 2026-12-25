/** The topics route's `validateSearch`: the filter as text, since the router parses `?search=2021` as a number. */
export const topicsSearch = (raw: Record<string, unknown>): { search?: string } => {
  const { search } = raw;
  const text = typeof search === "string" || typeof search === "number" || typeof search === "boolean" ? String(search) : "";
  return text === "" ? {} : { search: text };
};
