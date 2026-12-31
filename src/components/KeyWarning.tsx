import { Button, Notice } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { keyCount, keysQuery, revocationsQuery } from "@/lib/keys";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { closeKeyWarning, keyWarningOpen } from "@/lib/session";

/**
 * The warning a log-in of an account with one key meets on the page it lands on, until it is closed for the session.
 * It reads the log-in's flag when the authenticated layout mounts, which each log-in does, since log-in is outside it.
 * The account page shows its own standing note in its place.
 */
export function KeyWarning() {
  const [open, setOpen] = useState(keyWarningOpen);
  const onAccount = useLocation({ select: (location) => location.pathname === routes.app.account });
  const navigate = useNavigate();
  const count = keyCount(useQuery(keysQuery, queryClient), useQuery(revocationsQuery, queryClient));
  if (!open || onAccount || count !== "one") return null;
  return (
    <Notice
      tone="caution"
      title="Add a backup key"
      className="mb-6"
      action={
        <Button size="compact" onClick={() => void navigate({ to: routes.app.account, search: { addKey: true }, hash: "keys" })}>
          Add a key
        </Button>
      }
      onDismiss={() => {
        closeKeyWarning();
        setOpen(false);
      }}
      dismissLabel="Close"
    >
      Your account holds one key. If you lose it, you can&apos;t log in.
    </Notice>
  );
}
