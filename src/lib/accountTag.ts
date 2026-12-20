/** A tag another account cannot choose: the last 8 characters of a user id, after any `kind:` prefix, which in a server-minted UUIDv7 are 32 of its random bits. */
export const accountTag = (userId: string) => userId.slice(userId.indexOf(":") + 1).slice(-8);

/** The bidirectional controls, which could close the name's isolate or reorder the text around it. */
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g;

/** An account's tag, then its self-chosen name, stripped of bidirectional controls and isolated (U+2068 … U+2069) so nothing in it can come before the tag or reorder it; the bare tag where the name is empty. */
export const taggedName = (name: string, userId: string) => {
  const plain = name.replace(BIDI_CONTROLS, "");
  return plain ? `${accountTag(userId)} · \u2068${plain}\u2069` : accountTag(userId);
};
