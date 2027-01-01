import { Button, StatusLine } from "@metacensus/library-ui";
import { Copy } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { QrCode, qrMinWidth, qrModules } from "./QrCode";

/**
 * The link the device being added opens, as a QR code and as text with a copy button, over the line that says this device is waiting.
 * A link too long to encode, or whose code would draw under the smallest module a camera resolves in the room the dialog has, shows as text alone.
 */
export function Invite({ link }: { link: string }) {
  const [copied, setCopied] = useState<boolean>();
  const host = useRef<HTMLDivElement>(null);
  // Zero is a host with no layout yet, which leaves the code drawn.
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const modules = qrModules(link);
  const code = modules && (room === 0 || room >= qrMinWidth(modules)) ? modules : undefined;
  const linkText = <code className="w-full break-all rounded-md bg-muted px-3 py-2 text-sm">{link}</code>;
  // A browser with no clipboard here, or one that refuses it, fails the same way.
  const copy = () =>
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(link))
      .then(
        () => setCopied(true),
        () => setCopied(false)
      );
  return (
    <div ref={host} className="flex flex-col items-center gap-4 text-center">
      {code ? (
        <>
          <p>Open this link on the device you&apos;re adding, or scan the code with its camera.</p>
          <QrCode modules={code} label="QR code of the link to add a key" />
          {linkText}
        </>
      ) : (
        <>
          <p>Copy this link and open it on the device you&apos;re adding.</p>
          {linkText}
          <p>The link is too long for a QR code.</p>
        </>
      )}
      <Button variant="secondary" icon={<Copy />} state={copied ? "done" : "idle"} pendingLabel="Copying" doneLabel="Copied" onClick={copy}>
        Copy link
      </Button>
      {copied === false && <p role="alert">This browser didn&apos;t copy the link. Select it above and copy it yourself.</p>}
      <StatusLine state="busy">Waiting for the other device</StatusLine>
    </div>
  );
}
