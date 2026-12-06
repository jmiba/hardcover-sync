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

Both settings hosts and search definitions omit Starred while retaining saved placements and custom names without triggering a save. Other metadata controls remain available.

### Review heading tests

[[src/review.test.ts]] verifies custom review headings, legacy compatibility, and consistent section boundaries for import and publishing.

The tests cover case and whitespace normalization, regex-like punctuation, duplicate custom and legacy sections, nested or fenced examples, safe insertion, repeat import, and local edits. Invalid heading prefixes, line breaks, and built-in section collisions are rejected; blank values use the default.

### Review heading settings tests

[[src/settings.test.mjs]] verifies the configurable heading control on both the legacy and searchable settings hosts.

Valid text is normalized and saved, invalid input retains the prior setting, and clearing the control restores the default. Search definitions expose the setting without enumerating the vault or creating controls.

### Review heading integration tests

[[src/sync-performance.test.mjs]] verifies that actual plugin sync uses custom headings for built-in notes and preserves compatible headings in custom templates.

Review imports populate the intended section and retain personal notes, repeat sync is stable, and the heading persists in saved settings. Changing the heading while a publishing preview is open cancels confirmation before further network requests, even when a legacy heading still matches. A heading change immediately before review import prevents the write and preserves its baseline.

### Body text escaping tests

[[src/core.test.ts]] verifies that body fields preserve ordinary ampersands and safely represent literal markup without HTML encoding artifacts.

The tests check that old managed blocks are repaired while properties and personal prose remain unchanged, and repeat sync is stable. A Markdown parse verifies that literal tags, entities, links, headings, and marker-like input remain text. Built-in title and subtitle headings use the same escaping.

### Performance measurement tests

[[src/performance.test.ts]] verifies request attribution, terminal-page counts, pacing, authorization retries, failed requests, and isolated snapshots with a controlled clock.

The tests distinguish request and wait durations from total stage time, and ensure the exported report contains no supplied secrets, titles, or account identifiers. Uncached first and repeat fetches download the same complete snapshot.

### Sync performance integration tests

[[src/sync-performance.test.mjs]] exercises the plugin's actual sync method against a synthetic in-memory vault and HTTP host.

It verifies preview performs no writes or account binding, initial apply and unchanged repeats count completed work separately, and failed apply retains partial writes. Busy calls do not generate measurements, history is bounded, and measurement adds no network requests.

### Sync preview tests

[[src/sync-performance.test.mjs]] exercises the rendered preview through the actual sync planner, with mixed actions beyond the sample limit, empty libraries, unchanged runs, and review conflicts.

Tests verify full totals, destination and matching properties, expansion to every change and conflict without duplicate rows, skipped-note and reading-list visibility, and preservation of notes and persisted state while previewing or expanding. Applying the same inputs confirms the planned create, update and conflict counts. [[src/core.test.ts]] verifies starred is omitted by the new default while explicit placeholders and saved implicit or aliased placements remain supported.

### Catalog cache tests

[[src/catalog-cache.test.ts]] compares cached and uncached library results, including complete pagination, fresh personal records, cleared values and review changes.

It verifies account and schema isolation, expiry, corrupt entries, missing metadata, explicit catalog corrections, pruning, and interrupted refreshes. Snapshots contain only catalog fields, do not alias callers' objects, and never modify a supplied cache.

### Catalog cache integration tests

[[src/sync-performance.test.mjs]] verifies persisted cache reuse across plugin instances and catalog corrections applied through explicit refresh.

Previews, failed refreshes, failed applies, and failed saves preserve the previous cache. A successful full-library sync prunes removed entries without deleting existing notes. Warm repeats avoid catalog requests while maintaining the same note output.

### Selected edition tests

[[src/api.test.ts]] verifies edition precedence and individual book-level fallbacks through the library query.

Coverage includes absent and unavailable editions, blank fields, unusable covers, missing or zero page counts, derived publication years, mismatched identities, and malformed metadata. Warm-cache tests compare cold results after edition switches, corrections, and clearing the selection, and ensure the book cache is never contaminated by edition values.

### Selected edition integration tests

[[src/sync-performance.test.mjs]] verifies edition changes through the actual plugin sync path with a warm catalog cache.

Preview leaves notes and cache untouched. Apply updates managed YAML and body fields in the existing file while preserving headings, personal text, reviews and baselines. Repeat sync writes nothing; clearing the selection restores book values without creating a duplicate note or making catalog requests.

## Navigation

Lat.md documents implemented behaviour in [[lat.md/lat.md]]. CodeGraph indexes source symbols; use it before searching or reading code to locate implementation and callers.

Run `codegraph sync .` after source changes. Generated indexes, build artifacts, the private dev vault, and Lat build caches are excluded from Git. The generated Lat instruction block and authoring skill remain owned by Lat tooling.

## Release packaging

Releases ship the compiled plugin, manifest, and styles as individual GitHub assets, with matching package, lockfile, manifest, and tag versions.

[[manifest.json]] declares Obsidian 1.11.5 or later and mobile support. The plugin uses browser APIs and Obsidian APIs at runtime; Node is used only for development and builds. [[README.md]] documents installation, account requirements, and network access.

The current submission assessment and outstanding live checks are maintained in [[docs/community-submission.md]], outside the implemented-state graph.

[[.github/workflows/release.yml]] builds a version tag using pinned actions and Node, runs lint, tests and the production build, and attests the three release assets through GitHub Actions. Dispatches against branches are rejected.

[[scripts/verify-release.mjs]] checks version agreement, allowed runtime imports and release contents, then verifies uploaded asset sizes and SHA-256 digests before the workflow publishes the draft. Lat validation runs locally before tagging.
