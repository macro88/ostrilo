import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CeremonyError } from "@/application/ports/webauthn";
import { BrowserWebAuthnCeremony } from "@/infrastructure/webauthn/webauthn-ceremony.adapter";

/**
 * The ceremony adapter against a stand-in for the browser's WebAuthn API.
 *
 * This proves the shape of what the adapter asks for and what it accepts back.
 * It proves nothing about a real authenticator or a real passkey provider;
 * `openspec/changes/add-biometric-unlock/prf-platform-matrix.md` is where
 * those are measured.
 */

const SALT = new Uint8Array(32).fill(7);
const CREDENTIAL_ID = Uint8Array.from([1, 2, 3, 4]);
const FLAG_UP_UV = 0x05;
const FLAG_BACKUP_ELIGIBLE = 0x08;

class FakePublicKeyCredential {
  static isUserVerifyingPlatformAuthenticatorAvailable = vi.fn(async () => true);
  static getClientCapabilities = vi.fn(
    async (): Promise<Record<string, boolean>> => ({ "extension:prf": true })
  );
  static signalUnknownCredential = vi.fn(async () => undefined);

  rawId = CREDENTIAL_ID.buffer;
  constructor(
    readonly response: unknown,
    private extensionResults: unknown
  ) {}
  getClientExtensionResults() {
    return this.extensionResults;
  }
}

function authenticatorData(flags: number, length = 37): ArrayBuffer {
  const data = new Uint8Array(length);
  if (length > 32) data[32] = flags;
  return data.buffer;
}

function created({
  flags = FLAG_UP_UV | FLAG_BACKUP_ELIGIBLE,
  dataLength = 37,
  first,
}: { flags?: number; dataLength?: number; first?: ArrayBuffer | number[] } = {}) {
  return new FakePublicKeyCredential(
    {
      getTransports: () => ["internal", "hybrid"],
      getAuthenticatorData: () => authenticatorData(flags, dataLength),
    },
    { prf: { enabled: true, ...(first && { results: { first } }) } }
  );
}

function asserted(output: unknown) {
  return new FakePublicKeyCredential(
    {},
    output ? { prf: { results: { first: output } } } : {}
  );
}

const prfBuffer = (length = 32) => new Uint8Array(length).fill(0x5a).buffer;

let create: ReturnType<typeof vi.fn>;
let get: ReturnType<typeof vi.fn>;

beforeEach(() => {
  create = vi.fn(async () => created());
  get = vi.fn(async () => asserted(prfBuffer()));
  vi.stubGlobal("PublicKeyCredential", FakePublicKeyCredential);
  vi.stubGlobal("navigator", { credentials: { create, get } });
  vi.stubGlobal("location", { origin: "chrome-extension://abc" });
  FakePublicKeyCredential.signalUnknownCredential.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WebAuthn ceremony adapter", () => {
  describe("enrolment", () => {
    it("enrols a synced credential that returns its first PRF output at assertion", async () => {
      const { factor, prfOutput } = await BrowserWebAuthnCeremony.enroll(SALT);

      expect(create).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledTimes(1);
      expect(factor).toEqual({
        credentialId: [1, 2, 3, 4],
        transports: ["internal", "hybrid"],
        prfSalt: Array.from(SALT),
        backupEligible: true,
      });
      expect(Array.from(prfOutput)).toEqual(new Array(32).fill(0x5a));
    });

    it("asks for user verification, no attestation, and no relying-party id", async () => {
      await BrowserWebAuthnCeremony.enroll(SALT);
      const { publicKey } = create.mock.calls[0][0];

      expect(publicKey.rp).toEqual({ name: "Ostrilo" });
      expect(publicKey.attestation).toBe("none");
      expect(publicKey.authenticatorSelection).toEqual({
        userVerification: "required",
        residentKey: "discouraged",
      });
      expect(publicKey.pubKeyCredParams.map((p: { alg: number }) => p.alg)).toEqual([-7, -257]);
      expect(publicKey.extensions).toEqual({ prf: { eval: { first: SALT } } });

      const assertion = get.mock.calls[0][0].publicKey;
      expect(assertion).not.toHaveProperty("rpId");
      expect(assertion.userVerification).toBe("required");
      expect(assertion.allowCredentials).toEqual([
        { type: "public-key", id: CREDENTIAL_ID, transports: ["internal", "hybrid"] },
      ]);
      expect(Array.from(assertion.extensions.prf.eval.first)).toEqual(Array.from(SALT));
    });

    it("reads the backup-eligible bit from the flags byte", async () => {
      create.mockResolvedValueOnce(created({ flags: FLAG_UP_UV }));
      const { factor } = await BrowserWebAuthnCeremony.enroll(SALT);
      expect(factor.backupEligible).toBe(false);
    });

    it.each([
      { result: "prf.enabled alone", first: undefined },
      { result: "32 bytes at creation", first: prfBuffer() },
    ])("requires assertion output even with $result", async ({ first }) => {
      create.mockResolvedValueOnce(created({ first }));
      get.mockResolvedValueOnce(asserted(undefined));

      const failure = await BrowserWebAuthnCeremony.enroll(SALT).catch((e) => e);

      expect(failure).toBeInstanceOf(CeremonyError);
      expect(failure).toMatchObject({ failure: "no_output", entryMayRemain: true });
      expect(FakePublicKeyCredential.signalUnknownCredential).toHaveBeenCalledWith({
        rpId: "chrome-extension://abc",
        credentialId: "AQIDBA",
      });
    });

    it("uses the assertion output for enrolment even when creation returns bytes", async () => {
      const fromCreation = new Uint8Array(32).fill(0x33);
      create.mockResolvedValueOnce(created({ first: fromCreation.buffer }));

      const { factor, prfOutput } = await BrowserWebAuthnCeremony.enroll(SALT);
      expect(get).toHaveBeenCalledTimes(1);
      expect(prfOutput).toEqual(new Uint8Array(32).fill(0x5a));
      expect(fromCreation).toEqual(new Uint8Array(32));

      const unlockOutput = await BrowserWebAuthnCeremony.assert(factor);
      expect(unlockOutput).toEqual(prfOutput);
      expect(get).toHaveBeenCalledTimes(2);
    });

    it("accepts byte arrays from a passkey provider and clears both originals", async () => {
      const fromCreation = Array<number>(32).fill(0x33);
      const fromAssertion = Array<number>(32).fill(0x5a);
      create.mockResolvedValueOnce(created({ first: fromCreation }));
      get.mockResolvedValueOnce(asserted(fromAssertion));

      const { prfOutput } = await BrowserWebAuthnCeremony.enroll(SALT);

      expect(prfOutput).toEqual(new Uint8Array(32).fill(0x5a));
      expect(fromCreation).toEqual(Array<number>(32).fill(0));
      expect(fromAssertion).toEqual(Array<number>(32).fill(0));
    });

    it("refuses an assertion output that is not exactly 32 bytes", async () => {
      get.mockResolvedValueOnce(asserted(prfBuffer(31)));
      await expect(BrowserWebAuthnCeremony.enroll(SALT)).rejects.toMatchObject({
        failure: "no_output",
      });
    });

    it("refuses authenticator data too short to hold the flags byte", async () => {
      create.mockResolvedValueOnce(created({ flags: FLAG_UP_UV, dataLength: 32 }));
      await expect(BrowserWebAuthnCeremony.enroll(SALT)).rejects.toMatchObject({
        failure: "no_output",
        entryMayRemain: true,
      });
      expect(get).not.toHaveBeenCalled();
    });

    it("reports a refused creation as cancelled, with nothing left behind", async () => {
      create.mockRejectedValueOnce(new DOMException("nope", "NotAllowedError"));
      await expect(BrowserWebAuthnCeremony.enroll(SALT)).rejects.toMatchObject({
        failure: "cancelled",
        entryMayRemain: false,
      });
      expect(get).not.toHaveBeenCalled();
    });

    it("clears the creation output and reports a remaining entry when the assertion is cancelled", async () => {
      const fromCreation = new Uint8Array(prfBuffer());
      create.mockResolvedValueOnce(created({ first: fromCreation.buffer }));
      get.mockRejectedValueOnce(new DOMException("nope", "NotAllowedError"));
      await expect(BrowserWebAuthnCeremony.enroll(SALT)).rejects.toMatchObject({
        failure: "cancelled",
        entryMayRemain: true,
      });
      expect(fromCreation).toEqual(new Uint8Array(32));
    });
  });

  describe("assertion", () => {
    const request = {
      credentialId: [1, 2, 3, 4],
      transports: ["internal"],
      prfSalt: Array.from(SALT),
    };

    it("returns an owned copy and clears the buffer the browser returned", async () => {
      const fromBrowser = prfBuffer();
      get.mockResolvedValueOnce(asserted(fromBrowser));

      const output = await BrowserWebAuthnCeremony.assert(request);

      expect(Array.from(output)).toEqual(new Array(32).fill(0x5a));
      expect(output.buffer).not.toBe(fromBrowser);
      expect(new Uint8Array(fromBrowser).every((b) => b === 0)).toBe(true);
    });

    it.each([
      { name: "a sparse array", value: Array(32) },
      { name: "an out-of-range byte", value: [...Array(31).fill(1), 256] },
      { name: "a negative byte", value: [...Array(31).fill(1), -1] },
      { name: "a fractional byte", value: [...Array(31).fill(1), 0.5] },
      { name: "a nonnumeric byte", value: [...Array(31).fill(1), "7"] },
      { name: "a short array", value: Array(31).fill(1) },
      { name: "an array-like object", value: { length: 32 } },
      { name: "a number", value: 32 },
    ])("rejects $name as PRF output", async ({ value }) => {
      get.mockResolvedValueOnce(asserted(value));
      await expect(BrowserWebAuthnCeremony.assert(request)).rejects.toMatchObject({
        failure: "no_output",
      });
    });

    it("reports a dismissed prompt as cancelled", async () => {
      get.mockRejectedValueOnce(new DOMException("nope", "NotAllowedError"));
      await expect(BrowserWebAuthnCeremony.assert(request)).rejects.toMatchObject({
        failure: "cancelled",
      });
    });

    it("reports a null result as cancelled", async () => {
      get.mockResolvedValueOnce(null);
      await expect(BrowserWebAuthnCeremony.assert(request)).rejects.toMatchObject({
        failure: "cancelled",
      });
    });
  });

  describe("capability probe", () => {
    it("is true when the browser reports PRF support", async () => {
      expect(await BrowserWebAuthnCeremony.probe()).toBe(true);
    });

    it("is false when the browser reports no PRF support", async () => {
      FakePublicKeyCredential.getClientCapabilities.mockResolvedValueOnce({
        "extension:prf": false,
      });
      expect(await BrowserWebAuthnCeremony.probe()).toBe(false);
    });

    it("falls back to the platform authenticator check", async () => {
      FakePublicKeyCredential.getClientCapabilities.mockResolvedValueOnce({});
      FakePublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable.mockResolvedValueOnce(
        false
      );
      expect(await BrowserWebAuthnCeremony.probe()).toBe(false);
    });

    it("is false where WebAuthn does not exist", async () => {
      vi.stubGlobal("PublicKeyCredential", undefined);
      expect(await BrowserWebAuthnCeremony.probe()).toBe(false);
    });

    it("is false when the check itself throws", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      FakePublicKeyCredential.getClientCapabilities.mockRejectedValueOnce(new Error("boom"));
      expect(await BrowserWebAuthnCeremony.probe()).toBe(false);
    });
  });
});
