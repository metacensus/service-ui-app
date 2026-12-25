import { encodeBase64, type Signer } from "@metacensus/library-api";
import {
  interpretation,
  userChallenge,
} from "@metacensus/library-api/signing";

import { explain, markSigned, recordSigned, setSigningPhase } from "@/lib/signingActivity";
import { explained, markExplained, noteSignature } from "@/lib/signingMemory";
import { getPasskey, type Passkey, passkeyCeremony, PasskeyError, passkeyKeyId } from "@/lib/passkey";

/** A passkey's assertion as the contract carries it. */
export const assertionOf = (response: AuthenticatorAssertionResponse) => ({
  authenticatorData: encodeBase64(new Uint8Array(response.authenticatorData), true),
  clientDataJson: encodeBase64(new Uint8Array(response.clientDataJSON), true),
  signature: encodeBase64(new Uint8Array(response.signature), true),
});

/** Signs with this device's stored passkey. */
export const passkeySigner: Signer = async (content, contentType) => {
  const passkey = await getPasskey();
  if (!passkey) throw new PasskeyError("unset");
  return signWith(passkey)(content, contentType);
};

/**
 * The signing rule: one assertion per verified write, nothing batched.
 * Every signed write, the Client's and the protocol's, calls its signer once
 * for the one record it writes, and each call runs its own passkey ceremony
 * over that record's digest, so no write is sent unsigned and no assertion
 * covers two. `passkeySigningRule.test.ts` holds it for every signed write.
 */
export const signWith = (passkey: Passkey): Signer => async (content, contentType) => {
  // Only a write a signing button started signs a record: enrolling a key signs none, so it neither counts nor explains.
  const record = recordSigned();
  // The explanation comes before the time is taken, so a slow reader does not stale the signature.
  if (record && !explained()) {
    markExplained();
    await explain(record);
  }
  const interp = interpretation(contentType);
  const kid = await passkeyKeyId(passkey);
  // Whole seconds: the server re-emits `time` through protojson, which drops a
  // `.000` and breaks the digest (https://github.com/metacensus/library-api/issues/109).
  const time = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const challenge = await userChallenge(content, interp, kid, time);

  setSigningPhase("waiting");
  let credential: PublicKeyCredential;
  try {
    credential = await passkeyCeremony(() =>
      navigator.credentials.get({
        publicKey: {
          challenge,
          allowCredentials: [{ type: "public-key", id: passkey.credentialId }],
          userVerification: "required",
        },
      })
    );
  } catch (error) {
    setSigningPhase("idle");
    throw error;
  }
  setSigningPhase("signed");
  markSigned();
  if (record) noteSignature();
  const response = credential.response as AuthenticatorAssertionResponse;

  return {
    interpretation: interp,
    publicKey: passkey.publicKey,
    signature: {
      keyId: kid,
      time,
      assertion: assertionOf(response),
    },
  };
};
