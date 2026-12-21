/** The word for `n` of a thing: `one` for exactly 1, else `many`. */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** `n` and the word for it: "1 paper", "3 papers". */
export const counted = (n: number, one: string, many: string) => `${n} ${plural(n, one, many)}`;
