# Integration decisions and remaining work

Hardcover is the integrator for all reading, including physical books. Obsidian consumes its records. Kindle is one optional input, never the authority for the whole library.

The user chose matching existing notes by Hardcover book ID or URL, creating missing notes in a configurable folder, and investigating direct Goodreads browser posting. Routine USB workflows were rejected. KOReader is acceptable if it provides reliable wireless sync, and Nextcloud Notes was selected for wireless highlights.

## Wireless Kindle branch

Intended path: Oasis running KOReader → Hardcover for status/progress/ratings → Obsidian. Separately, KOReader Export Highlights → Nextcloud Notes → the same Obsidian book note.

The existing [Hardcover KOReader plugin](https://github.com/billiam/hardcoverapp.koplugin) supports progress updates, ratings, and finished states. Its README documents linking each book/edition and optional automatic progress tracking. Reuse this instead of writing another on-device tracker.

[KOReader's Nextcloud Notes export](https://github.com/koreader/koreader/wiki/Nextcloud-notes) uses a server URL, username, and app password. Highlights require an export action in KOReader; this repository does not promise background upload for every new highlight. The Obsidian importer polls linked remote notes after reading sync or on command.

Not yet verified: Oasis generation and firmware, jailbreak eligibility, KOReader installation, book-format compatibility, actual wireless exports, and end-to-end progress. The existing Amazon reader's position is not automatically equivalent to KOReader progress. A jailbreak and change of reader have not been performed.

Do not derive completion from the position of the latest highlight. Do not write KOReader percentages into Hardcover page fields without edition-aware conversion. This plugin imports the progress pages Hardcover reports.

## Goodreads browser posting investigation

Goodreads has no supported public write API for a new integration. This plugin currently creates an optional local review queue; it never claims queued proposals have been delivered.

Potential adapter: a separate desktop browser companion using a visible, user-authenticated session. Match and pin the exact Goodreads book/edition ID before posting. Read the current shelf/rating, show the change, apply it, then verify the result before acknowledging the queued job. An interrupted or uncertain submission must be reconciled by reading current state before retrying.

[ShelfSync](https://github.com/Lyfts/ShelfSync) is an existing KOReader integration that documents Goodreads support and is useful implementation evidence to inspect before designing a companion. Sending only Kindle activity from ShelfSync would omit physical books, so the preferred general outbound source remains Hardcover. Its actual Goodreads implementation and current site compatibility have not been audited here.

Still required before implementing direct posting: inspect an authenticated Goodreads editing flow; determine the accepted rating precision (do not silently round Hardcover ratings); choose review-text scope; handle account expiry and bot challenges; and test idempotent writes. No account authentication, cookies, or external Goodreads writes have been requested or performed in this setup.

## Authentication and release

The first version is a personal development build. A personal Hardcover API token is selected through Obsidian SecretStorage. Tokens are never stored in plugin data.json, logged, committed, or requested in chat.

### OAuth for Community Plugins

Hardcover supports a public **Mobile, desktop, or CLI** client. Register one owned by the project in [Developer Apps](https://hardcover.app/account/developer-apps/new) and use its public client ID in the plugin. The app type is fixed after registration. The [live discovery document](https://api.hardcover.app/.well-known/oauth-authorization-server) advertises authorization code with S256 PKCE, device authorization, token refresh, and revocation. [Hardcover native OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth/Getting-Started-Device.mdx)

The first integration to test is authorization code with PKCE. Register `obsidian://hardcover-sync-auth` as the exact redirect URI and use Obsidian's public protocol handler to receive the callback from the system browser. Keep the verifier and state in memory in the plugin instance that started the attempt, verify the returned state and issuer, and test routing with multiple vaults open and on mobile before relying on the callback. If that callback proves unreliable, the device grant can use the system browser and poll Hardcover's token endpoint without a redirect or a local server. Keep the device grant disabled if browser callbacks are sufficient. [Hardcover OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth.mdx)

The narrow read scopes to verify against the existing queries are `read:me:content` for the account ID, `read:library` for library entries and progress across all visibility levels, and `read:catalog:data` for direct book lookups. Check the full current GraphQL selection with those scopes on a live account. [Hardcover capability map](https://github.com/hardcoverapp/hardcover-docs/blob/main/capabilities.json)

Use Obsidian SecretStorage for the token pair and keep only non-secret settings in plugin data. Serialize refreshes and save the replacement pair together, since Hardcover rotates refresh tokens and replay can revoke the session. Revoke the session on disconnect. Preserve the current vault-to-account binding when an existing user connects with OAuth. Before submission, verify sign-in, a read-only preview, refresh and reconnect after revocation, plus redirect handling on desktop and mobile. [Hardcover OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth.mdx)

## Source references

- [Hardcover user-book schema](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/UserBooks.mdx): status IDs, ratings, starred, reading dates, and progress relationships.
- [Nextcloud Notes API v1](https://github.com/nextcloud/notes/blob/main/docs/api/v1.md): note IDs, content, endpoints, and errors.
- [Obsidian secret storage guide](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Guides/Store%20secrets.md): secret picker and secret retrieval.
