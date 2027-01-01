import { ApiError } from "@metacensus/library-api";
import { Button, Notice } from "@metacensus/library-ui";
import { Link, useRouter, useSearch } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";

import { canSignQuery } from "@/hooks/keys";
import { rateLimitMessage } from "@/lib/apiClient";
import { PasskeyError, passkeyReasons } from "@/lib/passkey";
import { logInWithPasskey } from "@/lib/passkeyLogin";
import { failureText } from "@/lib/failure";
import { publicUrl } from "@/lib/publicUrl";
import queryClient from "@/lib/queryClient";
import { RETURN_PARAM, returnPath } from "@/lib/returnPath";
import { openKeyWarning, takeKeyRemoved } from "@/lib/session";
import { fresh, loginChallengeQuery } from "@/lib/queries";

import { AuthShell, authLink } from "../AuthShell";

/** What a failed log-in says: a passkey's own reason, the rate limit, or that the server refused the passkey. */
export function logInError(error: unknown): string {
  if (error instanceof PasskeyError) return passkeyReasons[error.reason];
  return failureText(
    error,
    {
      429: rateLimitMessage(error, "sign in"),
      401: "That passkey didn't sign you in. Try again, or get started if you're new to MetaCensus.",
    },
    "We couldn't sign you in. Try again.",
  );
}

export default function LogIn() {
  const router = useRouter();
  const returnTo = returnPath(useSearch({ from: "/log-in" })[RETURN_PARAM]);
  const { data: challenge } = useQuery(loginChallengeQuery, queryClient);
  const [busy, setBusy] = useState(false);
  const pressed = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  // Read once, on the first render after the session ended.
  const [keyRemoved] = useState(takeKeyRemoved);

  const logIn = async () => {
    if (pressed.current) return;
    pressed.current = true;
    setSaid(null);
    setBusy(true);
    try {
      // A held challenge lets the prompt open within the press; one fetched now may not, on WebKit.
      const held = fresh(challenge) ? challenge : await queryClient.fetchQuery({ ...loginChallengeQuery, staleTime: 0 });
      await logInWithPasskey(held.bytes);
    } catch (error) {
      setSaid(logInError(error));
      setBusy(false);
      pressed.current = false;
      button.current?.focus();
      // A challenge the login carried is spent, whatever its answer, so a second press must not find it.
      void queryClient.resetQueries({ queryKey: loginChallengeQuery.queryKey });
      return;
    }
    queryClient.clear();
    // The login stored the key the account signed up with, and the dashboard's first render reads this.
    queryClient.setQueryData(canSignQuery.queryKey, true);
    openKeyWarning();
    // The path, search and hash as one string, which history parses.
    router.history.push(returnTo);
  };

  return (
    <AuthShell title="Log in.">
      {keyRemoved && (
        <Notice role="alert" tone="caution" title="You were signed out" className="mb-6">
          The key this device signed in with was removed, or its account was. Sign in with another passkey, or add a
          key here from a device that&apos;s signed in.
        </Notice>
      )}
      <p>
        A passkey on another device can sign you in here too: choose it in your browser&apos;s prompt and scan the
        code with that device. This device then keeps no key, and each signature asks the other device.
      </p>
      <Button ref={button} className="mt-6" onClick={logIn} aria-busy={busy}>
        {busy ? "Signing in…" : "Sign in with a passkey"}
      </Button>
      {said && (
        <Notice role="alert" className="mt-6">
          {said}
        </Notice>
      )}

      <p className="mt-8 text-sm">
        New to MetaCensus?{" "}
        <Link to="/sign-up" className={authLink}>
          Get started
        </Link>
      </p>
      <p className="mt-2 text-sm">
        A new device for your account? On a device that&apos;s signed in, open Account and add a key: it shows a link
        to open here.
      </p>
      <p className="mt-2 text-sm">
        Not sure MetaCensus is for you yet?{" "}
        <a href={publicUrl("/partner")} className={authLink}>
          Talk to us
        </a>
      </p>
    </AuthShell>
  );
}
