import { Button, StatusLine } from "@metacensus/library-ui";
import { Copy } from "lucide-react";
import { useState } from "react";

import { QrCode } from "./QrCode";

/** The link the device being added opens, as a QR code and as text with a copy button, over the line that says this device is waiting. */
export function Invite({ link }: { link: string }) {
  const [copied, setCopied] = useState<boolean>();
  // A browser with no clipboard here, or one that refuses it, fails the same way.
  const copy = () =>
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(link))
      .then(
        () => setCopied(true),
        () => setCopied(false)
      );
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p>Open this link on the device you&apos;re adding, or scan the code with its camera.</p>
      <div className="size-48">
        <QrCode value={link} label="QR code of the link to add a key" />
      </div>
      <code className="w-full break-all rounded-md bg-muted px-3 py-2 text-sm">{link}</code>
      <Button variant="secondary" icon={<Copy />} state={copied ? "done" : "idle"} pendingLabel="Copying" doneLabel="Copied" onClick={copy}>
        Copy link
      </Button>
      {copied === false && <p role="alert">This browser didn&apos;t copy the link. Select it above and copy it yourself.</p>}
      <StatusLine state="busy">Waiting for the other device</StatusLine>
    </div>
  );
}
