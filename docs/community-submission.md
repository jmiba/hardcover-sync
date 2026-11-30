# Community submission assessment

Version 0.1.8 is a prerelease with the built-in book layout and default YAML mapping. It is packaged for beta testing; a final live acceptance pass is recommended before Community submission.

## Prepared

- Public source repository, MIT license, and README with installation and usage instructions.
- Manifest ID `hardcover-sync`, name `Hardcover Sync`, description, author, minimum app version, and mobile flag.
- Matching package, lockfile, manifest, and release tag versions; release assets `main.js`, `manifest.json`, and `styles.css`.
- Read-only Hardcover OAuth scopes with PKCE; credentials in Obsidian SecretStorage. A personal token remains available as an alternative.
- README disclosure of the Hardcover account requirement, Hardcover network requests, external cover images, and vault storage. No client telemetry or automatic plugin updating.
- Runtime uses Obsidian and browser APIs rather than Node/Electron. The SecretStorage APIs used are available before the declared minimum Obsidian version.
- Local validation runs ESLint, 28 unit tests, TypeScript compilation, production build, and Lat graph validation.

## Confirmed live checks

The user confirmed that mobile sync works. The mobile platform was not specified in that confirmation; earlier iOS browser sign-in was also confirmed.

## Outstanding acceptance checks

- Install the published assets in a clean test vault and confirm the removed Goodreads and highlight controls are absent.
- Run a live Hardcover preview, initial sync, and repeat sync; verify personal content and existing highlights survive. Synthetic tests cover preservation and repeat planning, but do not replace the live pass.
- Exercise a live access-token refresh, disconnect/revocation, and reconnect. These paths have automated tests; end-to-end verification remains outstanding.
- Record Android-specific and multi-vault callback checks separately; the general mobile sync path has been confirmed by the user.
- Review the directory's automated scanner results once submitted. The current local linter reports one advisory warning: the settings tab does not implement the optional declarative settings-search API.

## Submission route

Ensure the default branch contains the manifest for the intended release and that the matching GitHub release has its required assets. In the [Community directory](https://community.obsidian.md), sign in with an Obsidian account, link the repository owner's GitHub account, and add the plugin. Submission is a separate action from publishing the GitHub prerelease.

The plugin has not been submitted or approved. No live-account test results are inferred from the unit tests.

## Official references

- [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)
- [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Manifest reference](https://docs.obsidian.md/Reference/Manifest)
