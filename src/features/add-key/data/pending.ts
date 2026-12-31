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

const strings = (value: unknown, ...names: string[]): boolean =>
  typeof value === "object" && value !== null && names.every((name) => typeof (value as Record<string, unknown>)[name] === "string");

/** The device being added: its request and the key it made for it. */
export const joinPending = kept<JoinPending>("mc.add-key.joining", (value): value is JoinPending => strings(value, "id", "userId", "keyRef"));

/** The signed-in dialog: the request its link carries. */
export const dialogPending = kept<DialogPending>("mc.add-key.inviting", (value): value is DialogPending => strings(value, "id"));
