# Ostrilo Roadmap

What Ostrilo is working toward, and how far the code has got. For what the current
release ships, the README and `CHANGELOG.md` are the authority.

**Status as of 2026-11-03 (0.10.0).** ✅ means the row's purpose is met and verified in
the code. 🔄 means a real slice ships and something specific is missing. Both say what.

| Symbol | Meaning |
|--------|---------|
| ✅ | Done |
| 🔄 | Partly done |
| ⬜ | Not started |
| ❌ | Out of scope or removed |

Priority is MoSCoW: **M**ust, **S**hould, **C**ould, **W**on't.

## Summary

| Priority | Total | ✅ | 🔄 | ⬜ | ❌ |
|----------|-------|----|----|----|----|
| Must     | 29 | 19 | 7 | 3 | 0 |
| Should   | 59 | 7 | 11 | 37 | 4 |
| Could    | 31 | 0 | 0 | 29 | 2 |
| Won't    | 1 | 0 | 0 | 0 | 1 |
| **Total**| **120** | **26** | **18** | **69** | **7** |

## What ships today

- **Signer:** NIP-07 `getPublicKey` and `signEvent`, HTTPS-only, with signing and key
  operations confined to the background.
- **Vault:** Argon2id-encrypted keys, multiple identities, import, encrypted backup at
  onboarding or later from Settings, a password-only Quick start, and master-password
  change.
- **Approvals:** a managed approval window and queue, three trust levels, protected kinds
  that always prompt, remembered per-site rules with an auto-sign budget, per-key
  identity-disclosure consent.
- **Session lock:** fail-closed lock with a sliding 1-60 minute auto-lock, a countdown
  and a lock screen that says why it locked. The background stays alive while the vault
  is unlocked, so the setting is honoured.
- **Profiles and relays:** kind:0 fetch, edit and publish; relay settings; untrusted relay
  data validated at the boundary.
- **Activity log:** persistent, filterable, exportable, with the reason for each refusal.
- **Settings:** device-local, in an options page with light, dark and system themes.
- **Provider API:** `window.nostr.getPublicKey`, `signEvent` and a frozen `capabilities`,
  under the policy in `docs/api-versioning.md`.
- **Quality gates:** typecheck, lint, coverage thresholds, both builds with manifest and
  bundle assertions, dependency audit, secret scan, Playwright journeys, aislop.
  The Playwright suite, which includes an axe accessibility scan, is not a required
  check: it runs nightly, on pushes to main, on demand and on pull requests labelled
  `run-e2e`.
  See `docs/ci-verification.md`.

## Known issues

Defects in shipped code. Each belongs to the row named.

| Issue | Row |
|-------|-----|
| A remembered per-kind signing rule, high trust and a session grant are not tied to a key. After a key switch, a site trusted under key A signs as key B without asking. | SEC-028 |

---

## 1. Security and Privacy

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| SEC-001 | Memory zeroization | M | ✅ | Key bytes and derived keys are wiped in `finally` blocks, verified by reading the buffers back. Strings and `CryptoKey`s can't be wiped from JavaScript. Passwords in React state are SEC-003. |
| SEC-002 | Hardware key storage (WebAuthn) | S | ⬜ | Keys on a YubiKey, Ledger or similar. |
| SEC-003 | Secure UI isolation | M | 🔄 | The revealed key lives in a ref, passwords clear on every exit, secret inputs opt out of autofill. Left: dedicated `keyflow.html` and `welcome.html` documents, so onboarding and unlock stop sharing a realm with the main app. |
| SEC-004 | CSP enforcement in CI | M | ✅ | Manifest CSP and bundle hygiene (no source maps, no `console`) asserted against fresh Chrome and Firefox builds. |
| SEC-005 | Secret scanning in CI | M | ✅ | gitleaks on every PR and push. |
| SEC-006 | Rate limiting | S | 🔄 | Approval queue: 10 per minute and 5 pending per origin, 20 globally. `getPublicKey`: 6 per minute. Auto-signed requests: 60 per origin per minute; beyond that the request goes to the approval window like an unremembered one, and is never refused for the budget. The enqueue and disclosure windows and the auto-sign budget persist in `storage.session`. Left: make limits configurable. |
| SEC-007 | Phishing blocklist | S | ⬜ | Warn before signing on known-bad domains. Needs a list-source decision: a remote feed is a network contact `PRIVACY.md` does not describe, and a bundled list goes stale. |
| SEC-008 | Risk analysis in approvals | M | 🔄 | Display integrity ships: full origin, non-HTTPS chip, byte lengths, hidden characters escaped, protected-kind notice. Left: zap amounts, DM content, relay-list changes, a risk score. |
| SEC-009 | Biometric unlock | S | 🔄 | Device unlock through a passkey's WebAuthn PRF output, Chromium only. It wraps the same vault key the password derives. The password is required after a restart, every 30 days and for anything that reveals or changes a key. Enrolment and unlock have been exercised with Apple Passwords and Touch ID on macOS and Windows Hello on Windows 11 with local passkey saving enabled. Windows verification-policy checks, Google Password Manager and security keys remain pending in the [PRF platform matrix](../openspec/changes/add-biometric-unlock/prf-platform-matrix.md). |
| SEC-010 | Multi-factor authentication | S | ⬜ | For key export, settings changes and large zaps. |
| SEC-011 | Backup and recovery | M | 🔄 | Encrypted backup file (Argon2id + AES-GCM, separate passphrase) at first-key onboarding, restored on import. Settings backs up any key behind the master password, and tracks per-key backup status. Left: optional remote target. |
| SEC-012 | Gradual session lock | S | 🔄 | Flat fail-closed lock with a sliding 1-60 minute deadline, presence-gated postponement and a countdown. The lock screen names the cause (you locked it, inactivity, the browser or the background restarting, an update, an unreadable state, a clock that moved backwards). Left: an intermediate tier that stops auto-signing before asking for the password. |
| SEC-013 | Tamper-evident audit log | S | ⬜ | The activity log is user-facing, with no hash chain and no lock, unlock or settings events. |
| SEC-014 | Erase all data | M | ⬜ | An in-app action that deletes every key, setting, permission and log after re-authentication. It must clear every storage item, including `keyBackupStatus` and `profileAvatar`. Erasure at uninstall is impossible: extensions cannot run code at uninstall. |
| SEC-015 | Argon2id key derivation | M | ✅ | Tunable parameters; KDF costs bounded above and below on stored and imported data. |
| SEC-016 | Sandboxed crypto | S | ⬜ | Crypto in a worker or separate context. |
| SEC-017 | Supply-chain verification | M | 🔄 | Frozen lockfile, release-age and no-downgrade policy, audit blocking on high and critical, SHA-pinned actions, Renovate. Left: reproducible-build check and published digests. |
| SEC-018 | Deterministic-signature detection | S | ❌ | Signing always uses fresh randomness and a page cannot request otherwise, so there is nothing to detect. |
| SEC-019 | RPC privilege separation | M | ✅ | Page-reachable and UI-only namespaces, requests bound to the browser-attested sender origin, no payload logging, no passwordless key export. |
| SEC-020 | Relay input validation | M | ✅ | Frames size-bounded and schema-checked; event ID and signature verified; `wss://` only; bounded reconnects. |
| SEC-021 | Remote media and egress policy | M | ✅ | `https:` allowlist; extension pages never load relay-chosen images. The one exception is the Profile page loading the user's own picture once, on a save or Refresh picture, to make the local copy the header shows. |
| SEC-022 | Consent scope and trust allowlists | M | ✅ | Trust levels are allowlists, not denylists. Kinds 1, 5, 9734, 22242 and 27235 always prompt. |
| SEC-023 | Bounded session grants | M | ✅ | Every session grant has an absolute expiry. |
| SEC-024 | Identity-disclosure consent | M | ✅ | `getPublicKey` needs per-origin consent that is remembered, revocable and logged. Residual: a third-party script inside a consented page inherits the grant. |
| SEC-025 | Contact-list replacement guard | S | ⬜ | Confirm before a kind 3 wipes most of the user's follows. |
| SEC-026 | Per-key consent scope | S | ✅ | A `getPublicKey` allow binds to the key it was granted for; after a key switch the site is asked again, and switching back needs no prompt. A refusal stays per site. Settings → Permissions names each grant's identity and revokes it alone; existing allows were bound to the key selected at the upgrade. Residual: signing grants are not key-bound (SEC-028). |
| SEC-027 | Encrypted activity log | S | ⬜ | Entries keep 100 characters of signed content in plaintext. |
| SEC-028 | Per-key signing scope | S | ⬜ | Remembered per-kind rules, high trust and session grants apply to every key; bind them to the key selected when they were granted, as SEC-026 does for `getPublicKey`. |

## 2. Protocol Support

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| PROTO-001 | NIP-04 DMs | W | ❌ | Deliberately not added: unauthenticated AES-CBC. NIP-44 is the path. |
| PROTO-002 | NIP-44 encryption | M | ⬜ | Behind its own per-origin decrypt permission. Build the scheme list crypto-agile so PROTO-017 can add a post-quantum scheme without breaking the API. |
| PROTO-003 | NIP-46 remote signing | C | ⬜ | |
| PROTO-004 | NIP-26 delegation | C | ⬜ | |
| PROTO-005 | NIP-59 gift wrap | S | ⬜ | |
| PROTO-006 | NIP-51 lists | S | ⬜ | |
| PROTO-007 | NIP-57 zaps | S | ⬜ | Kind 9734 always prompts, but nothing validates amounts or recipients. |
| PROTO-008 | NIP-42 relay auth | S | ⬜ | The relay adapter drops `AUTH` challenges. |
| PROTO-009 | NIP-65 relay lists | S | ✅ | Per-key public relay lists and discovery relays implemented for the next release. Approval-screen diffs remain under SEC-008. |
| PROTO-010 | NIP-98 HTTP auth | C | ⬜ | Kind 27235 always prompts, nothing more. |
| PROTO-011 | NIP-05 verification | S | ⬜ | Needs a reviewed widening of the CSP `connect-src`. |
| PROTO-012 | NIP-13 proof of work | C | ⬜ | |
| PROTO-013 | NIP-25 reactions | M | ✅ | Sign through generic event signing. |
| PROTO-014 | NIP-28 public chat | C | ⬜ | |
| PROTO-015 | NIP-72 communities | C | ⬜ | |
| PROTO-016 | NIP-90 DVMs | C | ⬜ | |
| PROTO-017 | Post-quantum hybrid encryption | S | ⬜ | ML-KEM combined with ECDH. Blocked on an interoperable specification. |

## 3. User Experience

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| UX-001 | Persistent activity log | M | ✅ | Time, origin, kind, 100-character preview, result, key and the reason for a refusal. Retention 10-500 (default 50), pagination. The origin filter lists every stored origin and the kind filter reaches kinds 5, 22242 and 27235. The preview escapes hidden and direction-control characters, and a site that floods the log with rate-limited requests is recorded once per window. More filters are UX-006. |
| UX-002 | Profile fetch and display | S | ✅ | kind:0 fetch, one-hour cache, name, about and website, edit and publish. The picture shows as a URL and is loaded only once, on an explicit save or Refresh picture, to make the local copy the header shows (SEC-021). The picture and the banner can be uploaded to a Blossom server from the editor: three curated hosts, none selected by default, a confirmation that names what the host sees on every upload, and still images re-encoded on the device to drop embedded metadata. |
| UX-003 | Smart event preview | M | 🔄 | A consequence sentence for 13 kinds, trust and non-HTTPS chips, raw content, tags and JSON. Left: summaries parsed from the event (reply and zap targets, DM recipient, list diffs). |
| UX-004 | One-click common actions | S | 🔄 | Copy public key and QR on Home, links to Keys, Relays, Permissions, Profile and Activity, Add Key in the header. Left: external profile link, export, keyboard shortcuts. |
| UX-005 | Contextual help | S | 🔄 | Inline copy for trust levels, protected kinds and remember scope. Left: tooltips, help for event kinds, learn-more links. |
| UX-006 | Activity search and filters | S | 🔄 | Combinable origin and kind filters; the origin list is read from the whole stored log. Left: a kind list read from the log the same way (the kind filter offers common and protected kinds, so a kind such as 30023 that appears only in the log cannot be chosen), full-text search, date and result filters, saved presets. |
| UX-007 | Theme customization | S | 🔄 | Light, dark and system. Left: more themes (including high-contrast), colour picker, font size. |
| UX-008 | Onboarding tutorial | S | 🔄 | Setup wizard: create or import, password, verified backup; or Quick start, which takes a password and one key and leaves the backup for a Home reminder. Left: a concepts tutorial and dismissible tips. |
| UX-009 | Bulk permission management | S | ⬜ | |
| UX-010 | Notifications | S | ⬜ | With a Do Not Disturb mode. |
| UX-011 | Accessibility (WCAG 2.1 AA) | M | 🔄 | Keyboard and ARIA coverage on key management and Radix controls, AA token contrast, labelled and keyboard-operable sliders, and an axe scan over 40 surfaces in both themes that fails the e2e run (nightly, on main, and on pull requests labelled `run-e2e`) on a serious or critical finding. Left: the side panel layout is not scanned, axe finds only part of WCAG 2.1 AA, and there has been no manual screen-reader pass. |
| UX-012 | Mobile UI | S | ⬜ | |
| UX-013 | Activity export | S | 🔄 | JSON export from the Activity Log settings, which reads the whole log in pages of 100. Left: CSV. |
| UX-014 | Internationalization | C | ⬜ | |
| UX-015 | Automatic dark/light switching | S | ✅ | Follows the system preference live across all surfaces. Time-of-day and scheduled switching were dropped from the row. |
| UX-016 | Compact view | C | ⬜ | |
| UX-017 | Drag-and-drop key import | S | ⬜ | |
| UX-018 | Durable per-site permissions | M | ✅ | Remembered allow and deny rules save per origin and kind, auto-sign unprotected requests, can be revoked in Settings. |

## 4. Developer Experience

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| DEV-001 | Standard error codes | M | ✅ | Canonical codes with JSON-RPC numeric mapping inside the extension. A page receives only a canonical code, and `docs/rpc-error-codes.md` is checked against the code by a test that also fails on hard-coded error strings. |
| DEV-002 | TypeScript definitions package | M | ⬜ | `window.nostr` types for dApps. |
| DEV-003 | Developer console | S | ⬜ | |
| DEV-004 | Test mode with mock signatures | S | ⬜ | |
| DEV-005 | Integration testing helpers | S | ⬜ | |
| DEV-006 | API documentation | M | 🔄 | Markdown docs for the NIP-07 API, error codes and local HTTPS development. Left: a docs site, framework snippets, migration guides, and fixing the stale dApp docs. |
| DEV-007 | Framework SDKs | S | ⬜ | |
| DEV-008 | Webhooks for local development | C | ⬜ | |
| DEV-009 | Browser DevTools panel | C | ⬜ | |
| DEV-010 | API versioning and deprecation policy | M | ✅ | `docs/api-versioning.md`: what is public API, how release numbers map to it, the deprecation period, and the `BREAKING (API)` and `BREAKING (RPC)` marks. |
| DEV-011 | Performance profiling tools | C | ⬜ | |
| DEV-012 | Batch signing | S | ❌ | Conflicts with the deliberate removal of bulk approve. |
| DEV-013 | Capability detection API | M | ✅ | A frozen `window.nostr.capabilities` lists the implemented methods from the same constant the provider and the content script's relay allowlist use. It carries no version, on purpose. |

## 5. Performance and Reliability

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| PERF-001 | Signing latency target | S | ⬜ | ≤5ms P50 with CI benchmarks. |
| PERF-002 | Code splitting | S | ⬜ | No route loads on demand. |
| PERF-003 | Background bundle size | M | ✅ | 74 KB gzipped against a 150 KB target. A CI size gate is PERF-009. |
| PERF-004 | Memory-leak detection in CI | S | ⬜ | Should until it has a measurable target. |
| PERF-005 | Efficient storage access | S | 🔄 | A 5-second settings cache in the UI client, debounced docked-panel writes, parallel policy reads. Left: a background settings cache and stop rewriting the whole `appSettings` object on every change. |
| PERF-006 | Relay connection reuse | S | ✅ | One shared `RelayManager`; sockets are reused and reconnect with jittered backoff, and a settings write that does not touch the relay list leaves them open. |
| PERF-007 | Signature caching | S | ⬜ | |
| PERF-008 | Service-worker lifecycle | M | ✅ | Lock state and grants in `storage.session`, the lock deadline in `chrome.alarms`, the unlock throttle in `storage.local`. Rate-limit windows in `storage.session`, so an evicted worker does not reset them. A request waiting for approval when the worker ends gets `approval_failed` from the content script, not a hang. Key material is deliberately gone after eviction, so the vault re-locks rather than staying open, and the lock screen says the background was restarted. While unlocked, a bounded keepalive keeps the worker running until the auto-lock deadline, so a long auto-lock setting is not cut short by the browser. The original wording asked for the opposite of keeping keys across eviction. |
| PERF-009 | Bundle analysis and size gate | S | ⬜ | Include a gzip gate on `background.js` and size trends. |
| PERF-010 | Startup time | S | ⬜ | Should until it has a measurable target. |
| PERF-011 | Policy evaluation caching | S | ⬜ | |

## 6. Sync

Settings are device-local on purpose: a grant approved under one browser's password
must not apply to another browser without it. Sync waits for a mechanism that
authenticates its author.

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| SYNC-001 | Device-local settings | S | ✅ | Everything lives in extension local storage, and a synced value has no effect. A test fails on any use of synced storage. |
| SYNC-002 | Encrypted cloud key backup | C | ⬜ | |
| SYNC-003 | QR key transfer | S | ⬜ | |
| SYNC-004 | Seed-phrase restore (BIP-39) | C | ⬜ | Changes key generation, not backup. |
| SYNC-005 | Settings sync via Nostr events | C | ⬜ | |
| SYNC-006 | Conflict resolution | S | ❌ | Moot: nothing syncs. |

## 7. Privacy Features

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| PRIV-001 | Anonymous signing with ephemeral keys | C | ⬜ | |
| PRIV-002 | Tor and I2P relays | C | ⬜ | |
| PRIV-003 | Metadata minimization mode | S | ⬜ | |
| PRIV-004 | Origin cloaking | C | ⬜ | |
| PRIV-005 | Local-only mode | S | ⬜ | |
| PRIV-006 | Decoy traffic | C | ⬜ | |

## 8. Key Management

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| KEYMGMT-001 | Key rotation and migration | S | ⬜ | |
| KEYMGMT-002 | HD keys | C | ⬜ | |
| KEYMGMT-003 | Sub-keys | C | ⬜ | |
| KEYMGMT-004 | Compromise and revocation flow | S | ⬜ | |
| KEYMGMT-005 | Emergency access | C | ⬜ | |
| KEYMGMT-006 | Key strength indicator | S | ⬜ | |
| KEYMGMT-007 | Master password change | M | ✅ | Settings → Security. Throttled like unlock; re-wraps every key through a journal that recovers from an interrupted change. |
| KEYMGMT-008 | Standard import and export formats | S | 🔄 | nsec, hex and `0x` hex import; encrypted backup export and import inside onboarding, and encrypted backup of any key from Settings. Left: hex export, NIP-49. |
| KEYMGMT-009 | NIP-49 `ncryptsec` import | S | ⬜ | Needs scrypt and XChaCha20-Poly1305 behind crypto ports. |

## 9. Social and Discovery

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| SOCIAL-001 | Contact list management | C | ⬜ | |
| SOCIAL-002 | Relay recommendations | C | ⬜ | |
| SOCIAL-003 | Identity verification status | S | ⬜ | |
| SOCIAL-004 | Web of trust | C | ⬜ | |
| SOCIAL-005 | Notification preferences | C | ⬜ | |
| SOCIAL-006 | Profile QR code | S | ✅ | A QR of the `npub` on Home and the profile. A `nostr:nprofile` QR with relay hints would be a refinement. |
| SOCIAL-007 | Activity feed | C | ⬜ | |

## 10. Monitoring

| ID | Title | Pri | Status | Notes |
|----|-------|-----|--------|-------|
| MON-001 | Privacy-preserving telemetry | C | ❌ | `PRIVACY.md` promises no analytics, telemetry or crash reports. |
| MON-002 | Error reporting | S | ❌ | `PRIVACY.md` promises no analytics, telemetry or crash reports. |
| MON-003 | Performance monitoring | C | ❌ | `PRIVACY.md` promises no analytics, telemetry or crash reports. |
| MON-004 | Public health dashboard | C | ⬜ | |
| MON-005 | A/B testing | C | ⬜ | |

## Out of scope

Built-in wallet, a full Nostr client, relay hosting, centralized authentication,
blockchain integration beyond Nostr, AI content generation, media hosting, and
commerce features.
