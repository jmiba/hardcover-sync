# Community submission assessment

Version 0.7.1 fixes the conflict-dialog source-review warnings by making button-state iteration callbacks explicitly return void. It retains the bidirectional reading records, paired session dates, conflict handling and complete preview totals introduced in 0.7.0.

## Submission details

| Field | Value |
| --- | --- |
| GitHub repository URL | `https://github.com/jmiba/hardcover-sync` |
| Owner | Your personal Community profile connected to GitHub account `jmiba` |
| Plugin ID | `hardcover-sync` |
| Name | Hardcover Sync |
| Description | Sync reading lists, ratings, and progress from Hardcover. |
| Version | `0.7.1` |
| Minimum Obsidian version | `1.11.5` |
| Platforms | Desktop and mobile |
| License | MIT |
| Release | [0.7.1](https://github.com/jmiba/hardcover-sync/releases/tag/0.7.1) |
| Icon available in repository | `assets/hardcover-sync-icon.png` |
| Support | [GitHub issues](https://github.com/jmiba/hardcover-sync/issues) |

The directory reads the ID, name, description, version, and platform flag from the default branch’s manifest. The initial form requires the repository URL and the Community owner.

## Suggested listing text

Bring your Hardcover library into Obsidian. Create and update book notes with reading status, ratings, dates, progress, covers, descriptions, and genres. Keep your personal writing alongside the imported information, use the built-in layout, or choose your own Markdown or Templater template.

Hardcover supplies reading records. Optionally sync rating, status, page progress and reading dates back to Hardcover, import your reviews, or publish a previewed review from a linked book note. A Hardcover account and Obsidian 1.11.5 or later are required. Browser sign-in uses read-only access by default; sync-back needs library write consent and review publishing additionally needs review write consent. A personal API token is also supported.

## Prepared

- Public source repository, MIT license, and user-oriented README covering Community and manual installation, connection, sync, customization, troubleshooting, and privacy.
- Manifest ID `hardcover-sync`, name `Hardcover Sync`, description, author, minimum app version, and mobile flag.
- Matching package, lockfile, manifest, and release tag versions; release assets `main.js`, `manifest.json`, and `styles.css`.
- Read-only Hardcover OAuth scopes with PKCE by default, with optional reading sync-back and review publishing requesting their required write scopes; credentials in Obsidian SecretStorage. A personal token remains available as an alternative.
- README disclosure of the Hardcover account requirement, network requests, review publishing, external covers, vault and catalog-cache storage, local note scanning, and optional sign-in link and performance-report copying. No client telemetry or automatic plugin updating.
- Runtime uses Obsidian and browser APIs rather than Node/Electron. The SecretStorage APIs used are available before the declared minimum Obsidian version.
- Local validation runs ESLint, 108 automated tests, TypeScript compilation, production build, release packaging checks, and Lat graph validation.
- Settings support Obsidian's search API on 1.13 and later, with a shared fallback for older supported versions. Lint reports no warnings.
- A tag-based GitHub Actions workflow builds and attests all three release assets, verifies uploaded checksums, and publishes the release.

## Confirmed live checks

On 2026-12-05, the user supplied a release checklist showing the first four 0.5.0 acceptance checks completed: clean-vault installation, live preview/initial/repeat sync with content preservation, selected-edition changes and clearing, and OAuth refresh/disconnect/reconnect. The user subsequently confirmed that multiple-vault authentication behaves as intended: browser authentication returns to the initiating vault rather than another vault with the plugin installed. These are user-confirmed results; the agent did not independently repeat those live checks. Android-specific results were not confirmed.

The user confirmed that mobile sync and the built-in layout work. The mobile platform was not specified in that confirmation; earlier iOS browser sign-in was also confirmed.

Version 0.2.0 loaded successfully in the isolated vault on Obsidian 1.15.1. The settings panel retained its existing connection and mappings, and searching for `hardcover_genres` found and focused the Genres controls.

The development build for 0.4.0 completed full-refresh and warm-cache syncs of 355 books on desktop Obsidian 1.15.1. Warm repeats used six requests instead of ten, and all 355 cache entries were reused after reload. The body-text fix was verified against the reported note without changing its source file. Detailed timings are in [the cache benchmark](performance-catalog-cache-2026-12-01.md).

## Directory scanner findings

The 0.1.9 review passed dependency checks, vault read/write checks, and reproducible build verification; the scanner reproduced `main.js` byte for byte. Its settings-search warning and deprecated display-call recommendations are addressed by 0.2.0. The release workflow supplies the missing build attestations; verify the new release and review results before publication.

The Community directory verified both the `main.js` and `styles.css` attestations for 0.2.0. Its source check flagged the settings refresh call because it requires Obsidian 1.13. Version 0.2.1 added Obsidian's API version guard and the legacy refresh path for older versions. The listing was a draft at that review; this document does not establish its current directory status.

On 2026-12-05, the agent inspected the public [Hardcover Sync scorecard](https://community.obsidian.md/plugins/hardcover-sync#scorecard). The listing showed current version 0.5.0, an Add to Obsidian link, and Review **Passed** for automated scans of the latest release. Six checks passed: verified attestations for main.js and styles.css, vault read and write checks, no vulnerable dependencies, and a byte-for-byte reproduced main.js build. The two Other findings were Vault Enumeration and Clipboard Access. Five disclosures covered network request calls, runtime base64 calls, and unavailable malware, obfuscation, and network-request scans. A Passed result does not mean every scan was available.

The vault-enumeration and clipboard recommendations describe necessary, disclosed capabilities. Sync enumerates local Markdown files to locate existing book notes by Hardcover ID or URL across the vault, skipping exclusions before reading note contents. It does not send those contents to Hardcover. The mobile sign-in modal writes its authorization link to the clipboard only when the user presses **Copy sign-in link**; it never reads the clipboard. Removing either capability would remove existing functionality.

## 0.5.0 acceptance checklist

This checklist records the 0.5.0 release checks. The first four and multiple-vault callback behavior were confirmed by the user on 2026-12-05; the directory scorecard was inspected separately that day. Android-specific testing remains unverified.

- [x] Install the published assets in a clean test vault and confirm the removed Goodreads and highlight controls are absent.
- [x] Run a live Hardcover preview, initial sync, and repeat sync; verify personal content and existing highlights survive.
- [x] Verify a selected edition, an edition switch, and clearing the selection against a live account.
- [x] Exercise a live access-token refresh, disconnect/revocation, and reconnect.
- [x] Verify multiple-vault callback behavior: browser authentication returns to the initiating vault rather than another vault with the plugin installed. Confirmed by the user on 2026-12-05.
- [ ] Record Android-specific sign-in, callback, and preview checks; the general mobile sync path has been confirmed by the user.
- [x] Review the directory's scanner results for 0.5.0. The public scorecard showed Review Passed on 2026-12-05; Vault Enumeration and Clipboard Access remain intentional capability findings.

### Android sign-in and callback

This checks browser sign-in and return to Obsidian specifically on Android. A general mobile success, an iOS result, or multiple-vault success on an unspecified platform does not establish Android behavior.

On Android, connect from the plugin settings, approve in the browser, return to Obsidian, and verify a preview works. Record the Android version, Obsidian version, browser, and observed outcome before checking this item.

### Multiple-vault callbacks

The user confirmed on 2026-12-05 that authentication returns to the vault that initiated sign-in when another vault has the plugin installed. The OS, browser, and Obsidian versions were not specified.

For future regression checks, start sign-in with two vaults open and verify that the callback connects only the initiating vault. If Obsidian opens the other vault, it must ignore the unsolicited callback and leave its credentials unchanged; returning to the initiating vault must allow a fresh sign-in to complete.

### Community directory scanner

This checks the Community directory's review of the submitted release, rather than the local test suite or the existence of a GitHub release. Earlier scanner results do not establish the 0.5.0 result.

The review is public at **Hardcover Sync → Scorecard → Review**, with a [direct scorecard link](https://community.obsidian.md/plugins/hardcover-sync#scorecard). The 0.5.0 result was inspected on 2026-12-05 and passed; the exact scan execution date was not exposed in the inspected panel. Vault enumeration supports matching notes across the vault; clipboard writing occurs only when the user requests a copied sign-in link or performance report. The two capability findings therefore match intentional, disclosed functionality. Recheck the version and scorecard after the next release.

## 0.6.0 validation

Version 0.6.0 adds metadata totals and expandable samples to sync preview, and defaults Starred to Placeholder only for new configurations while preserving saved layouts. Local validation passes 69 tests, lint, compilation, build, packaging checks, and Lat validation. See [the release notes](releases/0.6.0.md).

The completed 0.5.0 checks do not establish live acceptance of the new preview. The actual preview component was checked in a browser harness at desktop and mobile widths; a live-account smoke test of these changes in Obsidian remains unrecorded. Android-specific verification remains unrecorded as well.

- [x] Run all 69 automated tests, lint, TypeScript compilation, production build, release packaging checks, and Lat validation.
- [x] Inspect desktop and mobile preview layouts and expand the remaining conflicts in a browser harness.
- [ ] Record a live-account check of the new preview in Obsidian, including expansion to all conflicts, and confirm Starred's initial placement in a fresh configuration.
- [ ] Review the Community directory scorecard after it updates to 0.6.0; the verified Passed result above covers 0.5.0.

## 0.6.1 validation

Version 0.6.1 hides Starred from the metadata mapping list and settings search on both supported settings hosts. Existing saved mappings and explicit placeholders remain supported. Version 0.6.0 only changed the initial placement. See [the patch release notes](releases/0.6.1.md).

Local validation passes all 69 tests, lint, TypeScript compilation, production build, release packaging checks, and Lat validation. Settings tests verify absence from both hosts and search definitions, retention of saved custom names and placements, and no settings saves caused by rendering or refreshing the screens. The recorded live checks above remain scoped to their tested versions; Android-specific verification remains unrecorded.

- [ ] Inspect the Community directory scorecard for 0.6.1 after it picks up this release; earlier scorecard results do not establish this version's outcome.

## 0.7.0 validation

Version 0.7.0 adds one opt-in control for rating, status, page progress and start/finish date write-back during manual sync and polling, per-field baseline comparison, conflict choices, and read-only preview. Browser connections need library write consent; review write permission remains separate. See [the release notes](releases/0.7.0.md).

Local validation passes 108 tests, lint, compilation, build, release packaging checks and Lat validation. Tests cover lost responses, pending intentions across saved-state reloads, changed inputs, narrower OAuth scopes, partial apply failures, conflict-dialog interaction and local edits after a one-time conflict choice. Session tests additionally cover rereads, edition changes, paired session dates in all sync modes, null clearing, invalid input, missing/ambiguous sessions and uncertain writes. Live-account session write-back, completion/status side effects, and desktop/mobile conflict-dialog acceptance remain unverified. These automated results do not establish live acceptance. Verify those workflows against a test account and recheck the directory scorecard for 0.7.0.

## 0.7.1 validation

The two reported conflict-dialog callback warnings are reproducible with strict promise-return checking. Both button-state iteration callbacks now explicitly return void, and the file-specific ESLint override enforces that check during ordinary lint. The existing save, failure recovery and closing behavior is covered by the 108 automated tests. See [the patch release notes](releases/0.7.1.md).

Local validation passes all 108 tests, lint, TypeScript compilation, production build, packaging checks and Lat validation. Inspect the Community directory source review for 0.7.1 once it updates; local lint success does not establish the external scanner result. The live-account verification limits recorded for 0.7.0 still apply.

## Submission route

1. Open [community.obsidian.md](https://community.obsidian.md) and sign in with your Obsidian account.
2. In your Community profile, connect GitHub account `jmiba` if it is not already connected.
3. Open **Plugins → New plugin** and enter the repository URL from the table above. Choose your personal profile as owner.
4. Review the Developer policies and the commitment to maintain, transfer, or remove the plugin. These are the owner’s attestations.
5. Select **Submit** to start the directory review, inspect the scanner results, and address any reported errors.
6. Review the listing description and select **Publish** when you want the listing public. The plugin becomes installable after publication with review errors resolved.

The default-branch manifest and matching GitHub release must be available before Submit. Passing local tests or publishing the GitHub release does not publish the directory entry.

The offline demo was removed in 0.1.9. README-only edits can be committed without incrementing the plugin version; changes to installed plugin files require another rebuilt release.

The initial directory review was for 0.1.9; the public listing and passed latest-release scorecard for 0.5.0 were subsequently inspected on 2026-12-05. Publishing a GitHub release alone does not establish the directory's latest scanner outcome. Check the public scorecard separately after each release. No live-account test results are inferred from the unit tests.

## Official references

- [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)
- [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)
- [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Manifest reference](https://docs.obsidian.md/Reference/Manifest)
