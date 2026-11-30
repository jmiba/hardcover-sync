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
