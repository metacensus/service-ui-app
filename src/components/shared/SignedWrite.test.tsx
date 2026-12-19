import { ApiError, Vote_Position, type VoteSigned } from "@metacensus/library-api";
import { Button } from "@metacensus/library-ui";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CreateMetaAnalysisQuestion from "@/components/forms/CreateMetaAnalysisQuestion/CreateMetaAnalysisQuestion";
import { ProposeStatementDialog } from "@/features/consensus-statements/ProposeStatementDialog";
import { VoteDialog } from "@/features/consensus-statements/VoteDialog";
import { CreateTopicDialog } from "@/features/topics/components/CreateTopicDialog";
import { canSignQuery } from "@/hooks/useCanSign";
import { PasskeyError, passkeyCeremony, passkeyReasons } from "@/lib/passkey";
import { markSigned, recordSigned, setSigningPhase, signatureMade, startFlight, type SigningPhase } from "@/lib/signingActivity";
import { HINT_SIGNATURES, noteSignature } from "@/lib/signingMemory";
import queryClient from "@/lib/queryClient";
import type { Prop } from "../../../types/Prop";
import { importAsks } from "@/features/papers/import/data/hits";
import { paperAsks } from "@/features/papers/data/papers";
import { topicAsks } from "@/features/topics/data/createTopic";
import { badgesOn } from "@/test/badges";
import { askingLine, badgesOf, isChoice, KeyStatus, saveFailure, SignPrompt, signedWriteError, signsProps } from "./SignedWrite";

/** Renders `node` once the device's signing has been read as `canSign`, or while it is still loading. */
function renderOn(canSign: boolean | undefined, node: ReactNode): string {
  queryClient.clear();
  if (canSign !== undefined) queryClient.setQueryData(canSignQuery.queryKey, canSign);
  return renderToStaticMarkup(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
}

const fakeStorage = (): Storage => {
  const items = new Map<string, string>();
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) } as Storage;
};

const submitDisabled = (html: string) => /<button[^>]*type="submit"[^>]*aria-disabled="true"/.test(html);

/** Renders the line with the device's signing read as able, and the signing in `phase`. */
function line(props: Partial<ComponentProps<typeof SignPrompt>>, phase: SigningPhase = "idle"): string {
  setSigningPhase(phase);
  return renderOn(true, <SignPrompt signing="the statement" {...props} />);
}

/** A press of a signing button, as far as signsProps reads it. */
function press(onClick: () => void, options: Parameters<typeof signsProps>[2]) {
  const prevented = vi.fn();
  signsProps(true, onClick, options).onClick({ preventDefault: prevented } as never);
  return { prevented };
}

describe("SignPrompt", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: fakeStorage() });
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setSigningPhase("idle");
  });

  it("says what to do while the device asks", () => {
    expect(line({ pending: true }, "waiting")).toContain("Waiting for your passkey: confirm on this device.");
  });

  it("says it is getting ready, and not that the device waits, until the device is asked", () => {
    expect(line({ pending: true }, "idle")).toContain("Getting ready…");
    expect(line({ pending: true, preparing: "Preparing the file…" }, "idle")).toContain("Preparing the file…");
    expect(line({ pending: true }, "idle")).not.toContain("Waiting");
  });

  it("names the device that holds the key when another device does", () => {
    setSigningPhase("waiting");
    queryClient.clear();
    queryClient.setQueryData(canSignQuery.queryKey, true);
    queryClient.setQueryData(["session-key"], { credentialId: new ArrayBuffer(1), publicKey: "k", otherDevice: true });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <SignPrompt signing="the statement" pending />
      </QueryClientProvider>
    );
    expect(html).toContain("Waiting for your passkey: confirm on the device that holds it.");
  });

  it("clears a stale signed phase when the write that signed it ends", () => {
    setSigningPhase("signed");
    startFlight()();
    expect(renderOn(true, <SignPrompt signing="the statement" pending />)).toContain("Getting ready…");
  });

  it("says the signature was made while the save runs", () => {
    expect(line({ pending: true }, "signed")).toContain("Signed. Saving the statement…");
  });

  it("reads a cancel as the member's choice, not an error", () => {
    const html = line({ error: new PasskeyError("cancelled") });
    expect(html).toContain("Not signed. Nothing was saved, and your text is kept.");
    expect(isChoice(new PasskeyError("cancelled"))).toBe(true);
    expect(isChoice(new PasskeyError("failed"))).toBe(false);
  });

  it("reads a timeout the way it reads a cancel, as the browser reports both alike", async () => {
    vi.stubGlobal("navigator", { credentials: {} });
    const timeout = await passkeyCeremony(() => Promise.reject(new DOMException("timed out", "NotAllowedError"))).catch(
      (error: unknown) => error
    );
    expect(isChoice(timeout)).toBe(true);
    expect(line({ error: timeout })).toContain("Not signed. Nothing was saved, and your text is kept.");
  });

  it("does not call a failure the member's choice", () => {
    expect(line({ error: new PasskeyError("failed") })).not.toContain("Not signed");
  });

  it("hints what the device will ask for a member's first three signatures, then goes quiet", () => {
    expect(line({})).toContain("Your device will ask for your fingerprint, face or PIN.");
    for (let i = 0; i < HINT_SIGNATURES; i++) noteSignature();
    expect(line({})).not.toContain("fingerprint");
    expect(line({})).toMatch(/<p role="status"[^>]*><\/p>/);
  });

  it("says every time that a press asks the device more than once", () => {
    const asks = ["the topic", "its question"];
    expect(line({ asks })).toContain(
      "Your device will ask for your fingerprint, face or PIN twice: once for the topic, once for its question."
    );
    for (let i = 0; i < HINT_SIGNATURES; i++) noteSignature();
    expect(line({ asks })).toContain("Asks for your passkey twice.");
  });

  it("counts a press of equal parts", () => {
    expect(askingLine({ count: 3, each: "paper" }, 5)).toBe("Asks for your passkey 3 times.");
  });

  it("says nothing of the prompt on a device that can't sign", () => {
    setSigningPhase("idle");
    expect(renderOn(false, <SignPrompt signing="the statement" asks={["a", "b"]} />)).toMatch(/<p[^>]*><\/p>/);
  });
});

describe("signsProps", () => {
  beforeEach(() => {
    // No write is in flight and no press stands, as on a page that has just loaded.
    startFlight()();
  });
  afterEach(() => vi.useRealTimers());

  it("names the record the press signs for the signer, and a press that names none signs no record", () => {
    press(vi.fn(), { signing: "the vote" });
    expect(recordSigned()).toBe("the vote");
    press(vi.fn(), {});
    expect(recordSigned()).toBeUndefined();
  });

  it("is no press at all for a signature nobody pressed for, which is enrolling a key", () => {
    expect(recordSigned()).toBeUndefined();
    press(vi.fn(), { signing: "the vote" });
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60_000);
    expect(recordSigned()).toBeUndefined();
  });

  it("keeps a press live for as long as a write is in flight, however slow its first signature is", () => {
    press(vi.fn(), { signing: "the vote" });
    const end = startFlight();
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 60_000);
    expect(recordSigned()).toBe("the vote");
    end();
    expect(recordSigned()).toBeUndefined();
  });

  it("starts a press with no phase and no signature left over from the one before", () => {
    setSigningPhase("signed");
    markSigned();
    press(vi.fn(), { signing: "the vote" });
    expect(renderOn(true, <SignPrompt signing="the vote" pending />)).toContain("Getting ready…");
    expect(signatureMade()).toBe(false);
  });

  it("keeps the button's colour and label while it waits, and ignores the press", () => {
    const onClick = vi.fn();
    const props = signsProps(true, onClick, { busy: true, signing: "the vote" });
    expect(props["aria-busy"]).toBe(true);
    expect(props).not.toHaveProperty("disabled");
    const { prevented } = press(onClick, { busy: true, signing: "the vote" });
    expect(prevented).toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("ignores a press while another signing write is in flight", () => {
    const end = startFlight();
    const onClick = vi.fn();
    expect(press(onClick, { signing: "your request" }).prevented).toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
    end();
    press(onClick, { signing: "your request" });
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("gives the app's own class for the touch height, keyless too", () => {
    expect(signsProps(true).className).toBe("signing-button");
    expect(signsProps(false).className).toBe("signing-button");
  });
});

describe("saveFailure", () => {
  it("names what was not saved and that the text is kept, when the signature was made", () => {
    const error = new ApiError("POST", "/topic", 400, "pq: violates constraint");
    expect(saveFailure(error, "the statement", { kept: "your text", signed: true })).toBe(
      "Your signature was made, but the statement was not saved. Your text is kept. Check your details and try again."
    );
  });

  it("gives the screen's own reason, and says nothing is kept where nothing is", () => {
    expect(saveFailure(new ApiError("POST", "/x", 409, ""), "the paper", { detail: "This paper is already in the topic.", signed: true })).toBe(
      "Your signature was made, but the paper was not saved. This paper is already in the topic."
    );
  });

  it("says no signature was made when the write failed before the device was asked", () => {
    expect(saveFailure(new ApiError("POST", "/x", 404, ""), "the file", { kept: "the file", signed: false })).toBe(
      "The file was not saved. The file is kept. Check your details and try again."
    );
  });

  it("reads whether the signer made a signature when the caller does not say", () => {
    startFlight()();
    markSigned();
    expect(saveFailure(new ApiError("POST", "/x", 500, ""), "the vote")).toContain("Your signature was made");
    press(vi.fn(), {});
    expect(saveFailure(new ApiError("POST", "/x", 500, ""), "the vote")).not.toContain("Your signature was made");
  });

  it("gives the device's reason when it never signed", () => {
    expect(saveFailure(new PasskeyError("failed"), "your vote", { kept: "your choice" })).toBe(
      `Your vote was not saved: ${passkeyReasons.failed} Your choice is kept.`
    );
  });
});

describe("signed write controls", () => {
  const noop = () => {};
  it.each([
    ["create topic", <CreateTopicDialog open onClose={noop} />],
    ["propose a statement", <ProposeStatementDialog open onClose={noop} topicId="t" topicName="T" />],
    ["propose a question", <CreateMetaAnalysisQuestion topicId="t" setDrawerOpen={noop} />],
    [
      "cast a vote",
      <VoteDialog
        open
        onClose={noop}
        topicId="t"
        statement={{ id: "p", content: { description: "S" } } as Prop}
        userId="u"
        mine={{ content: { position: Vote_Position.For, explanation: "" } } as VoteSigned}
      />,
    ],
  ])("%s is disabled only on a device that can't sign", (_, control) => {
    expect(submitDisabled(renderOn(false, control))).toBe(true);
    expect(submitDisabled(renderOn(true, control))).toBe(false);
    expect(submitDisabled(renderOn(undefined, control))).toBe(false);
  });
});

describe("a signing button's badges", () => {
  const noop = () => {};
  it.each([
    ["Create topic", 2, <CreateTopicDialog open onClose={noop} />],
    ["Propose", 1, <ProposeStatementDialog open onClose={noop} topicId="t" topicName="T" />],
    ["Propose question", 1, <CreateMetaAnalysisQuestion topicId="t" setDrawerOpen={noop} />],
    [
      "Cast vote",
      1,
      <VoteDialog
        open
        onClose={noop}
        topicId="t"
        statement={{ id: "p", content: { description: "S" } } as Prop}
        userId="u"
        mine={{ content: { position: Vote_Position.For, explanation: "" } } as VoteSigned}
      />,
    ],
  ])("%s shows %i user signature badge(s), with the key and without it", (label, count, control) => {
    expect(badgesOn(renderOn(true, control), label)).toBe(count);
    expect(badgesOn(renderOn(false, control), label)).toBe(count);
  });

  it("is one user signature for each prompt a press asks, and one for a press with no list", () => {
    expect(signsProps(true, undefined, { asks: ["the topic", "its question"] }).badges).toEqual(["user-signature", "user-signature"]);
    expect(signsProps(false, undefined, { asks: ["the topic", "its question"] }).badges).toEqual(["user-signature", "user-signature"]);
    expect(signsProps(true).badges).toEqual(["user-signature"]);
    expect(badgesOf(2)).toHaveLength(2);
  });

  it("shows one badge for equal prompts, and leaves their number to the line beside the button", () => {
    expect(badgesOf({ count: 5, each: "paper" })).toHaveLength(1);
    expect(badgesOf(importAsks(5))).toHaveLength(1);
    expect(badgesOf(importAsks(1))).toHaveLength(1);
    expect(askingLine(importAsks(5), 0)).toContain("5 times");
  });

  it("counts what is left to sign after a partial failure, as the line beside the button does", () => {
    // Create topic: the topic and its question, then only the question once a retry holds the topic.
    expect(badgesOf(topicAsks())).toHaveLength(2);
    expect(badgesOf(topicAsks("topic:1"))).toHaveLength(1);
    // Add paper: the paper and its PDF, one without a PDF, and the PDF alone once the paper is in.
    expect(badgesOf(paperAsks(true, false))).toHaveLength(2);
    expect(badgesOf(paperAsks(false, false))).toHaveLength(1);
    expect(badgesOf(paperAsks(true, true))).toHaveLength(1);
    expect(badgesOf(paperAsks(false, true))).toHaveLength(1);
  });

  it("says in the description how many times a press of equal prompts signs, over its one badge", () => {
    expect(signsProps(true, undefined, { asks: importAsks(5) }).badgesLabel).toBe("Signs 5 times with your passkey");
    const html = renderToStaticMarkup(<Button {...signsProps(true, undefined, { asks: importAsks(5) })}>Add 5 selected</Button>);
    expect(html).toContain("Signs 5 times with your passkey");
    expect(badgesOn(html, "Add 5 selected")).toBe(1);
    expect(renderToStaticMarkup(<Button {...signsProps(true)}>Go</Button>)).toContain("Signs with your passkey");
    expect(signsProps(true, undefined, { asks: importAsks(1) }).badgesLabel).toBeUndefined();
    expect(signsProps(false, undefined, { asks: importAsks(5) }).badgesLabel).toBe(passkeyReasons.unset);
  });

  it("says what the key-less button waits for in its description, over what its badges say", () => {
    expect(signsProps(false).badgesLabel).toBe(passkeyReasons.unset);
    expect(signsProps(true).badgesLabel).toBeUndefined();
  });
});

describe("KeyStatus", () => {
  it("is unset when the device can't sign", () => {
    expect(renderOn(false, <KeyStatus />)).toContain('data-state="unset"');
  });

  it("says the key is set up when the device can sign", () => {
    const html = renderOn(true, <KeyStatus />);
    expect(html).toContain('data-state="ready"');
    expect(html).not.toContain("Signing with another device");
  });

  it("says another device signs when the session's key is another device's", () => {
    queryClient.clear();
    queryClient.setQueryData(canSignQuery.queryKey, true);
    queryClient.setQueryData(["session-key"], { credentialId: new ArrayBuffer(1), publicKey: "k", otherDevice: true });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <KeyStatus />
      </QueryClientProvider>
    );

    expect(html).toContain('data-state="ready"');
    expect(html).toContain("Signing with another device");
  });

  it("claims nothing while the device's signing is still being read", () => {
    expect(renderOn(undefined, <KeyStatus />)).toBe("");
  });
});

describe("signedWriteError", () => {
  it.each(Object.entries(passkeyReasons))("says a %s passkey in the shared words", (reason, text) => {
    expect(signedWriteError(new PasskeyError(reason as keyof typeof passkeyReasons))).toBe(text);
  });

  it("does not show the server's body", () => {
    const error = new ApiError("POST", "/topic", 400, "pq: violates constraint");
    expect(signedWriteError(error)).not.toContain("pq:");
  });
});
