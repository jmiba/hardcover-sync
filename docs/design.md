# Integration decisions and remaining work

Hardcover is the integrator for all reading, including physical books. Obsidian imports its records and can optionally write back personal rating, status, page progress, and reading date changes. Kindle is one optional input, never the authority for the whole library.

The user chose matching existing notes by Hardcover book ID or URL and creating missing notes in a configurable folder. Highlight importing is outside the plugin’s current scope.

## Wireless Kindle branch

Optional upstream path: Oasis running KOReader → Hardcover for status/progress/ratings → Obsidian. This plugin only consumes the records already stored in Hardcover.

The existing [Hardcover KOReader plugin](https://github.com/billiam/hardcoverapp.koplugin) supports progress updates, ratings, and finished states. Its README documents linking each book/edition and optional automatic progress tracking. Reuse this instead of writing another on-device tracker.

Not yet verified: Oasis generation and firmware, jailbreak eligibility, KOReader installation, book-format compatibility, and end-to-end progress. The existing Amazon reader's position is not automatically equivalent to KOReader progress. A jailbreak and change of reader have not been performed.

Do not derive completion from the position of the latest highlight. Do not write KOReader percentages into Hardcover page fields without edition-aware conversion. This plugin imports the progress pages Hardcover reports.

## Goodreads scope

Goodreads integration is deferred at the user's request because unofficial website access would add too much maintenance. The plugin has no Goodreads queue or posting adapter; its scope is Hardcover reading records in Obsidian.

## Authentication and release

The first version is a personal development build. A personal Hardcover API token is selected through Obsidian SecretStorage. Tokens are never stored in plugin data.json, logged, committed, or requested in chat.

### OAuth for Community Plugins

Hardcover supports a public **Mobile, desktop, or CLI** client. Register one owned by the project in [Developer Apps](https://hardcover.app/account/developer-apps/new) and use its public client ID in the plugin. The app type is fixed after registration. The [live discovery document](https://api.hardcover.app/.well-known/oauth-authorization-server) advertises authorization code with S256 PKCE, device authorization, token refresh, and revocation. [Hardcover native OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth/Getting-Started-Device.mdx)

The plugin implements authorization code with PKCE using `obsidian://hardcover-sync-auth` and Obsidian's public protocol handler. The verifier and state stay in memory in the vault that starts sign-in. The callback validates the returned state and issuer. The user has confirmed mobile sync works and, on 2026-12-05, confirmed authentication returns to the initiating vault rather than another vault with the plugin installed. Android-specific verification remains outstanding. The device grant remains a fallback option if callback routing proves unreliable. [Hardcover OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth.mdx)

The narrow read scopes to verify against the existing queries are `read:me:content` for the account ID, `read:library` for library entries and progress across all visibility levels, and `read:catalog:data` for direct book lookups. Check the full current GraphQL selection with those scopes on a live account. [Hardcover capability map](https://github.com/hardcoverapp/hardcover-docs/blob/main/capabilities.json)

Use Obsidian SecretStorage for the token pair and keep only non-secret settings in plugin data. Serialize refreshes and save the replacement pair together, since Hardcover rotates refresh tokens and replay can revoke the session. Revoke the session on disconnect. Preserve the current vault-to-account binding when an existing user connects with OAuth. Before submission, verify sign-in, a read-only preview, refresh and reconnect after revocation, plus redirect handling on desktop and mobile. [Hardcover OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth.mdx)

## Source references

- [Hardcover user-book schema](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/UserBooks.mdx): status IDs, ratings, starred, reading dates, and progress relationships.
- [Obsidian secret storage guide](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Guides/Store%20secrets.md): secret picker and secret retrieval.

## Implementation priorities informed by the other Hardcover plugin

The [Hardcover Community plugin](https://community.obsidian.md/plugins/hardcover) documents incremental fetching, a limited test sync, separate book and edition fields, and author or series grouping. These are useful design references. Hardcover Sync should keep matching notes by book ID or URL, preserve where users put their notes, and manage only designated properties and body sections.

### 1. Optimize repeat sync from measured costs

Performance instrumentation and persistent catalog caching with an explicit refresh are implemented. The [355-book live comparison](performance-catalog-cache-2026-12-01.md) reduced the median unchanged sync from 10.267 to 5.862 seconds (42.9%), with six GraphQL attempts instead of ten. Both forced-refresh controls retained ten attempts and roughly the original runtime. Fresh-vault creation and larger local-vault scanning still need separate measurements.

Hardcover Sync still downloads the whole library before planning changes and fetches missing, invalid, or expired catalog entries. Refresh catalog and sync bypasses the catalog cache. Continue recording request counts and stage times when testing larger libraries, fresh vaults, and optimization prototypes.

The other plugin filters library records by `user_books.updated_at` and documents keeping the prior checkpoint when a run fails. Treat that filter as a candidate optimization. Verify on a test account whether it catches progress-only edits to reading sessions, rating and status changes, rereads, cleared values, and edition changes. Catalog corrections and removed library entries need separate coverage. [Query builder](https://github.com/aliceinwaterdeep/obsidian-hardcover/blob/main/src/api/QueryBuilder.ts) · [Sync process](https://github.com/aliceinwaterdeep/obsidian-hardcover#sync-process)

Before shipping incremental fetching, compare its results with a full sync on the same inputs. An incremental batch needs a complete account-specific baseline to build `Reading lists.md` and reason about missing records. Keep a full reconciliation path for first runs, stale or invalid state, remote changes the filter cannot see, and local edits or configuration changes that affect matching or rendering. Advance the checkpoint only after a successful apply. Preview must leave it alone. Test tied timestamps, interrupted runs, removed entries, catalog-only updates, and retries. If completeness cannot be demonstrated, retain the current full library reads and catalog cache.

### 2. Review first-run preview with a live vault

The read-only preview now shows complete metadata totals for creates, updates, unchanged records, and conflicts. Groups show five entries initially with expansion to every remaining entry; conflicts appear first. It also shows the destination, matching properties, review changes and issues, skipped notes, and reading-list refresh. Validate the experience with a live first-run vault; automated integration tests verify complete planning, expansion and preservation. [Test sync documentation](https://github.com/aliceinwaterdeep/obsidian-hardcover#setup)

### 3. Explore additional edition and reread metadata

Metadata now follows the edition selected on the current library entry, with individual book-level fallbacks and fresh edition reads alongside cached book metadata. Book ID remains the note identity. ISBN, format, language, and reread summaries remain possible additions. Define their source when sessions use different editions or have no linked edition, and preserve existing mappings. [Template variables](https://github.com/aliceinwaterdeep/obsidian-hardcover#available-variables)

Author and series grouping can wait for a concrete use case. Automatic moving, renaming, and whole-body template regeneration would change the existing-note workflow. The current Markdown and Templater paths already cover custom layouts.

## Optional writeback to Hardcover

The first slice is implemented as **Publish review to Hardcover**. See [the review workflow](../README.md#publish-a-review) and [the implementation overview](../lat.md/sync.md#review-publishing). The official API uses `write:library` for the user-book update and `write:reviews` for the review fields. [Hardcover API specification](https://github.com/hardcoverapp/hardcover-sdk/blob/main/spec/01-api-surface.md)

Before a public release, verify OAuth consent and publication with a test account, including missing write permissions, existing reviews, visibility and spoiler handling, and an interrupted write. Review deletion remains a separate operation. Hardcover provides a read followed by a write rather than an atomic conditional update, so concurrent edits between those requests remain possible.

### Possible follow-ups

- **Personal reading records.** Rating, status, page progress and start/finish dates support bidirectional sync through one opt-in control with baseline comparison and explicit conflict choices. Session fields bind the selected reading session and its own edition. Selecting another edition, percentages and audiobook-time write-back remain possible extensions. [Hardcover SDK design](https://github.com/hardcoverapp/hardcover-sdk/blob/main/spec/03-sdk-design.md)
- **Shared catalog edits.** Defer adding or correcting shared book and edition records. Titles, descriptions, ISBNs, and publisher data affect other readers and use separate catalog scopes with role restrictions. If pursued, design a separate submission workflow. [Hardcover capability map](https://github.com/hardcoverapp/hardcover-docs/blob/main/capabilities.json)
