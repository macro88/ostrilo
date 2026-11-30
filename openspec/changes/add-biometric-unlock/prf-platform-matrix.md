# PRF platform matrix

Measurements for task group 1, taken with the harness in `spike/` (extension
identifier `dekpcojmghilnlhgbjhcmlmjhhlchbpl`, RP ID omitted, so the relying
party is the extension origin) or the production extension where noted. Rows marked *pending* have not been
run, and no verdict against the kill criterion is recorded until they have.

## Authenticators

| Row | Date | Browser | Result | `prf.enabled` at create | 32 bytes at get | Stable across gets | UV=discouraged | Backup eligible / state | Algorithm |
|---|---|---|---|---|---|---|---|---|---|
| macOS 26.6.2, Apple Passwords (iCloud Keychain) | 2026-11-21 | Chrome 158 | Works | true | yes | yes | Same output, but `userVerified: true` — the authenticator verified anyway | true / true | ES256 (RS256 also offered) |
| macOS 26.6.2, 1Password as passkey provider | 2026-11-21 | Chrome 158 | **Refused**: "Unable to save passkey" for `chrome-extension://…` | — | — | — | — | — | — |
| macOS, Google Password Manager | | | *pending* | | | | | | |
| macOS, no provider configured | | | *pending* | | | | | | |
| Windows 11 26H2, Windows Hello | 2026-11-30 | Chrome for Testing 153 on Windows | Enrolled and unlocked in the production extension | unmeasured | yes | yes, opened the same vault after locking | *pending* | false / unmeasured | unmeasured |
| Linux, Google Password Manager | | | *pending* | | | | | | |
| ChromeOS | | | *pending* | | | | | | |
| CTAP2 security key | | | *pending* | | | | | | |

Notes on the Apple Passwords row:

- This run requested `prf: {}` at creation and received its first PRF output
  from the follow-up assertion.
- The credential is a synced passkey. Transports were `["hybrid", "internal"]`.
- Assertions took 5.1–5.6 s wall clock including the Touch ID prompt, from a
  foreground options tab. This is not the task 1.5 timing, which measures the
  whole daily flow against typing the password.
- Whether a verification prompt was shown for the UV=discouraged assertion was
  not noted; the flag says verification happened.

Notes on the 1Password row:

- The failure is in the provider, after the user picks it. The user is not
  returned to Chrome's chooser; `create()` has to be started again.
- Design consequence: a third-party provider can be the first thing a user
  picks and it can refuse the extension origin. Enrolment needs a failure state
  that names the providers known to work.

## The extension itself

On 2026-11-25 the production build of the extension (pinned identifier
`nhodljdjlljpapclgcjmhajpgodanchk`, loaded unpacked) was enrolled and unlocked
with Apple Passwords and Touch ID on macOS 26.6.2, Chrome 158: Turn on in
Settings, lock, `Unlock with your device`. Reported working by the owner; no
log was captured. 1Password still refused to save the passkey, now for the
published identifier, so the refusal does not depend on which identifier the
extension has.

On 2026-11-30 the owner reported that 1Password **saved** the Ostrilo passkey
on Windows, but enrolment ended without a usable PRF output. Windows Hello
was not the selected provider. A separate read-only check on this PC found
Windows 11 26H2 build 26300.9457, Chrome 158 and Windows WebAuthn API v9 with
a user-verifying platform authenticator available.

With the revised request, the native Windows save dialog offered a phone or
tablet and a security key. Local passkey saving was off for the signed-in
Windows user. To make Windows Hello available in that dialog, turn on
**Save passkeys to this Windows device** in Windows Settings → Accounts →
Passkeys → Advanced options. [Microsoft's passkey settings guide](https://support.microsoft.com/en-us/accounts-billing/security/manage-your-saved-passkeys)

After the owner enabled local saving, the Windows device appeared in the
chooser. In Chrome for Testing 153.0.8010.12, the owner confirmed the native
prompts for a disposable vault using the production extension ID. Security
reported an enrolled, non-backup-eligible credential. After locking, the
lock-screen button opened the unlock window and the background reported
`isLocked: false` and `authFactor: "biometric"`. Both assertions requested
user verification. The separate UV-discouraged measurement is still pending.

The extension and spike send `prf.eval.first` at creation and use the same salt
in the follow-up assertion. [Bitwarden's Windows Hello change](https://github.com/bitwarden/clients/pull/21998)
documents the provider compatibility reason for supplying a creation input.

## Hosts

| Host | Starts | Completes |
|---|---|---|
| Foreground options tab | yes | yes (Apple Passwords on macOS and Windows Hello on Windows) |
| `windows.create` window (`type: "popup"`) | yes | yes (Apple Passwords on macOS, 5.6 s including Touch ID, and Windows Hello on Windows) |
| Background options tab | *pending* | |
| Action popup | yes | yes (Apple Passwords, macOS 26.6.2, Chrome 158, 2026-11-25; popup stayed open through Touch ID, same 32 bytes, 5.2 s). Not yet known for Windows Hello or Google Password Manager, whose prompts may take focus and close the popup |
| Side panel | yes | yes (Apple Passwords, macOS 26.6.2, Chrome 158, 2026-11-25; same 32 bytes, 5.1 s). The third-party report of side-panel prompts hanging did not reproduce here |

## Deleted credential

| Class | Date | What the user sees | What the page sees |
|---|---|---|---|
| Apple Passwords, macOS 26.6.2, Chrome 158 | 2026-11-25 | Chrome's "Use your phone or tablet" QR prompt, because the credential's transports include `hybrid` | `NotAllowedError` after the prompt is dismissed (8.4 s and 10.8 s); identical to a cancelled Touch ID prompt |

A deleted credential cannot be told apart from a cancel. See `design.md` Open
Questions for the consequence. Other classes *pending*.

## Verdict

**Proceed, with Windows unmeasured** (2026-11-25).

Against the kill criterion in `proposal.md`:

- The only macOS authenticator measured is a synced passkey provider, the
  expected result. The change ships with the synced-credential disclosure
  leading the enable-time copy.
- No measured class returns the enrolled output without user verification.
- The options tab hosts enrolment and a created window hosts unlock.

**Windows follow-up (2026-11-30).** Native enrolment and unlock passed with
local passkey saving enabled. The release criterion still requires measuring
the UV-discouraged case before announcing general Windows support.

The popup and side panel also hosted the ceremony on macOS. Moving unlock out
of the created window and into the popup is a possible later simplification,
and needs the Windows popup result first.
