/** A tag another account cannot choose: the last 8 characters of a user id, after any `kind:` prefix, which in a server-minted UUIDv7 are 32 of its random bits. */
export const accountTag = (userId: string) => userId.slice(userId.indexOf(":") + 1).slice(-8);

/** An account's tag, then its self-chosen name isolated (U+2068 … U+2069) so nothing in it can come before the tag or reorder it; the bare tag where the name is empty. */
export const taggedName = (name: string, userId: string) =>
  name ? `${accountTag(userId)} · \u2068${name}\u2069` : accountTag(userId);
