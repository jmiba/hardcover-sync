# Integration decisions and remaining work

Hardcover is the integrator for all reading, including physical books. Obsidian consumes its records. Kindle is one optional input, never the authority for the whole library.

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

The plugin implements authorization code with PKCE using `obsidian://hardcover-sync-auth` and Obsidian's public protocol handler. The verifier and state stay in memory in the vault that starts sign-in. The callback validates the returned state and issuer. The user has confirmed mobile sync works; routing with multiple vaults open remains unverified. The device grant remains a fallback option if callback routing proves unreliable. [Hardcover OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth.mdx)

The narrow read scopes to verify against the existing queries are `read:me:content` for the account ID, `read:library` for library entries and progress across all visibility levels, and `read:catalog:data` for direct book lookups. Check the full current GraphQL selection with those scopes on a live account. [Hardcover capability map](https://github.com/hardcoverapp/hardcover-docs/blob/main/capabilities.json)

Use Obsidian SecretStorage for the token pair and keep only non-secret settings in plugin data. Serialize refreshes and save the replacement pair together, since Hardcover rotates refresh tokens and replay can revoke the session. Revoke the session on disconnect. Preserve the current vault-to-account binding when an existing user connects with OAuth. Before submission, verify sign-in, a read-only preview, refresh and reconnect after revocation, plus redirect handling on desktop and mobile. [Hardcover OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth.mdx)

## Source references

- [Hardcover user-book schema](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/GraphQL/Schemas/UserBooks.mdx): status IDs, ratings, starred, reading dates, and progress relationships.
- [Obsidian secret storage guide](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Guides/Store%20secrets.md): secret picker and secret retrieval.
