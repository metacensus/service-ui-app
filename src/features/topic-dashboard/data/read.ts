/** What a panel needs to know of one read to draw its part: waiting, refreshing, failed, or done, and how to ask again. */
export type Read = { isPending: boolean; isFetching: boolean; isError: boolean; refetch: () => unknown };

/** Asks again for each failed read of `reads`, and only those. */
export const retryFailed = (reads: readonly Read[]) => () => void Promise.all(reads.filter((read) => read.isError).map((read) => read.refetch()));
