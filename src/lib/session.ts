export const LOGIN_PATH = "/log-in";

const ACCOUNT_GONE = "mc.signed-out.account-gone";

/** Marks, for the log-in page this tab lands on next, that the session ended because its account was removed. */
export function markAccountGone(): void {
  try {
    sessionStorage.setItem(ACCOUNT_GONE, "1");
  } catch {
    // A tab that cannot keep it lands on log-in without the reason.
  }
}

/** Whether the session ended because its account was removed, read once: the mark is gone after. */
export function takeAccountGone(): boolean {
  try {
    const gone = sessionStorage.getItem(ACCOUNT_GONE) !== null;
    sessionStorage.removeItem(ACCOUNT_GONE);
    return gone;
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
