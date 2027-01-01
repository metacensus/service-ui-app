import { useEffect } from "react";

import type { DialogPending } from "../model/dialog";
import type { JoinPending } from "../model/join";

/** One value a tab keeps in session storage under `key`: gone with the tab, and read back only when `valid` holds. */
export type Kept<T> = { read: () => T | undefined; write: (value: T | null) => void };

/** `write(null)` clears it. Storage a browser refuses, or a value it holds that is not one, reads as none. */
export function kept<T>(key: string, valid: (value: unknown) => value is T, storage = () => window.sessionStorage): Kept<T> {
  return {
    read() {
      try {
        const value: unknown = JSON.parse(storage().getItem(key) ?? "null");
        return valid(value) ? value : undefined;
      } catch {
        return undefined;
      }
    },
    write(value) {
      try {
        if (value === null) storage().removeItem(key);
        else storage().setItem(key, JSON.stringify(value));
      } catch {
        // A tab that cannot keep it starts over on reload.
      }
    },
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const strings = (value: unknown, ...names: string[]): boolean =>
  isObject(value) && names.every((name) => typeof value[name] === "string");

/** Each named field absent, or a string. */
const optionalStrings = (value: Record<string, unknown>, ...names: string[]): boolean =>
  names.every((name) => value[name] === undefined || typeof value[name] === "string");

/**
 * The device being added: its request with the account's handle and credential ids, the key it made for it, its session
 * secret and mint time once minted, and its expiry once posted. One kept without a handle reads as none.
 */
export const joinPending = kept<JoinPending>(
  "mc.add-key.joining",
  (value): value is JoinPending =>
    strings(value, "id", "userId", "userHandle") &&
    isObject(value) &&
    Array.isArray(value.credentialIds) &&
    value.credentialIds.every((credentialId) => typeof credentialId === "string") &&
    optionalStrings(value, "secret", "minted", "expires") &&
    (value.key === undefined || strings(value.key, "credentialId", "publicKey"))
);

/** The signed-in dialog: the request its link carries. */
export const dialogPending = kept<DialogPending>("mc.add-key.inviting", (value): value is DialogPending => strings(value, "id"));

/** Writes what `toKept` says to keep of each state as it changes: a value, `null` to clear, `undefined` to leave as is. */
export function useKept<S, T>(state: S, toKept: (state: S) => T | null | undefined, store: Kept<T>): void {
  useEffect(() => {
    const value = toKept(state);
    if (value !== undefined) store.write(value);
  }, [state, toKept, store]);
}
