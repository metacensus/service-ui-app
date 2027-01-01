export const LOGIN_PATH = "/log-in";

const KEY_REMOVED = "mc.signed-out.key-removed";

/**
 * Marks, for the log-in page this tab lands on next, that the session ended because the key it signed in with was
 * removed, alone or with its account.
 */
export function markKeyRemoved(): void {
  try {
    sessionStorage.setItem(KEY_REMOVED, "1");
  } catch {
    // A tab that cannot keep it lands on log-in without the reason.
  }
}

/** The way on for a device signed out because its key was removed. */
export const SIGNED_OUT_WAY_ON = "Sign in with another passkey, or add a key here from a device that's signed in.";

/** Whether the session ended because its key was removed, read once: the mark is gone after. */
export function takeKeyRemoved(): boolean {
  try {
    const removed = sessionStorage.getItem(KEY_REMOVED) !== null;
    sessionStorage.removeItem(KEY_REMOVED);
    return removed;
  } catch {
    return false;
  }
}

const KEY_WARNING = "mc.key-warning";

/** Opens, for this log-in, the warning an account with one key meets on the page it lands on. */
export function openKeyWarning(): void {
  try {
    sessionStorage.setItem(KEY_WARNING, "1");
  } catch {
    // A tab that cannot keep it shows no warning; the account page still says the account holds one key.
  }
}

/** Whether this log-in's one-key warning is still open. */
export function keyWarningOpen(): boolean {
  try {
    return sessionStorage.getItem(KEY_WARNING) !== null;
  } catch {
    return false;
  }
}

/** Closes the one-key warning until the next log-in. */
export function closeKeyWarning(): void {
  try {
    sessionStorage.removeItem(KEY_WARNING);
  } catch {
    // Nothing kept, nothing to clear.
  }
}
