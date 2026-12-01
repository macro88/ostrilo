---
name: ostrilo-release
description: Prepare an Ostrilo extension release, publish an authorized version through GitHub Actions, refresh the website history and next-build preview, draft the Nostr announcement, and hand Matt the verified Chrome Web Store upload.
---

# Release Ostrilo

For “prepare the next release”, produce the proposed version, target, release copy and readiness report. For “publish the release”, carry the approved version through GitHub, then prepare the website update, unsigned Nostr copy and Chrome upload. Resume from a tag or a store confirmation when an earlier stage is complete. Matt uploads to the Chrome Web Store manually.

## Establish what ships

1. In `macro88/ostrilo`, fetch the default branch and tags. Inspect the GitHub releases, drafts and existing runs for this version. Pick the latest **public stable release** as the comparison base. Check the version currently offered by the [Chrome Web Store](https://chromewebstore.google.com/detail/ostrilo/nhodljdjlljpapclgcjmhajpgodanchk) separately.
2. Compare the previous tag with the intended main commit using the first-parent log and net diff. Reconcile `CHANGELOG.md` with merged PRs, reversions, feature flags and browser support. Lead with what someone can now do. Include changed permissions, vault migration or backup actions, dApp compatibility and known issues when they apply.
3. Prepare the version bump in `package.json` and a dated `## X.Y.Z — YYYY-MM-DD` section in `CHANGELOG.md`. Keep the Unreleased heading for subsequent work. The section is the GitHub release body. Check that the version advances both GitHub and the store upload version. Compare the packaged manifest permissions, extension identity and privacy disclosures with the predecessor. Flag any listing or reviewer-text changes for Matt.
4. Verify the merged release commit against the [release runbook](../../../docs/ci-verification.md#releasing). Check Verify, E2E and aislop for that exact SHA.

## Test the candidate locally

Follow the runbook’s build-only dispatch on main with `tag` and `candidate_sha`. Download the artifact from that run, verify its checksums and the Chrome attestation, then load the extracted Chrome ZIP in a fresh local browser profile. Run the headed package smoke test for Quick start, lock/unlock, signing approval and denial. Exercise the release’s changed journeys. Use a separate unsynced profile for Matt’s hands-on review. For signer or vault changes, check the predecessor-to-candidate update in the same disposable profile with a retained test identity and site rules; verify that the extension ID is the same across both installations.

Keep the candidate run ID, full SHA, locally measured Chrome SHA-256, browser version and test outcomes together. Mark any untested upgrade or store-distribution path explicitly. If Matt asks to try it himself, leave the package ready and wait for his result before declaring it accepted.

## Publish on GitHub

Once GitHub publication is authorized, dispatch `release.yml` on `main` with the same tag, `candidate_sha` and the locally accepted `tested_chrome_sha256`. CI compares the newly built Chrome archive with that digest before creating the tag. Watch the matching run through publication. If main or the ZIP changes, prepare and exercise the new candidate before publishing it.

Verify the public release page and its four named assets. Resolve the public tag to the reviewed SHA. Download all three ZIPs and `SHA256SUMS` from the release into a versioned directory outside the repository and Notes. Check all digests and each archive's attestation against the workflow and reviewed commit as in the runbook. An existing matching public release can be verified and handed off directly. On a partial run, inspect the tag, draft, assets and digests before resuming. Preserve public tags and assets.

## Refresh ostrilo.com

Use the sibling `ostrilo-website` checkout (`macro88/ostrilo-website`). Read its `AGENTS.md` and `docs/content-sources.md`. Check remote main, local edits and open website PRs before preparing a focused update. Preserve in-progress work.

- Reconcile all missing stable GitHub releases. Show each version, its GitHub publication date, a short user-facing change and a version-specific release link, newest first. Keep earlier entries. If the site has only its single-version metadata, add a visible release history on the roadmap or homepage and link it from the homepage.
- For **Coming next**, compare the newest stable tag with current extension `origin/main`. Summarize up to three merged, accessible, user-visible changes still present in the net diff. Omit the preview when empty. Remove shipped items and keep longer-term roadmap plans distinct.
- Update `src/data/site.ts`, the rendered release/roadmap surfaces and `docs/content-sources.md` as applicable. Check `src/data/roadmap.json`, installation copy and affected privacy/security claims against the tagged source. Label GitHub availability and the observed Chrome Store version separately. Only describe the new version as available in the store once the public listing shows it.
- Run the website repository's verification. Inspect the rendered history, preview and install links. Prepare or update the release website PR. After a requested production rollout, verify the deployed content on [ostrilo.com](https://ostrilo.com/). On a later store confirmation, update any pending wording using the live listing.

## Hand off Chrome and Nostr

Give Matt a **local file link** to the verified `ostrilo-X.Y.Z-chrome.zip`, its SHA-256, the public release URL and any listing or reviewer-text changes. Identify the existing listing by ID `nhodljdjlljpapclgcjmhajpgodanchk`. Report the observed state (awaiting upload, submitted/in review on Matt's confirmation, or publicly available). The Firefox and sources ZIPs accompany the GitHub release. AMO submission is a separate request.

Deliver a short, paste-ready **unsigned Nostr note** in Matt's voice. Name Ostrilo and the version, lead with one concrete improvement, mention any upgrade action, then link the versioned public release. Before store approval, say the release is on GitHub. Once verified in the store, the draft can link the listing and invite people to update. Posting requires a separate request.

Report GitHub, website, Nostr and store states with their actual links or file locations. Record the release decision and remaining handoff in the existing project note under the configured Notes agreement.
