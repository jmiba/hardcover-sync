# Community submission assessment

Version 0.2.0 addresses the settings-search warning and adds GitHub build attestations. The directory review of 0.1.9 completed successfully, with warnings and recommendations described below.

## Submission details

| Field | Value |
| --- | --- |
| GitHub repository URL | `https://github.com/jmiba/hardcover-sync` |
| Owner | Your personal Community profile connected to GitHub account `jmiba` |
| Plugin ID | `hardcover-sync` |
| Name | Hardcover Sync |
| Description | Sync reading lists, ratings, and progress from Hardcover. |
| Version | `0.2.0` |
| Minimum Obsidian version | `1.11.5` |
| Platforms | Desktop and mobile |
| License | MIT |
| Release | [0.2.0](https://github.com/jmiba/hardcover-sync/releases/tag/0.2.0) |
| Icon available in repository | `assets/hardcover-sync-icon.png` |
| Support | [GitHub issues](https://github.com/jmiba/hardcover-sync/issues) |

The directory reads the ID, name, description, version, and platform flag from the default branch’s manifest. The initial form requires the repository URL and the Community owner.

## Suggested listing text

Bring your Hardcover library into Obsidian. Create and update book notes with reading status, ratings, dates, progress, covers, descriptions, and genres. Keep your personal writing alongside the imported information, use the built-in layout, or choose your own Markdown or Templater template.

Hardcover is the source: updates flow into Obsidian, and edits in Obsidian are not sent back. A Hardcover account and Obsidian 1.11.5 or later are required. Browser sign-in uses read-only access; a personal API token is also supported.

## Prepared

- Public source repository, MIT license, and user-oriented README covering installation, connection, sync, customization, troubleshooting, and privacy. Community installation is conditional; BRAT remains documented for beta releases.
- Manifest ID `hardcover-sync`, name `Hardcover Sync`, description, author, minimum app version, and mobile flag.
- Matching package, lockfile, manifest, and release tag versions; release assets `main.js`, `manifest.json`, and `styles.css`.
- Read-only Hardcover OAuth scopes with PKCE; credentials in Obsidian SecretStorage. A personal token remains available as an alternative.
- README disclosure of the Hardcover account requirement, Hardcover network requests, external cover images, vault storage, local note scanning, and optional sign-in link copying. No client telemetry or automatic plugin updating.
- Runtime uses Obsidian and browser APIs rather than Node/Electron. The SecretStorage APIs used are available before the declared minimum Obsidian version.
- Local validation runs ESLint, 31 unit tests, TypeScript compilation, production build, release packaging checks, and Lat graph validation.
- Settings support Obsidian's search API on 1.13 and later, with a shared fallback for older supported versions. Lint reports no warnings.
- A tag-based GitHub Actions workflow builds and attests all three release assets, verifies uploaded checksums, and publishes the release.

## Confirmed live checks

The user confirmed that mobile sync and the built-in layout work. The mobile platform was not specified in that confirmation; earlier iOS browser sign-in was also confirmed.

Version 0.2.0 loaded successfully in the isolated vault on Obsidian 1.15.1. The settings panel retained its existing connection and mappings, and searching for `hardcover_genres` found and focused the Genres controls.

## Directory scanner findings

The 0.1.9 review passed dependency checks, vault read/write checks, and reproducible build verification; the scanner reproduced `main.js` byte for byte. Its settings-search warning and deprecated display-call recommendations are addressed by 0.2.0. The release workflow supplies the missing build attestations; verify the new release and review results before publication.

The 0.2.0 release workflow completed successfully. All three downloaded assets match the local build and pass `gh attestation verify`. The Community directory accepted 0.2.0 for a new scan; its review is pending and the listing remains a draft.

The vault-enumeration and clipboard recommendations describe necessary, disclosed capabilities. Sync enumerates local Markdown files to locate existing book notes by Hardcover ID or URL across the vault, skipping exclusions before reading note contents. It does not send those contents to Hardcover. The mobile sign-in modal writes its authorization link to the clipboard only when the user presses **Copy sign-in link**; it never reads the clipboard. Removing either capability would remove existing functionality.

## Outstanding acceptance checks

- Install the published assets in a clean test vault and confirm the removed Goodreads and highlight controls are absent.
- Run a live Hardcover preview, initial sync, and repeat sync; verify personal content and existing highlights survive. Synthetic tests cover preservation and repeat planning, but do not replace the live pass.
- Exercise a live access-token refresh, disconnect/revocation, and reconnect. These paths have automated tests; end-to-end verification remains outstanding.
- Record Android-specific and multi-vault callback checks separately; the general mobile sync path has been confirmed by the user.
- Review the directory's scanner results for 0.2.0, including its attestations. Capability recommendations may remain because note matching and link copying are intentional.

## Submission route

1. Open [community.obsidian.md](https://community.obsidian.md) and sign in with your Obsidian account.
2. In your Community profile, connect GitHub account `jmiba` if it is not already connected.
3. Open **Plugins → New plugin** and enter the repository URL from the table above. Choose your personal profile as owner.
4. Review the Developer policies and the commitment to maintain, transfer, or remove the plugin. These are the owner’s attestations.
5. Select **Submit** to start the directory review, inspect the scanner results, and address any reported errors.
6. Review the listing description and select **Publish** when you want the listing public. The plugin becomes installable after publication with review errors resolved.

The default-branch manifest and matching GitHub release must be available before Submit. Passing local tests or publishing the GitHub release does not publish the directory entry.

The offline demo was removed in 0.1.9. README-only edits can be committed without incrementing the plugin version; changes to installed plugin files require another rebuilt release.

The directory entry exists as a draft with a completed 0.1.9 review. Publishing a GitHub release does not select **Publish** for that listing. Check the new scanner results in the owner's account before publishing. No live-account test results are inferred from the unit tests.

## Official references

- [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)
- [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)
- [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Manifest reference](https://docs.obsidian.md/Reference/Manifest)
