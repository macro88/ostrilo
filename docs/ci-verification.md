# CI Verification And Supply-Chain Gates

How Ostrilo's automated checks are configured, what blocks a merge, and why.

Established by the OpenSpec change `restore-security-test-assurance`.

## Why this document exists

Before this change, `.github/workflows/` contained exactly one workflow, and it
ran a React code-quality linter. Nothing ran the typechecker, the test suites,
the builds, or a dependency audit. 37 Vitest files and 19 Playwright specs had
no bearing on whether a change could merge, and a test committed red stayed red
without anyone noticing.

## Workflows

| Workflow | File | Trigger | Required |
|---|---|---|---|
| Verify | `verify.yml` | pull request, push to `main` | Yes (see below) |
| E2E | `e2e.yml` | nightly 03:00 UTC, dispatch, push to `main`, PR labelled `run-e2e` | No |
| React Doctor | `react-doctor.yml` | pull request, push to `main` | No |
| aislop | `aislop.yml` | pull request, push to `main` | No |
| Badges | `badges.yml` | push to `main`, dispatch | No |
| Release build | `release.yml` | tag push, rebuild dispatch, or explicit publication dispatch on main | No |

### Verify

Four jobs, none using `continue-on-error`:

- **`verify`** — `pnpm install --frozen-lockfile`, `pnpm run compile`,
  `pnpm run lint`, `pnpm run test:coverage`. One Vitest invocation collects
  `tests/unit`, `tests/integration` and `tests/security`; `vitest.config.ts`
  excludes only `tests/e2e`. It fails below 80% lines, functions and statements
  or 70% branches overall, and below 90% (80% branches) in each of `src/domain`,
  `src/application` and `src/infrastructure`, where keys and the RPC boundary
  live.
- **`build`** — `pnpm run build` and `pnpm run build:firefox`, then the manifest
  and key-handling-bundle assertions against the built output with
  `OSTRILO_REQUIRE_BUILD_OUTPUT=1`.
- **`audit`** — `pnpm audit --audit-level high`.
- **`secrets`** — `gitleaks/gitleaks-action` over the commits the current push or
  pull request introduces. On both of those triggers the action passes
  `--log-opts=--no-merges --first-parent <base>^..<head>`, so the scan covers
  that commit range and not the repository's whole history. `fetch-depth: 0` on
  the checkout is what gives git the ancestry needed to resolve that range; a
  shallow clone cannot. PR commenting is disabled so the workflow keeps its
  read-only token; findings are reported through the job's exit code and run log.
  The job holds `pull-requests: read` in addition to `contents: read`: on a
  pull request the action resolves the commit range through the pulls API
  before scanning, and without that scope it failed with "Resource not
  accessible by integration" on every PR while passing on every push to main.

`--frozen-lockfile` is not only about reproducibility. It also runs the
supply-chain policy declared in `pnpm-workspace.yaml`, so a lockfile containing
a trust-downgraded package fails the build rather than installing quietly.

### E2E is deliberately not required

The Playwright suite builds the extension, starts a fixture HTTP server and
drives a persistent Chromium extension context with `workers: 1` and
`retries: 2` on CI. That is where the real user-flow coverage lives, so it must
run often — but a flaky required check teaches contributors to re-run until
green and eventually to bypass the gate, which recreates false assurance in a
new place.

Promotion criteria: individual specs may become required once they have
demonstrated a stable pass rate across several weeks of nightly runs. Promote
per-spec, not wholesale. The suite must be green before a release tag.

### Badges

The README's coverage, aislop and React Doctor badges read shields.io endpoint
files from the `badges` branch, which `badges.yml` rewrites on every push to
`main`. The branch holds one orphan commit, force-pushed each run, so it carries
the latest numbers and no history.

It is the only workflow with `contents: write`, and it is split so that the
write token never meets third-party code. The `measure` job installs
dependencies and runs the tools with a read-only token and without persisted
checkout credentials. The `publish` job holds the write token, installs
nothing, and refuses any value from `measure` that is not an integer.

It reports and does not gate: the thresholds live in `verify.yml` and
`aislop.yml`, and React Doctor is deliberately never a gate.

### Release build

`release.yml` builds the store archives from the selected commit on a clean runner,
so the archive a user installs does not come from a developer machine. That
machine runs `pnpm install`, the build, the tests and the linters every day -
about 950 packages of tooling - and an archive built there is only as
trustworthy as everything that has ever run on it.

A `vX.Y.Z` tag push or a dispatch with only `tag` rebuilds the existing tag.
A dispatch on main with `tag` and `candidate_sha` builds and attests a candidate.
Supplying the accepted Chrome ZIP's SHA-256 also requests publication.

- **`build`** holds a read-only token and no OIDC token. It checks that the tag
  matches the `package.json` version, installs with `--frozen-lockfile` and no
  dependency cache, runs `pnpm run zip` and `pnpm run zip:firefox`, runs the
  manifest and key-handling-bundle assertions against that output, and uploads
  the three archives with a `SHA256SUMS` file as the artifact
  `ostrilo-<version>`, kept for 90 days.
- **`attest`** holds `id-token: write` and `attestations: write`. It checks out
  nothing and installs nothing. It accepts the checksums from `build` only as
  three lines, each a lowercase SHA-256 and one of that version's archive
  names, then records a build-provenance attestation for each archive with
  `actions/attest-build-provenance`. The attestation names the workflow, the
  workflow ref and the run. Use the publication dispatch for provenance bound
  to the reviewed main commit. A historical rebuild dispatched from main
  uses that workflow ref for its attestation even when checking out an older tag.
- **`publish`** runs only on the explicit publication dispatch. It checks
  Verify, E2E and aislop for the selected main commit, verifies the three
  archives, creates the tag at that SHA and publishes the version's
  changelog entry and four assets. Only this job has `contents: write`.
  It uses runner tools, without checking out or executing project code.

Matt handles Chrome Web Store uploads. Store credentials stay outside CI.

## Audit threshold

`pnpm audit --audit-level high`. High and critical block; moderate and below are
reported but do not fail the build.

Rationale: this project's dependency tree is dominated by build tooling (wxt,
web-ext-run, esbuild) whose advisories usually cannot reach the shipped
extension. Blocking on moderate would produce steady noise against findings that
do not affect a user's keys, and a gate that is routinely overridden is not a
gate. High and critical are rare enough to be worth stopping for.

### Accepted exceptions

| Advisory | Package | Severity | Status |
|---|---|---|---|
| esbuild dev-server arbitrary file read on Windows | `esbuild` | low | Accepted. Below threshold. Affects `wxt dev` on Windows only; no release path. |
| GHSA-g3hv-75wg-m249, denial of service through glob-pattern amplification | `minimatch` 10.x | moderate | Accepted 2026-11-12. Below threshold, so no `ignoreGhsas` entry. The fix is `11.0.1`, and every 10.x consumer - `eslint`, `@eslint/config-array`, `typescript-eslint` - declares `^10.x`, including their latest releases, so an override would force a major they have not been tested against. Reached only through linting, which matches patterns this repository's own config supplies; no untrusted pattern reaches it. Revisit when those consumers move to `^11`. |
| GHSA-vfj7-8cjw-p6xm, stack exhaustion on deeply nested brace patterns | `braces` | high | Accepted 2026-10-06 via `auditConfig.ignoreGhsas` in `pnpm-workspace.yaml`. No patched release exists: the advisory names `>=3.0.4` and npm's latest is `3.0.3`. Reached only through `aislop > micromatch`, which globs paths this repository supplies; no untrusted pattern reaches it. Remove the ignore the day a patched version is published. |

An ignored advisory is a hole in the gate with a name on it. Each entry in
`ignoreGhsas` has a row here, and a row here says why the finding cannot reach
the shipped extension or a developer's keys; an entry without a row is a change
to the gate with no record. A high or critical advisory **with** a patched
release is never ignored, it is overridden.

Three advisories were fixed by `overrides` on 2026-10-06, before the first
public release: `brace-expansion` (GHSA-6j4f-fj2g-mc7p, GHSA-qhr7-859c-m2p7),
`source-map-js` (GHSA-68fv-2mgg-jv7q) and `proxy-addr` (GHSA-jqcg-44mw-7w3h).
All three sit in dev tooling. `brace-expansion` is overridden within each of its
two majors, because its 5.x line is ESM-only and a single override would have
pushed the CommonJS consumers under `minimatch@3` onto it.

Three more arrived in the feed the next day and were fixed the same way on
2026-10-07: `shell-quote` (GHSA-pqg4-j6r4-53mv, critical; the existing override
moved from `1.10.0` to `1.11.0`), `@modelcontextprotocol/sdk`
(GHSA-6qxp-vccf-f47h) and `sharp` (GHSA-wq5f-xc86-pv6w). `sharp` is the one
override in this list that touches a shipped artifact: `@wxt-dev/auto-icons`
rasterises the extension icons through it at build time. Three moderate
advisories under the MCP SDK and aislop (`fast-uri`, `ip-address`, `smol-toml`)
were fixed in the same change because patched releases existed and the bumps
were in range, not because the gate required it. Every bump is inside the
range its consumer declares.

On 2026-11-03 eighteen more high advisories arrived, and the `node-forge` row
above was retired the same day: `1.4.1` is the first patched release, so
`GHSA-86w9-cpqp-85rv` is overridden with the other five `node-forge`
advisories and its `ignoreGhsas` entry is gone. The rest were fixed without an
exception: `zod` (GHSA-mrhx-c7xc-m3w5) by upgrading the production dependency in
`package.json`, with an override for the 4.x copies dev tooling pulls in and a
`shadcn` bump so its `zod@3` copy left the tree; `@modelcontextprotocol/sdk`
(moved from `1.31.0` to `1.32.0`), `body-parser`, `follow-redirects`,
`systeminformation`, `undici` and `vite` (per major, 7.x and 8.x) by
`overrides`. Only the `braces` row remains.

On 2026-11-12 two devDependencies left the tree, and 129 packages with them.
The `shadcn` CLI scaffolds components that are already copied into
`src/ui/components/ui/`, and brought 111 packages no other tool needed, among
them an MCP server, `dotenvx` and `ts-morph`. `http-server` served one
fixture page to the e2e suite and is replaced by
`tests/e2e/fixtures/static-server.mjs`, which imports only `node:` modules. The
`follow-redirects` and `systeminformation` overrides went with them, because
nothing left in the tree reaches either package. `tailwindcss` and
`@tailwindcss/vite` moved to `devDependencies`: they run at build time and
never ship, and as production dependencies they put 118 build packages in the
production tree, which made it 185 packages when what ships is 67.

The same day the audit reported sixteen advisories below the gate, all
published after the 2026-11-03 round and all in dev tooling. Fourteen were
fixed, following the 2026-10-07 practice of fixing a moderate when a patched
release exists inside the consumer's range: `vitest` and `@vitest/coverage-v8`
moved to `^4.1.12` in `package.json` (vitest pins `@vitest/mocker` exactly, so
an override could not reach it), and `fast-uri`, `hono`, `@hono/node-server`,
`ip-address`, `node-forge` and `qs` by `overrides`. Two remain and are
recorded above: `esbuild` (low, already accepted) and `minimatch` (moderate, no
fix inside the range its consumers declare).

A gate that was green yesterday and red today on an unchanged tree is this
mechanism working, not flaking: `pnpm audit` reads npm's live advisory feed, so
the audit job on an untouched branch can start failing the day an advisory is
published. Expect it, and fix it by override rather than by rerunning.

Two advisories were fixed rather than accepted when this gate was introduced:

- **`shell-quote`** GHSA-395f-4hp3-45gv (high, quadratic-complexity DoS in
  `parse()`). The workspace already had an override pinning `shell-quote` to
  `1.8.4` — which is itself the vulnerable version, since the advisory covers
  `<=1.8.4`. No `1.8.5` was ever published, so the override moved to `1.10.0`,
  and on 2026-10-07 to `1.11.0` for GHSA-pqg4-j6r4-53mv (see below).
- **`adm-zip`** (high, crafted ZIP triggers a 4GB allocation; plus a moderate
  symlink-traversal advisory). Overridden to `0.6.1`, which clears both.

Both reach the tree through `wxt > web-ext-run`, so neither shipped in the
extension bundle. They were fixed anyway: a build machine holding signing keys
is a valuable target in its own right.

## Supply-chain policy

`pnpm-workspace.yaml` declares:

- `minimumReleaseAge: 1440` — a package must be at least 24 hours old. This
  delays adoption of a compromised release long enough for it to be pulled.
- `trustPolicy: no-downgrade` — a package cannot be installed if an earlier
  version carried provenance attestation and this one does not.
- `allowBuilds` — the packages whose install scripts may run: `esbuild` and
  `sharp`, which set up their platform binaries. No other package's install
  script runs. `spawn-sync` is listed as `false` deliberately; the comment in
  the file says why.

**Do not relax these settings to unblock an install.** They are what caught the
issues recorded above. When a package is refused, replace the untrusted edge
with a reviewed `overrides` entry naming an exact provenance-attested version.
An override is visible, diffable and revocable; a trust exception silently
disables the check for everything underneath it.

### Provenance review on sensitive updates

Record provenance status when updating any of `@noble/curves`, `@noble/hashes`,
`@scure/base`, `wxt`, `react`, or `react-dom`. A version that loses provenance
relative to an earlier release must not be adopted automatically; it needs a
recorded decision in the pull request that introduces it.

### Executable tooling is never fetched unpinned

React Doctor is an exact-version `devDependency` invoked through
`node_modules/.bin/react-doctor` via `pnpm run doctor`. `npx`, `pnpm dlx` and
`@latest` are not used anywhere in `package.json`, `.githooks/pre-commit`,
`.claude/hooks/react-doctor.sh` or `.claude/hooks/aislop.sh`, and
`tests/security/tooling-hooks.test.ts` fails if one appears in a hook.

The pre-commit hook is tracked, and each clone turns it on with
`git config core.hooksPath .githooks` (see `CONTRIBUTING.md`). Until 2026-11-12
it lived only in `.git/hooks/`, where `react-doctor install` could put back its
`npx --yes react-doctor@latest` fallback without leaving a diff.

The reason is specific: those invocations fetch a full transitive dependency
tree over the network and execute it after every file edit, on the machine that
holds this project's signing keys. All three hooks run the pinned binary or fail
loudly — a security tool that could not run is a failure to report, never a
silent pass.

### React Doctor baseline

First successful run after pinning, 2026-09-13, react-doctor 0.9.14:

```
Score: 51 / 100    18 warnings, 17 findings across 11 files
```

All 11 are pre-existing and none is in a file the `restore-security-test-assurance`
change touched. Recorded as a baseline so later runs can be compared; the score
is reported, not gated. Before this change the tool had not run at all, because
every invocation was refused by the supply-chain policy.

## Manifest and build-output assertions

`tests/security/manifest-assertions.test.ts` reads the generated
`.output/<target>/manifest.json` for both targets and asserts the content
security policy, the permission set, the web-accessible resource declaration,
the content-script match list, the manifest version, the absence of a persistent
background context, and the absence of any scaffold placeholder string. It also
asserts that the production bundles contain no `console` call, no `.map` file
and no `sourceMappingURL` comment.

Added by the OpenSpec change `harden-manifest-and-build`. The full policy and
the reasoning behind each value are in `docs/extension-manifest.md`.

It asserts on **generated output**, not on `wxt.config.ts`. That distinction is
the whole point: the Firefox `sidebar_action` block shipped for months carrying
WXT's scaffold placeholders, and none of them appear anywhere in the config.

It needs real build output, so on its own it skips — with a message naming the
required build command — when `.output/<target>/manifest.json` is absent. The
`build` job in `verify.yml` runs it after building both targets, with
`OSTRILO_REQUIRE_BUILD_OUTPUT=1` so that missing output fails instead of
skipping; `release.yml` does the same for the archives it publishes. Locally,
`pnpm run test:build-output` builds and runs it.

## Making Verify required

Landing the workflow and making it required are deliberately separate steps, so
that whatever a clean runner surfaces gets fixed before the gate starts blocking.

To enable, in **Settings → Branches → Branch protection rules** for `main`,
require these status checks:

- `Typecheck and tests`
- `Extension builds`
- `Dependency audit`

Also enable "Require branches to be up to date before merging".

Do **not** add `Playwright extension suite` or `React Doctor`.

Scope the rule to `main` only. The `badges` branch is force-pushed by
`badges.yml`, so a rule matching it (for example `*`) must allow force pushes
from GitHub Actions, or the badges stop updating.

Verify the gate works by opening a pull request that deliberately breaks a
security test and confirming it cannot merge.

## Reproducible builds

A user installing a signer from a store cannot audit what they received. A
published checksum and a documented reproduce procedure are the difference
between trusting the source and trusting the publisher.

Toolchain pinned for release builds:

- Node: `.nvmrc` pins `22`, which is also the version every CI job installs.
  Before this pin there was no constraint at all — `openspec/project.md` merely
  described the development environment as "Node.js 24.x", which is not the same
  thing as requiring it.
- pnpm `11.5.2`, from `packageManager` in `package.json`.
- wxt `0.20.26`, an exact devDependency.

The determinism measurement below was taken on Node v24.16.0, before the pin.
Determinism *across* Node majors has not been measured; see the gap table.

**Measured, not assumed.** Two consecutive `pnpm run build` runs from the same
source and lockfile produce byte-identical JavaScript and `manifest.json`:

```
build 1: ee6f591ca2b286da0bd34c0461cf30f247c35349a0f6a41e4490d1d98a79adbf
build 2: ee6f591ca2b286da0bd34c0461cf30f247c35349a0f6a41e4490d1d98a79adbf
```

(combined SHA-256 over every `.js` file plus the manifest, 2026-09-13, Node
v24.16.0 / pnpm 11.5.2 / wxt 0.20.26.)

So the bundler output itself is deterministic. Until 2026-11-12 the archives
were not. `wxt zip` writes them with JSZip, which stamps every entry with the
time it is written, orders entries by a filesystem walk, and does not read
`SOURCE_DATE_EPOCH`; two builds of one commit a minute apart produced all three
archives with different digests and identical contents. Earlier versions of
this document said setting `SOURCE_DATE_EPOCH` fixed this. It never did.

Now the `zip:extension:done` and `zip:sources:done` hooks in `wxt.config.ts`
pass each archive through `scripts/reproducible-zip.ts`. That rewrites only the
zip container: every entry gets the timestamp 1980-02-01 00:00 and entries are
stored in name order, while compressed bytes, CRCs and sizes are copied
unchanged. Measured 2026-11-12: two runs of `pnpm run zip` and `pnpm run
zip:firefox` a minute apart produced byte-identical archives, and `unzip -t`
passes on all three.

The stylesheet was a second source of difference. Tailwind reads every file in
the project for class names, so text in `openspec/` and `tests/` put seven
unused utilities into the shipped CSS. Those directories are not in the sources
archive, so a rebuild from it produced a different stylesheet and a different
hash on every chunk importing it. `src/assets/tailwind.css` now limits
scanning to `src/`. The resulting stylesheet is byte-identical to what the
sources archive already built, so only the unused rules left.

### Releasing

The project skill [ostrilo-release](../.agents/skills/ostrilo-release/SKILL.md)
covers preparation, GitHub publication, the website, Nostr copy and the
manual store handoff.

1. Merge the new `package.json` version and its reviewed `## X.Y.Z — YYYY-MM-DD`
   entry in `CHANGELOG.md`. Check the version against existing tags, releases,
   drafts and the store. Wait for successful Verify, E2E and aislop runs on
   that main SHA.
2. Set `tag` to the proposed `vX.Y.Z` and `sha` to the full reviewed main
   commit. Dispatch **Release build** to produce the candidate. After it
   succeeds, set `run_id` to that run's ID. From the extension checkout:

   ```bash
   gh workflow run release.yml --repo macro88/ostrilo --ref main -f tag="$tag" -f candidate_sha="$sha"
   # After the candidate run succeeds:
   packet=$(mktemp -d)
   gh run download "$run_id" --repo macro88/ostrilo --name "ostrilo-${tag#v}" --dir "$packet"
   (cd "$packet" && shasum -a 256 -c SHA256SUMS)
   archive="$packet/ostrilo-${tag#v}-chrome.zip"
   shasum -a 256 "$archive"
   gh attestation verify "$archive" --repo macro88/ostrilo \
     --signer-workflow macro88/ostrilo/.github/workflows/release.yml --source-digest "$sha"
   ```

3. Once verification succeeds, extract the archive into an empty directory.
   This headed smoke test loads those files with the pinned Playwright browser.
   Each test uses its own browser profile and a disposable identity.

   ```bash
   mkdir -p .output
   unpacked=$(mktemp -d .output/chrome-mv3-package-XXXXXXXX)
   unzip -q "$archive" -d "$unpacked"
   OSTRILO_E2E_BUILD_MODE="${unpacked##*/chrome-mv3-}" OSTRILO_E2E_SKIP_BUILD=1 OSTRILO_E2E_HEADED=1 \
     pnpm exec playwright test tests/e2e/quick-start.spec.ts tests/e2e/approval-flow.spec.ts \
       --project=chromium-extension --workers=1 --retries=0 --output "$packet/results" \
       --grep 'lands on Home|Deny returns|approving without remembering'
   ```

   For hands-on review, launch Chrome with a fresh user-data directory,
   open `chrome://extensions`, enable Developer mode and choose **Load
   unpacked** on that same directory. Exercise the changed feature. For a
   vault or signer update, also test the public predecessor with a disposable
   identity, then load the candidate with the same extension ID and profile.
   Check unlock, identity and saved site rules. Record any change of ID as
   a fresh install. Record the browser version, run ID, archive digest and
   outcomes. A failed journey or changed candidate needs a fresh check.

4. Once the package is accepted and GitHub publication is authorized, use
   the SHA-256 recorded for that Chrome ZIP as `tested_chrome_sha256`.

   ```bash
   gh workflow run release.yml --repo macro88/ostrilo --ref main -f tag="$tag" \
     -f candidate_sha="$sha" -f tested_chrome_sha256="$tested_chrome_sha256"
   ```

   CI verifies the rebuilt archives and checks the Chrome ZIP against the
   accepted digest before creating the tag and GitHub release.
   A SHA mismatch at dispatch, failed check or missing versioned changelog entry stops
   publication. On interruption, inspect the run and the tag's SHA. A rerun
   can reuse its own lightweight tag. If a draft already exists, compare its
   target, notes and assets with the run before completing it. An existing
   published release can be verified directly.
5. Resolve the public tag to the approved commit. In a fresh download directory,
   verify the files served by the versioned GitHub release.

   ```bash
   gh release download "$tag" --repo macro88/ostrilo
   shasum -a 256 -c SHA256SUMS
   for target in chrome firefox sources; do
     gh attestation verify "ostrilo-${tag#v}-$target.zip" --repo macro88/ostrilo \
       --signer-workflow macro88/ostrilo/.github/workflows/release.yml --source-digest "$sha" || exit 1
   done
   ```

6. Give Matt the verified `ostrilo-X.Y.Z-chrome.zip` for upload to the existing
   Chrome listing. The Firefox and sources ZIPs remain available on GitHub.
   A later request for AMO submission can use these same verified archives.

### Reproducing a release

```bash
git checkout <release-tag>
nvm use                                    # reads .nvmrc
corepack pnpm install --frozen-lockfile    # pnpm 11.5.2, from packageManager
pnpm run zip                               # Chrome
pnpm run zip:firefox                       # Firefox + sources
```

`pnpm run zip` and `pnpm run zip:firefox` build first, so they are the only two
commands needed. Check the result against the release's `SHA256SUMS`:

```bash
cd .output && shasum -a 256 -c /path/to/SHA256SUMS
```

They produce, in `.output/`:

| Artifact | Contents |
|---|---|
| `ostrilo-<version>-chrome.zip` | The unpacked Chrome extension, minus the excluded files below. |
| `ostrilo-<version>-firefox.zip` | The same for Firefox. |
| `ostrilo-<version>-sources.zip` | The source archive AMO requires, built from an explicit allowlist. |

### What the archives may contain

Both are governed by explicit allowlists in `wxt.config.ts`, because both tool
defaults fail open: `zip.exclude` defaults to empty, so everything in the output
ships, and `zip.excludeSources` enumerates what to omit, so anything new is
included. Neither reads `.gitignore`.

- **Extension archive.** `zip.exclude` drops `**/*.map` and the unreferenced
  root `icon.png` (659 KB) and `icon.svg` (200 KB), which are copied from
  `public/` and pointed at by no manifest key — the `icons` block references the
  sized files `@wxt-dev/auto-icons` generates from `src/assets/icon.png`. Result
  (measured 2026-11-12): 51 files, 1.2 MB, for each target.
- **Sources archive.** WXT's source filter is `include-match OR NOT
  exclude-match`, so `excludeSources: ["**/*"]` paired with an explicit
  `includeSources` allowlist makes the archive fail closed: a new top-level
  directory is excluded by default rather than shipped by default. Result
  (measured 2026-11-12): 241 files, 1.9 MB, containing only `src/`, `public/`,
  `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `wxt.config.ts`,
  `scripts/reproducible-zip.ts` (which `wxt.config.ts` imports),
  `tsconfig.json`, `components.json`, `LICENSE` and `README.md`.

  This one was a real finding, not a tidiness exercise. Under the defaults the
  sources archive was 4,701 files and 277 MB, of which 4,313 files came from
  `test-results/` — including `chromium-user-data/Default/Local Extension
  Settings`, the extension's own vault storage captured from end-to-end runs.
  That was the archive that would have been uploaded to Mozilla.

Verified 2026-11-12: extracting `ostrilo-<version>-sources.zip` into a clean
directory and running `pnpm install --frozen-lockfile`, `pnpm run
build:firefox` and `pnpm run build` produces `firefox-mv3` and `chrome-mv3`
directories identical, file for file, to the ones built in the repository.
Before the stylesheet change above, only `manifest.json` matched; earlier
versions of this document checked nothing else.

### Obtaining and comparing digests

```bash
# Per-file digests of the built extension
shasum -a 256 .output/chrome-mv3/manifest.json \
              .output/chrome-mv3/*.js \
              .output/chrome-mv3/chunks/*.js

# One digest for the whole build, order-stable
find .output/chrome-mv3 -type f \( -name '*.js' -o -name 'manifest.json' \) \
  | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256

# Digests of the archives, to compare with a release's SHA256SUMS
shasum -a 256 .output/*.zip
```

The archive digests in `SHA256SUMS` identify the exact files the release
workflow built and attested, and a rebuild from the tag reproduces them -
measured on one machine; across machines, see the last row of the table below.
A user who wants to check a release rebuilds from the tag and compares archive
digests, falling back to unpacked contents if they differ. An archive downloaded from a store has been re-signed, so compare its
unpacked files with the rebuild's instead.

### What still blocks a byte-identical comparison

| Gap | Status |
|---|---|
| No pinned Node version | **Fixed.** `.nvmrc` pins `22`. |
| No documented build procedure | **Fixed.** The commands above. |
| No published digests | **Fixed.** `release.yml` writes `SHA256SUMS` and attests each archive; attaching them to the GitHub Release is a release-time step. |
| Archive timestamps and entry order | **Fixed 2026-11-12.** `scripts/reproducible-zip.ts` fixes both from the `wxt zip` hooks; two builds a minute apart are byte-identical. |
| Stylesheet built from files outside the sources archive | **Fixed 2026-11-12.** Tailwind scans `src/` only; a rebuild from the sources archive is identical to the repository build. |
| Store re-signing | **Deferred, structural.** Both the Chrome Web Store and AMO re-sign uploads, so the installed artifact is never byte-identical to the uploaded one. Comparison has to be against the uploaded archive, or per-file against the unpacked install. |
| Cross-machine and cross-Node-major determinism | **Deferred, unverified.** Two consecutive builds on one machine are byte-identical (measured above). Nobody has built on two machines, or on two Node majors, and diffed the result. Until someone has, determinism is an assumption. The first `release.yml` run settles the Linux-against-macOS case: rebuild its tag locally and check the run's `SHA256SUMS`. |
