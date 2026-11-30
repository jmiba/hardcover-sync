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
