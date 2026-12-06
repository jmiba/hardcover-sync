# Reading integration

Hardcover supplies reading records from every format, including physical books.

## Reading notes

[[src/core.ts#planSync]] matches notes across the vault outside excluded folders by a configured Hardcover book ID or canonical URL and creates missing notes for the three primary reading states.

[[src/settings.ts#VaultFolderPicker]] selects the destination and exclusions from existing vault paths. [[src/core.ts#isInFolder]] applies exclusions before book matching reads files, including subfolders. The destination must be outside the exclusions.

Duplicate identities, contradictory identifiers, and occupied destinations produce conflicts. Existing paused, unfinished, or ignored books are updated without creating new notes for those states. Missing remote books never delete local notes.

[[src/book-template.ts#scanBookNote]] skips invalid YAML and reports the note path during manual sync and preview. The skipped path still counts as occupied. A Hardcover ID or URL in the skipped YAML can also prevent a duplicate note from being created.

The sync changes managed YAML and marked body sections. Previously imported highlight blocks and legacy link properties remain intact as unmanaged note content. Personal prose outside those sections, unrelated properties, filenames, and folder placement remain under the user's control. Numeric ratings and the separate starred flag are distinct.

## Metadata layout

[[src/book-layout.ts#bookOutput]] writes the book ID in YAML and places each optional field in YAML, in a marked body section, in both, or only at explicit placeholders.

[[src/book-layout.ts#DEFAULT_METADATA_LAYOUT]] places subtitle and starred at placeholders only and the description only in the body; authors, cover, and genres use both YAML and body blocks. Other fields default to YAML. Saved layouts, including their custom names and legacy implicit YAML placements, are kept on upgrade. The API's starred flag remains available explicitly, but its current interface meaning is unverified.

YAML names can be customized. Saved managed names allow later renaming or removal without guessing from unrelated properties. Existing vaults start from the legacy names. A shared placeholder sets where the book info section appears. Sync reports malformed marker pairs as conflicts.

## Sync preview

[[src/sync-preview.ts#SyncPreviewModal]] shows complete book totals for metadata and reading fields, plus bounded samples of the full library plan.

Each book contributes once to creates, updates, unchanged or conflicts, before display limits. Note-level and reading-field conflicts count their union of books, taking precedence over updates or unchanged; upload-only books count as updates. Books with field conflicts can still have other valid changes. A separate reading-field summary counts uploads, downloads and conflicting fields, with the number of books affected by those field conflicts.

Structured directions from the complete reading plans supply these totals without parsing display text. Conflicts appear first with their paths and reasons. Each nonempty group shows five entries and a disclosure loads all remaining entries once. Review changes and issues, and skipped invalid YAML notes, use separate groups; reviews remain excluded from book totals and can affect otherwise unchanged notes.

[[src/main.ts#HardcoverSync#sync]] supplies the complete plan, destination and identity property names. Preview validates the reading-list destination and shows its refresh separately, while leaving notes, account binding, managed keys, review baselines, and persisted catalog cache untouched. Expanding groups performs no vault or network operations.

## Bidirectional reading fields

[[src/reading-sync.ts#planReadingSync]] reconciles rating, status, page progress, start date and finish date against confirmed shared values when sync-back is enabled.

Sync-back defaults off. Enabled fields read their mapped YAML property; managed body displays follow it. [[src/reading-sync.ts#readingValue]] validates numeric ratings, canonical statuses, whole page counts and actual calendar dates. Explicit null clears a nullable value; removing a previously baselined property, invalid values, or non-YAML placement blocks the note without overwriting it.

Baselines bind account, library entry, note path, and property name. Local-only edits upload, remote-only edits download, and equal values establish agreement. Divergent edits and initial mismatches retain local values and become field conflicts while other valid fields continue. [[src/reading-modal.ts#ReadingConflictsModal]] records a local or remote choice for the next sync; the planner accepts it only while both values and identity still match. Manual sync opens the dialog; polling reports counts without opening field-conflict dialogs.

[[src/main.ts#HardcoverSync#setReadingWriteback]] clears baselines for a field whose write-back selection changes. Note recreation imports current remote values and establishes fresh baselines after creation. Preview renders planned directions and values without saving choices, baselines, upload intentions, or note changes. Reviews retain their separate publishing workflow.

All reading dates and progress come from the same selected session, in both import-only and bidirectional modes. Conflict choices apply once; subsequent edits use normal baseline comparison.

## Sync-back control

[[src/main.ts#HardcoverSync#setSyncBack]] enables or disables write-back for all five reading fields through one settings toggle.

[[src/settings.ts#HardcoverSettings#rows]] exposes Sync back to Hardcover on both supported settings hosts. It defaults off. Existing partial per-field selections remain active without expansion until the switch changes; the description identifies that saved subset and explains how to enable all fields. Changing the switch sets all five selections together and clears baselines only for selections that changed. Review publishing remains separate.

## Reading session selection

[[src/api.ts#readingSessionData]] chooses the single started, unfinished session, otherwise the most recent session, for every library import.

The library query always fetches the latest session and up to two open sessions without relying on library-selected edition metadata or cached catalog fields. Both dates and progress use that one session even with sync-back off. Missing session dates stay null; book-level first-started and last-read aggregates are never used as fallbacks. Multiple open sessions block note application in either mode. Session ownership, edition-to-book identity, calendar dates and progress types are validated before planning. No sessions are automatically created or selected from older history.

Enabled session fields read their session-specific value, including null when no session exists. Existing differences on opt-in require reconciliation. Baselines and choices include the session ID and its own edition ID. A changed session or edition imports remote values only when the old local value was untouched; pending edits require a fresh choice that explicitly targets the displayed session. With no session, only accepting the remote value is available for divergent fields.

[[src/reading-sync.ts#sessionWriteIssue]] rejects reversed dates, progress without an open session, audio or unknown page formats, and progress beyond a known edition page count. Progress can accompany an explicit start or finish-date clearing on the same session. Dates on the most recent completed session may be corrected or cleared explicitly. The conflict dialog shows session identity and dates and disables unsupported local choices.

## Reading session writes

[[src/api.ts#HardcoverClient#updateSession]] updates selected page-progress and date properties on one verified session with a single mutation attempt.

Uploads use the existing library write permission. Date edits use local YYYY-MM-DD values without timezone conversion; explicit finish dates set day precision and clearing sets unknown precision. No edition, status or journal fields are sent with session edits. Hardcover may generate journal entries or completion status as a side effect; later sync imports its resulting status normally.

[[src/main.ts#HardcoverSync#sync]] sends book-level and session-level upload groups separately, checking the account, values, session and edition again before each group. A preceding status mutation that changes the session or edited remote value defers the session group and retains local edits for reconciliation. Each group's intent and confirmation are persisted separately so partial success never requires replaying an already confirmed group.

Preview lists each field's direction, values and selected session without writing notes, remote records, baselines, or pending intentions. Session mutations use the same failed/uncertain upload protection as rating and status. Atomic remote compare-and-set is unavailable, so remote edits in the final read/write interval remain possible.

## Conflict dialog lifecycle

[[src/reading-modal.ts#ReadingConflictsModal#onOpen]] shows save progress and closes the dialog after its last conflict choice is saved successfully.

Both buttons for a row are disabled while saving and remain disabled after success. Failed saves restore both buttons for retry. A Close button dismisses unresolved choices; late save completions do not revive or update dismissed dialogs. Choices still apply only on the next sync.

[[src/main.ts#HardcoverSync#sync]] combines other sync issues into the conflict dialog and replaces its previous sync result dialog before opening another. The conflict list scrolls separately so the Close button remains accessible. Plugin unload closes the active sync dialog.

## Reading field writes

[[src/api.ts#HardcoverClient#updateReading]] sends only the selected rating and status properties, verifies the returned account, entry and values, and never retries a mutation automatically.

[[src/main.ts#HardcoverSync#sync]] checks the current account and re-fetches the target entry before upload, then checks credentials, permissions, settings, note identity and properties immediately before sending. Hardcover exposes a read followed by a write; a concurrent remote edit between them cannot be prevented atomically.

The account binding and pending intent are persisted before sending. Confirmed uploads advance their baselines; downloads advance only after note application. Failed or uncertain uploads skip note application and remain pending. A later sync accepts the intended remote value as confirmation; otherwise it requires a conflict choice before retrying. Partial successes survive later failures. The dashboard uses confirmed remote values, including successful uploads.

[[src/oauth.ts#HardcoverOAuth#begin]] adds library write access when any reading field is enabled, requesting review write access only for review publishing. Existing read-only connections must reconnect. Personal tokens require the same library permission. Plugin data holds field baselines, session identities, conflict choices and pending intentions without credentials.

## Field placeholders

[[src/book-layout.ts#renderBookBody]] refreshes individually placed fields after template creation and on later syncs while preserving the surrounding text.

Each placeholder refers to a stable Hardcover field, independent of YAML naming. The Placeholder only placement writes the value only where a placeholder appears. A field explicitly placed in the body is left out of the shared book info section. Marker pairs persist when values are empty.

[[src/preview-markers.ts#hideSyncMarkers]] hides Hardcover sync marker lines in Live Preview. Source mode keeps the comments available for moving or repairing managed blocks.

Field blocks use a single blank line between neighboring content blocks and avoid padding inside the markers. Live Preview keeps the editor's line breaks available for heading styling.

[[src/book-layout.ts#escapeMarkdown]] keeps ordinary ampersands as plain text and uses Markdown backslashes for markup characters instead of generating HTML entities. Literal entity-like input is escaped to preserve its text. Managed fields rendered by older versions are repaired by the next sync; personal text and YAML values are unaffected. The same escaping applies to new built-in title and subtitle headings.

## Book templates

[[src/book-template.ts#prepareBookTemplate]] selects plain Markdown or Templater when the sync plan calls for new book notes.

The selected source file is skipped during vault matching. Plain Markdown merges the template's YAML with Hardcover properties before creation. Templater executes its creation routine first, then Hardcover properties are added to the resulting file. Preview validates configuration without executing the template. Later syncs leave template content and personal YAML values in place.

When Templater's automatic creation trigger is enabled, the destination must be excluded from that trigger so the selected template runs once.

## Built-in book template

[[src/book-layout.ts#defaultBookTemplate]] creates new notes with title, optional subtitle, authors, cover, a description section, and genres. Its empty review section uses the configured heading and appears immediately before My notes.

Title and subtitle headings are escaped creation-time values. Authors, cover, description, and genres use individual placeholders that refresh on sync. Existing note bodies are preserved; the built-in template is used only when no template file is selected.

## Templater book data

[[src/template-book.ts#TemplateBookContext]] exposes a copy of the Hardcover record to the active Templater book template while the matching note is being created.

The record is available independently of YAML placement. The context is scoped to the source and target files and cleared when rendering finishes or fails. Templates use raw values for initial formatting and emit field placeholders for values that need later refresh. Normal sync refreshes the blocks without invoking Templater again.

## Hardcover API

[[src/api.ts#HardcoverClient]] fetches the signed-in user's complete library before planning note changes, using keyset pagination and cached or separately fetched book metadata.

The catalog query supplies subtitle, description, page count, publication date and year, the HTTPS cover URL and the names in Hardcover's Genre category. The metadata layout applies these independently of personal tags.

The library query supplies `date_added` independently of current reading status. It represents when the book entered the library, including saves made as Want to Read.

Queries are scoped to the authenticated user, paced to avoid request bursts, and rejected on HTTP or GraphQL errors, invalid values, or incomplete catalogue data. Authentication uses either OAuth or a personal API token from Obsidian SecretStorage.

## Selected editions

[[src/api.ts#applyEdition]] overlays the edition selected on the current library entry onto book metadata without changing the note's book identity.

The live library query includes the entry's edition ID and edition details. Nonblank title and subtitle, nonempty contributors, positive page count, HTTPS cover, publication date, and publication year take precedence over book values. Missing values fall back individually; a missing edition year can be derived from its publication date. Description and genres remain book-level because the edition schema has no description and genres classify the work.

No selection or an unavailable edition uses book metadata. A returned edition must match both the selected ID and parent book; inconsistent identities or malformed typed values fail the library fetch before note writes. Book IDs, book URLs, existing filenames, personal text, reading records, and review baselines retain their existing handling. Existing static template headings are preserved; managed fields refresh with the resolved metadata.

Edition details are fetched within library pages on every sync, including previews, and are never written into the book catalog cache. Changing or clearing an edition therefore takes effect on the next sync without additional GraphQL requests or a catalog refresh. Historical reading-session editions do not override the current library selection.

## Performance measurement

[[src/performance.ts#SyncPerformance]] measures each sync or preview using a monotonic clock, with separate account, library, catalog, local scan, planning, and apply stages.

[[src/api.ts#HardcoverClient#library]] switches fetch stages for each batch, including the final empty library page. GraphQL attempts, one-time authorization retries, actual request durations, and actual pacing waits are counted separately. Request and pacing times are included within stage elapsed time, not added to it. OAuth token acquisition and refresh contribute to elapsed time; OAuth endpoint requests are not included in GraphQL counts. Catalog time includes cache lookups and normalization of each batch. Reports distinguish hits, misses and forced refresh runs.

[[src/main.ts#HardcoverSync#sync]] records scanned and skipped Markdown files, fetched books, planned changes, and completed note, review, and reading-list writes. Planning includes template validation and preview review checks. Apply includes review imports and state saves. Failure records retain their current stage and partial counts, without error text or note content. Preview measures fetching, scanning, and planning without applying changes or binding the vault.

The plugin retains the latest ten reports in memory until reload. [[src/main.ts#PerformanceReportModal]] exposes them through the Show sync performance command, with copying only on request. Measure sync performance runs a preview and opens the report. Reports contain no tokens, account or book IDs, titles, paths, note content, or remote responses, and are not sent anywhere automatically.

## Catalog caching

[[src/catalog-cache.ts#CatalogCache]] reuses validated catalog metadata for the authenticated account while every sync still fetches the complete current library and personal reading records.

The cache holds only book-level ID, title, slug, authors, and catalog fields. Status, ratings, starred flags, dates, progress, opted-in reviews, and selected edition metadata always come from live library pages. [[lat.md/sync#Reading integration#Selected editions]] describes the uncached edition overlay. Entries expire after [[src/catalog-cache.ts#CATALOG_CACHE_MAX_AGE_MS|the cache lifetime]]. Unsupported schemas, another account, invalid entries, and future timestamps cause misses; missing entries are fetched in the current page's catalog batch. A failed catalog request is not replaced with stale data.

[[src/api.ts#HardcoverClient#library]] builds a separate candidate cache containing only books present in the complete library. [[src/main.ts#HardcoverSync#sync]] saves it in plugin data only after applying a successful sync, reverting the in-memory cache if that save fails. Previews and failed runs retain the previous cache. Cached values are validated and copied before use; personal fields and unknown stored properties are discarded.

The Refresh catalog and sync command bypasses all cached entries and applies fresh metadata through the normal note-preserving sync path. Normal syncs and previews may show catalog corrections only after expiry or explicit refresh. The cache survives reloads in the vault's plugin data and follows any backup or sync of that file.

## Hardcover OAuth

[[src/oauth.ts#HardcoverOAuth]] uses the browser authorization-code flow with PKCE and exchanges a callback only when its state and issuer match the pending sign-in.

OAuth credentials stay in Obsidian SecretStorage. Refreshes share an in-flight request and replace the stored pair together. An uncertain exchange requires reconnecting to avoid replay of the rotating refresh token. Disconnect revokes the session.

[[src/oauth.ts#resolveOAuthClientId]] supplies the built-in public registration unless the vault specifies a custom client ID.

[[src/main.ts#HardcoverSignInModal]] gives mobile users a direct authorization link and a way to copy it into their browser after PKCE setup.

[[src/main.ts#HardcoverSync]] verifies the account against the vault's existing binding before storing OAuth credentials. The sync client retries an unauthorized OAuth request once with a refreshed token. Existing personal-token configurations retain their authentication method.

## Plugin lifecycle

[[src/main.ts#HardcoverSync]] provides manual sync, a read-only preview, and optional polling while Obsidian is open.

Polling starts disabled. Concurrent sync operations are rejected, and unloading stops the timer and subsequent note writes. The first successful sync binds the vault to one Hardcover account. Preview and sync both read the authenticated account’s actual library.

Loading saved state retains the account binding, settings, and managed metadata keys. Only settings present in the current defaults are loaded; retired demo and integration settings and Goodreads queue data are discarded on the next save.

## Searchable settings

[[src/settings.ts#HardcoverSettings]] exposes searchable settings on Obsidian 1.13 and later while keeping the same controls available on older supported versions.

Definitions include field IDs and connection aliases for search. Collecting them creates no DOM, reads no vault files, and makes no network requests. The refresh path uses Obsidian's API version check before calling the settings update API. Older hosts render the same rows through the display fallback. The minimum supported version remains 1.11.5.

[[src/settings.ts#HardcoverSettings#rows]] omits Starred from metadata mappings and searchable definitions because its current Hardcover interface purpose is unverified. Rendering or refreshing either settings host leaves saved Starred placements and names untouched; explicit field placeholders remain supported.

The connection and exclusions renderers reuse their child containers when Obsidian refreshes an existing row. A review toggle refreshes the connection text without appending another copy of the controls.

## Review publishing

The manual review command publishes one previewed section from a linked book note to the bound Hardcover account. The publishing setting defaults to off.

[[src/main.ts#HardcoverSync#addReviewMenuItem]] offers the same action in the open Markdown note's file and editor menus. It checks the configured book ID or URL from the note locally and skips templates and excluded files.

[[src/review.ts#reviewDraft]] validates the note identity and extracts the top-level review section using Markdown heading boundaries. [[src/api.ts#HardcoverClient#reviewTarget]] resolves one existing entry in the signed-in library and loads the current review. [[src/review-modal.ts#ReviewPreviewModal]] shows the destination, the current and outgoing text, and the spoiler flag.

[[src/oauth.ts#canPublishReviews]] checks the required scopes for browser connections. Opting in requests both scopes at the next sign-in, and scope changes reported during refresh are respected. Personal tokens require both write permissions on Hardcover.

[[src/review.ts#confirmReview]] rechecks the account and entry before applying the preview. Changed remote content requires another confirmation. Local draft changes and closed previews stop the send. [[src/api.ts#HardcoverClient#publishReview]] updates only review fields and does not retry an uncertain write. [[src/review.test.ts]] covers draft boundaries, target matching, stale previews, and write failures.

The preview tracks its own active state through open and close hooks. While a request is pending it shows progress. It closes after confirmed publication or when the review already matches. If the mutation response cannot confirm the write, the plugin checks the same entry once without resending the mutation.

## Review section headings

[[src/review-heading.ts#reviewHeadingText]] validates the shared heading setting used by import, publishing, and built-in note creation.

[[src/review-heading.ts#DEFAULT_REVIEW_HEADING]] supplies the default when the setting is absent or blank. Input is heading text without the Markdown prefix, on one line. The level remains two; names that collide with the built-in personal-notes or book-info headings are rejected.

[[src/review.ts#reviewSection]] recognizes the configured heading plus My review and Review, ignoring case and spacing differences. It parses top-level Markdown headings and excludes nested or fenced examples. Multiple matching sections are ambiguous, including custom and legacy headings in the same note. An existing recognized heading is preserved, and other custom headings are not automatically renamed.

[[src/settings.ts#HardcoverSettings#rows]] exposes the setting in both settings APIs and saves only valid values. [[src/main.ts#HardcoverSync#previewReview]] cancels a publishing preview if the heading setting changes. Sync captures the heading for one operation and stops subsequent review imports if it changes before apply, leaving edit-protection baselines intact.

## Review import

The separate import setting defaults to off. When enabled, regular sync reads the signed-in account’s review Markdown into a recognized level-two review section of matched book notes.

New sections use the configured review heading, defaulting to [[src/review-heading.ts#DEFAULT_REVIEW_HEADING]]. Import and publishing retain compatibility with My review and Review sections, preserving their headings. Multiple matching sections are treated as ambiguous.

[[src/api.ts#HardcoverClient#library]] fetches review fields with the account’s library records. [[src/review.ts#planReviewImport]] adds or fills an empty section on first import and updates an existing section only if it matches the last synchronized fingerprint. Fingerprints are stored per account and book, and matching local and remote text establishes a baseline without rewriting the note.

When Hardcover's Markdown field is empty, the library reader falls back to older review text, converts sanitized HTML, or extracts text from Slate editor data. When none of those fields supplies readable text, sync reports the review as unavailable.

Local drafts and cleared sections are preserved. Diverging local and remote text is reported for manual reconciliation. Missing Hardcover reviews leave local text intact. Markdown that would escape the section is skipped and reported. Preview reports imports without writing. Publishing local edits remains a separate confirmed command.

When [[src/main.ts#HardcoverSync#sync]] creates a missing book note, it drops the review fingerprint from the previous note after successful creation. Review import then applies first-import rules to the new note, including protecting a nonempty template section.
