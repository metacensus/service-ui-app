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
