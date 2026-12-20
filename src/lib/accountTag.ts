/** A short tag no other account can copy: the last 8 characters of a user id, after any `kind:` prefix. A server-minted id is a UUIDv7, whose head is a timestamp accounts made close together share, so the tag is cut from its random tail. */
export const accountTag = (userId: string) => userId.slice(userId.indexOf(":") + 1).slice(-8);

/** A display name, which anyone may choose, with the tag of the account that holds it. */
export const taggedName = (name: string, userId: string) => `${name} · ${accountTag(userId)}`;
