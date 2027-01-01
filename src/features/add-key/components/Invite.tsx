import { Button, StatusLine } from "@metacensus/library-ui";
import { Copy } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { QrCode, qrMinWidth, qrModules } from "./QrCode";

/** The link the device being added opens, as text with a copy button and, where its code fits the dialog at a module a camera resolves, as a QR code, over the line that says this device is waiting. */
export function Invite({ link }: { link: string }) {
  const [copied, setCopied] = useState<boolean>();
  const host = useRef<HTMLDivElement>(null);
  // Zero is a host with no layout yet, which leaves the code drawn.
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = host.current!;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const modules = useMemo(() => qrModules(link), [link]);
  const fits = modules && (room === 0 || room >= qrMinWidth(modules));
  const lead = fits
    ? "Open this link on the device you're adding, or scan the code with its camera."
    : `${modules ? "This window is too narrow to draw the QR code." : "This link is too long for a QR code."} Copy the link and open it on the device you're adding.`;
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
      <p>{lead}</p>
      {fits && <QrCode modules={modules} label="QR code of the link to add a key" />}
      <code className="w-full break-all rounded-md bg-muted px-3 py-2 text-sm">{link}</code>
      <Button variant="secondary" icon={<Copy />} state={copied ? "done" : "idle"} pendingLabel="Copying" doneLabel="Copied" onClick={copy}>
        Copy link
      </Button>
      {copied === false && <p role="alert">This browser didn&apos;t copy the link. Select it above and copy it yourself.</p>}
      <StatusLine state="busy">Waiting for the other device</StatusLine>
    </div>
  );
}
