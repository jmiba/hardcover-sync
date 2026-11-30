# Development

The repository has a TypeScript Obsidian plugin, an esbuild bundle, native Node tests, and local Lat.md and CodeGraph integration.

## Isolated vault

The setup script in [[scripts/dev-vault.mjs]] installs the built plugin in a dedicated ignored vault for live integration testing, with polling disabled.

The vault stays under the repository and never copies credentials or content from personal vaults. Re-running setup updates plugin artifacts while preserving notes and settings. An ownership marker and symlink checks protect against accidentally targeting another vault.

Builds copy plugin artifacts into an existing owned dev vault. Watch mode supports iteration, with plugin reload required in Obsidian. Live testing uses an account configured manually; synthetic records stay in [[src/test-fixtures.ts]].

[[docs/development.md]] contains build and integration-vault instructions separately from the user-facing README.

## Validation

The local check runs [[eslint.config.mjs|Obsidian's recommended ESLint rules]], the unit tests, the production build and Lat validation.

[[src/core.test.ts]] covers the built-in note layout, default YAML duplication, repeat sync, note identity, conflict handling, cleared ratings, paused books, property and path validation, and preservation of previously imported highlights.

[[src/api.test.ts]] covers account scoping, pagination, partial GraphQL failure, and incomplete metadata. These tests use synthetic data; they do not verify a real Hardcover account or Kindle.

Synthetic fixtures are imported only by tests. The production plugin always reads from an authenticated Hardcover account; it contains no offline demo mode.

[[src/settings.test.mjs]] verifies that modern and legacy hosts expose the same controls, search definitions do not read the vault or create DOM, metadata changes preserve other mapping values, and polling changes retain validation and scheduling.

## Navigation

Lat.md documents implemented behaviour in [[lat.md/lat.md]]. CodeGraph indexes source symbols; use it before searching or reading code to locate implementation and callers.

Run `codegraph sync .` after source changes. Generated indexes, build artifacts, the private dev vault, and Lat build caches are excluded from Git. The generated Lat instruction block and authoring skill remain owned by Lat tooling.

## Release packaging

Releases ship the compiled plugin, manifest, and styles as individual GitHub assets, with matching package, lockfile, manifest, and tag versions.

[[manifest.json]] declares Obsidian 1.11.5 or later and mobile support. The plugin uses browser APIs and Obsidian APIs at runtime; Node is used only for development and builds. [[README.md]] documents installation, account requirements, and network access.

The current submission assessment and outstanding live checks are maintained in [[docs/community-submission.md]], outside the implemented-state graph.

[[.github/workflows/release.yml]] builds a version tag using pinned actions and Node, runs lint, tests and the production build, and attests the three release assets through GitHub Actions. Dispatches against branches are rejected.

[[scripts/verify-release.mjs]] checks version agreement, allowed runtime imports and release contents, then verifies uploaded asset sizes and SHA-256 digests before the workflow publishes the draft. Lat validation runs locally before tagging.
