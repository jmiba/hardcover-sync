# Development

Development tools are kept separate from the user-facing setup. Requires Node 22.18 or later, npm, and Obsidian 1.11.5 or later.

## Build and validate

```sh
npm install
npm run check
```

The check runs lint, unit tests, TypeScript compilation, the production build, and Lat validation. Test records live in `src/test-fixtures.ts` and are not bundled into the plugin.

## Isolated integration vault

```sh
npm run dev:vault
npm run dev:open
```

Setup installs the build in `.dev-vault/` under this repository. It never copies credentials or content from personal vaults. Configure a test account manually to exercise the normal sign-in, preview, and sync flows. Polling starts disabled. The plugin has no offline demo mode.

Re-running setup refreshes plugin artifacts while preserving notes and settings. The ownership marker and symlink checks prevent the script from targeting an unrelated vault. Existing generated notes and old onboarding text are not removed automatically.

Use `npm run dev` to watch source changes. Builds also update an existing owned integration vault; reload the plugin in Obsidian after each build.

## Code navigation

The current architecture is documented in `lat.md/`. Use CodeGraph before locating or reading indexed code, and run `codegraph sync .` after edits. Use `lat search` to find design sections and `lat check` to validate documentation.

## Measuring sync performance

Every sync and preview keeps a count-and-timing report in memory on the device. Run **Hardcover Sync: Measure sync performance (preview only)** for a read-only measurement, or **Hardcover Sync: Show sync performance** after a normal sync. The latest ten reports remain available until the plugin reloads; **Copy report** copies them for comparison. No report is automatically saved or transmitted.

For a baseline, use the same device, account, settings, and vault. Record an initial apply in a fresh integration vault, then at least three unchanged repeats. Also measure the real-sized vault with the preview command to see its local scanning cost without changing notes. Keep the app in the foreground and avoid changing notes or library entries during the comparison. Record the library size, scanned file count, template and review settings, app version, and whether the filesystem cache is likely warm. The report's previously-bound flag is account state, not proof that the vault was initially empty.

The report separates setup, account lookup, library pages, catalog batches, local note scanning, planning/template validation, and apply/state saves. Catalog elapsed time also includes cache lookups and batch normalization. Hits, misses and the forced-refresh flag distinguish warm and uncached samples. Preview includes review checks in planning but leaves apply at zero. Counts distinguish planned creates/updates from actual writes; an unchanged repeat can still import a changed review. Failures are labeled and retain partial counts. Do not mix failed runs with successful baseline samples.

GraphQL counts include the terminal empty library page and any authorization retry. Request time and pacing waits are subsets of the stage's elapsed time; do not sum them with elapsed time. Token acquisition/refresh is included in elapsed time, but OAuth endpoint calls are not counted as GraphQL requests. Timings use a monotonic clock. Reports omit account/book IDs, note paths, content, tokens, and error messages.

Compare median successful repeat runs rather than one outlier. Catalog-heavy time and repeated catalog requests support investigating catalog caching with an explicit refresh. Library-heavy time supports testing incremental fetching, subject to complete change detection and full reconciliation. If scanning or applying dominates, neither remote optimization addresses the primary cost. Stage attribution describes the current interleaved request order: removing catalog requests can shift pacing waits into library requests, so catalog elapsed time is not a guaranteed speedup estimate.

The [initial live baseline](performance-baseline-2026-12-01.md) records the 355-book test and its limits.

The [catalog-cache comparison](performance-catalog-cache-2026-12-01.md) records the measured warm-cache improvement and forced-refresh controls.

### Catalog cache comparisons

Use **Refresh catalog and sync** to bypass the cache, fetch all catalog batches and populate a new cache on successful apply. Follow with three normal unchanged syncs, then force another refresh as a control. Compare note-change counts as well as timings. A preview can use an existing cache but never saves a newly populated one.

Catalog entries live for seven days from the time they were fetched; hits do not extend expiry. Plugin data holds a versioned cache for one account. Validation ignores incompatible accounts/schemas and malformed, expired or future-dated entries. The API returns a new candidate containing only the current library; preview or failure leaves the prior cache alone, and successful sync saves the candidate along with normal state. Invalid local entries are refetched; remote metadata errors still abort sync instead of silently serving stale values.

## Release

Update the manifest, package, and lockfile to the same version, add `docs/releases/VERSION.md`, and run `npm run check`. Commit the changes and push the default branch and matching version tag before dispatching the release workflow:

```sh
gh workflow run release.yml --ref VERSION
```

The workflow accepts version tags only. It installs locked dependencies, lints, tests, builds, and creates GitHub build attestations for `main.js`, `manifest.json`, and `styles.css`. It verifies uploaded checksums before publishing the release. A published release is never overwritten; a failed draft can be retried.

Download the published files and verify their provenance with:

```sh
gh attestation verify main.js --repo jmiba/hardcover-sync
gh attestation verify manifest.json --repo jmiba/hardcover-sync
gh attestation verify styles.css --repo jmiba/hardcover-sync
```

Publishing a GitHub release does not publish the Obsidian Community listing. Review the directory scanner results separately.
