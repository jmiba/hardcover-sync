# Development

The repository has a TypeScript Obsidian plugin, an esbuild bundle, native Node tests, and local Lat.md and CodeGraph integration.

## Isolated vault

The setup script in [[scripts/dev-vault.mjs]] installs the built plugin in a dedicated ignored vault with synthetic book notes and offline demo mode enabled.

The vault stays under the repository and never copies credentials or content from personal vaults. Re-running setup updates plugin artifacts while preserving notes and settings. An ownership marker and symlink checks protect against accidentally targeting another vault.

Builds copy plugin artifacts into an existing owned dev vault. Watch mode supports iteration, with plugin reload required in Obsidian. The seeded note represents a physical book and contains personal metadata and prose to verify preservation.

## Validation

The local check runs [[eslint.config.mjs|Obsidian's recommended ESLint rules]], the unit tests, the production build and Lat validation.

[[src/core.test.ts]] covers note identity, conflict handling, cleared ratings, paused books, property and path validation, highlight replacement, and Goodreads outbox behaviour.

[[src/api.test.ts]] covers account scoping, pagination, partial GraphQL failure, incomplete metadata, and Nextcloud endpoint and response validation. These tests use synthetic data; they do not verify a real Hardcover account, Nextcloud deployment, or Kindle.

An Obsidian UI smoke test verified settings, a read-only demo preview, two new notes, one existing physical-book note updated to read with rating and star, and preservation of personal content. A repeat sync reported no created or updated book notes.

## Navigation

Lat.md documents implemented behaviour in [[lat.md/lat.md]]. CodeGraph indexes source symbols; use it before searching or reading code to locate implementation and callers.

Run `codegraph sync .` after source changes. Generated indexes, build artifacts, the private dev vault, and Lat build caches are excluded from Git. The generated Lat instruction block and authoring skill remain owned by Lat tooling.
