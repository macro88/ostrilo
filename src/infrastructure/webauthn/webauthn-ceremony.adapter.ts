import type { SecretBytes } from "@/application/ports/crypto";
import {
  CeremonyError,
  type EnrolledCredential,
  type WebAuthnCeremony,
} from "@/application/ports/webauthn";
import { BIOMETRIC_PRF_LENGTH } from "@/domain/types";

const RELYING_PARTY_NAME = "Ostrilo";
const CREDENTIAL_NAME = "Ostrilo vault unlock";

/** ES256 and RS256. Nothing verifies the signature; the list only avoids refusing an authenticator. */
const ACCEPTED_ALGORITHMS = [-7, -257];

/** Authenticator data is a 32-byte RP ID hash, then one flags byte. */
const FLAGS_OFFSET = 32;
const FLAG_BACKUP_ELIGIBLE = 0x08;

/**
 * Random bytes that nothing checks. WebAuthn requires a challenge, but the
 * background does not verify the assertion: the only evidence of a ceremony is
 * that its PRF output opens the vault. This is not a replay defence and must
 * not be mistaken for one.
 */
function uncheckedChallenge(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(32));
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/**
 * Reads the backup-eligible bit: one bounds-checked byte, not a parser. No
 * other field of the authenticator data is read anywhere.
 */
function readBackupEligible(authenticatorData: ArrayBuffer): boolean {
  const data = new Uint8Array(authenticatorData);
  if (data.byteLength <= FLAGS_OFFSET) throw new CeremonyError("no_output", true);
  return (data[FLAGS_OFFSET] & FLAG_BACKUP_ELIGIBLE) !== 0;
}

function prfOutputBytes(credential: PublicKeyCredential): Uint8Array | number[] | undefined {
  const first: unknown = credential.getClientExtensionResults().prf?.results?.first;
  if (first instanceof ArrayBuffer) return new Uint8Array(first);
  if (ArrayBuffer.isView(first)) {
    return new Uint8Array(first.buffer, first.byteOffset, first.byteLength);
  }
  // Some versions of the 1Password extension return a plain byte array.
  if (Array.isArray(first)) return first;
}

/** Copies the assertion output for the caller and clears the browser's view. */
function takePrfOutput(credential: PublicKeyCredential): SecretBytes {
  const bytes = prfOutputBytes(credential);
  if (!bytes) throw new CeremonyError("no_output");
  try {
    if (bytes.length !== BIOMETRIC_PRF_LENGTH) throw new CeremonyError("no_output");
    if (Array.isArray(bytes)) {
      for (const byte of bytes) {
        if (!Number.isInteger(byte) || byte < 0 || byte > 255) throw new CeremonyError("no_output");
      }
    }
    return Uint8Array.from(bytes) as SecretBytes;
  } finally {
    bytes.fill(0);
  }
}

/** Runs a browser ceremony, reporting every refusal the one way the browser does. */
async function publicKeyCredential(
  ceremony: () => Promise<Credential | null>
): Promise<PublicKeyCredential> {
  let credential: Credential | null;
  try {
    credential = await ceremony();
  } catch {
    throw new CeremonyError("cancelled");
  }
  if (!(credential instanceof PublicKeyCredential)) throw new CeremonyError("cancelled");
  return credential;
}

/**
 * Tells the browser a credential it just created is not in use, so a passkey
 * manager that supports the signal can remove it. Best effort: not every
 * provider honours it, which is why the caller is still told an entry may
 * remain.
 */
async function signalUnused(credentialId: Uint8Array): Promise<void> {
  const signal = PublicKeyCredential.signalUnknownCredential;
  if (typeof signal !== "function") return;
  await signal
    .call(PublicKeyCredential, {
      rpId: location.origin,
      credentialId: toBase64Url(credentialId),
    })
    .catch((error: unknown) => {
      console.warn("[WebAuthn] could not signal an unused credential:", error);
    });
}

/**
 * The only module that touches `navigator.credentials`.
 *
 * The relying-party id is omitted everywhere, so the browser scopes the
 * credential to this extension's own origin. User verification is required on
 * every ceremony, and PRF evaluation is only ever requested for the one
 * enrolled credential.
 */
export const BrowserWebAuthnCeremony: WebAuthnCeremony = {
  async probe(): Promise<boolean> {
    if (typeof PublicKeyCredential === "undefined" || !navigator.credentials) {
      return false;
    }
    try {
      const capabilities = await PublicKeyCredential.getClientCapabilities?.();
      if (capabilities?.["extension:prf"] === false) return false;
      return (
        capabilities?.["extension:prf"] === true ||
        (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
      );
    } catch (error) {
      console.warn("[WebAuthn] capability check failed:", error);
      return false;
    }
  },

  async enroll(prfSalt: Uint8Array<ArrayBuffer>): Promise<EnrolledCredential> {
    const created = await publicKeyCredential(() =>
      navigator.credentials.create({
        publicKey: {
          rp: { name: RELYING_PARTY_NAME },
          user: {
            id: crypto.getRandomValues(new Uint8Array(16)),
            name: CREDENTIAL_NAME,
            displayName: CREDENTIAL_NAME,
          },
          challenge: uncheckedChallenge(),
          pubKeyCredParams: ACCEPTED_ALGORITHMS.map((alg) => ({
            type: "public-key",
            alg,
          })),
          attestation: "none",
          authenticatorSelection: {
            userVerification: "required",
            residentKey: "discouraged",
          },
          // Windows Hello and some passkey managers need an evaluation input at creation.
          extensions: { prf: { eval: { first: prfSalt } } },
        },
      })
    );

    const credentialId = new Uint8Array(created.rawId);
    try {
      prfOutputBytes(created)?.fill(0);
      const response = created.response as AuthenticatorAttestationResponse;
      const backupEligible = readBackupEligible(response.getAuthenticatorData());
      const request = {
        credentialId: Array.from(credentialId),
        transports: response.getTransports(),
        prfSalt: Array.from(prfSalt),
      };
      // Prove the same assertion used on the lock screen can recover the secret.
      const prfOutput = await this.assert(request);
      return { factor: { ...request, backupEligible }, prfOutput };
    } catch (error) {
      await signalUnused(credentialId);
      throw new CeremonyError(
        error instanceof CeremonyError ? error.failure : "no_output",
        true
      );
    }
  },

  async discard(credentialId: number[]): Promise<void> {
    await signalUnused(Uint8Array.from(credentialId));
  },

  async assert(request): Promise<SecretBytes> {
    const assertion = await publicKeyCredential(() =>
      navigator.credentials.get({
        publicKey: {
          challenge: uncheckedChallenge(),
          allowCredentials: [
            {
              type: "public-key",
              id: Uint8Array.from(request.credentialId),
              transports: request.transports as AuthenticatorTransport[],
            },
          ],
          userVerification: "required",
          extensions: { prf: { eval: { first: Uint8Array.from(request.prfSalt) } } },
        },
      })
    );
    return takePrfOutput(assertion);
  },
};
