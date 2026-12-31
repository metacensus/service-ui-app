import { encodeBase64 } from "@metacensus/library-api";

/** The path the signed-in browser's link opens on the device being added. */
const ADD_KEY_PATH = "/add-key";

/** A key request's id: 32 random bytes the signed-in browser mints, in unpadded base64url. */
const REQUEST_ID = /^[A-Za-z0-9_-]{43}$/;

export const mintRequestId = (): string => encodeBase64(crypto.getRandomValues(new Uint8Array(32)), true);

/** What the link carries: the request's id and the account it adds a key to. */
export type AddKeyLink = { id: string; userId: string };

/** The link the signed-in browser shows, as text and in its QR code: `<origin>/add-key#<id>.<userId>`. The fragment never reaches a server. */
export const addKeyLink = (origin: string, { id, userId }: AddKeyLink): string =>
  `${origin}${ADD_KEY_PATH}#${id}.${encodeURIComponent(userId)}`;

/** The link's fragment read back, with or without its `#`; anything else, a mangled or shortened link among them, is none. */
export function readAddKeyLink(hash: string): AddKeyLink | undefined {
  const fragment = hash.replace(/^#/, "");
  const dot = fragment.indexOf(".");
  const id = fragment.slice(0, dot);
  const user = fragment.slice(dot + 1);
  if (dot < 0 || !REQUEST_ID.test(id) || !user) return undefined;
  try {
    return { id, userId: decodeURIComponent(user) };
  } catch {
    return undefined;
  }
}
