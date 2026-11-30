# Community submission assessment

Version 0.1.9 prepares the Hardcover-only plugin for Community submission, with user-facing documentation, the built-in book layout, and no offline demo mode. The directory review has not yet run.

## Submission details

| Field | Value |
| --- | --- |
| GitHub repository URL | `https://github.com/jmiba/hardcover-sync` |
| Owner | Your personal Community profile connected to GitHub account `jmiba` |
| Plugin ID | `hardcover-sync` |
| Name | Hardcover Sync |
| Description | Sync reading lists, ratings, and progress from Hardcover. |
| Version | `0.1.9` |
| Minimum Obsidian version | `1.11.5` |
| Platforms | Desktop and mobile |
| License | MIT |
| Release | [0.1.9](https://github.com/jmiba/hardcover-sync/releases/tag/0.1.9) |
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
- README disclosure of the Hardcover account requirement, Hardcover network requests, external cover images, and vault storage. No client telemetry or automatic plugin updating.
- Runtime uses Obsidian and browser APIs rather than Node/Electron. The SecretStorage APIs used are available before the declared minimum Obsidian version.
- Local validation runs ESLint, 28 unit tests, TypeScript compilation, production build, and Lat graph validation.

## Confirmed live checks

The user confirmed that mobile sync and the built-in layout work. The mobile platform was not specified in that confirmation; earlier iOS browser sign-in was also confirmed.

## Outstanding acceptance checks

- Install the published assets in a clean test vault and confirm the removed Goodreads and highlight controls are absent.
- Run a live Hardcover preview, initial sync, and repeat sync; verify personal content and existing highlights survive. Synthetic tests cover preservation and repeat planning, but do not replace the live pass.
- Exercise a live access-token refresh, disconnect/revocation, and reconnect. These paths have automated tests; end-to-end verification remains outstanding.
- Record Android-specific and multi-vault callback checks separately; the general mobile sync path has been confirmed by the user.
- Review the directory's automated scanner results once submitted. The current local linter reports one advisory warning: the settings tab does not implement the optional declarative settings-search API.

## Submission route

1. Open [community.obsidian.md](https://community.obsidian.md) and sign in with your Obsidian account.
2. In your Community profile, connect GitHub account `jmiba` if it is not already connected.
3. Open **Plugins → New plugin** and enter the repository URL from the table above. Choose your personal profile as owner.
4. Review the Developer policies and the commitment to maintain, transfer, or remove the plugin. These are the owner’s attestations.
5. Select **Submit** to start the directory review, inspect the scanner results, and address any reported errors.
6. Review the listing description and select **Publish** when you want the listing public. The plugin becomes installable after publication with review errors resolved.

The default-branch manifest and matching GitHub release must be available before Submit. Passing local tests or publishing the GitHub release does not publish the directory entry.

The 0.1.9 release includes removal of the offline demo. README-only edits can be committed without incrementing the plugin version; changes to installed plugin files require another rebuilt release.

This preparation does not submit the directory entry, attest to the owner’s maintenance commitment, or select Publish. Check directory approval and scanner results in the owner’s account. No live-account test results are inferred from the unit tests.

## Official references

- [Set up and claim](https://docs.obsidian.md/community-directory/set-up-and-claim)
- [Submit your plugin](https://docs.obsidian.md/plugins/releasing/submit-plugin)
- [Developer policies](https://docs.obsidian.md/community-directory/developer-policies)
- [Submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins)
- [Manifest reference](https://docs.obsidian.md/Reference/Manifest)
