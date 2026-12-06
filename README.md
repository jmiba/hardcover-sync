# Hardcover Sync for Obsidian

Bring your [Hardcover](https://hardcover.app) library into Obsidian. Keep book notes up to date with your reading status, ratings, dates, progress, and book details, while keeping your own notes alongside them.

By default, Hardcover supplies reading records for physical books, ebooks, and audiobooks. You can opt in to sync rating, status, page progress, and reading dates in both directions, import your Hardcover reviews, or publish individual reviews from Obsidian.

## What you get

- A note for each book on your Want to Read, Currently Reading, and Read shelves.
- A **Reading lists.md** overview, grouped by reading status.
- Book covers, descriptions, authors, genres, and publication details, following your selected Hardcover edition where available.
- Your ratings, reading dates, and progress when available in Hardcover.
- A **My review** section with optional import and publishing, plus **My notes** for your thoughts, quotes, and links.

You need **Obsidian 1.11.5 or later**, a Hardcover account, and an internet connection to sync. No template plugin is required.

## Install

### Community plugins

Install [Hardcover Sync from the Obsidian Community directory](https://community.obsidian.md/plugins/hardcover-sync):

1. Open **Settings → Community plugins → Browse**.
2. Search for **Hardcover Sync**.
3. Select **Install**, then **Enable**.

Already installed it from the Community directory? Open **Settings → Community plugins → Check for updates**.

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the version you want on the [releases page](https://github.com/jmiba/hardcover-sync/releases).
2. Place all three files in your vault’s `.obsidian/plugins/hardcover-sync/` folder.
3. Restart Obsidian, allow community plugins, and enable **Hardcover Sync**.

## Connect and sync

1. Open **Settings → Hardcover Sync**.
2. Under **Hardcover connection**, select **Sign in with Hardcover** and click **Connect**.
3. Approve read access in your browser, then return to Obsidian. Keep the same vault open until the connection shows **Connected on this device**.
4. Choose a **Book folder** for new book notes and the reading-list overview. The default is `Books`.
5. Open the command palette and run **Hardcover Sync: Preview reading note changes**. Check book totals for creates, updates, unchanged records, and conflicts. The totals include reading-field conflicts and uploads; separate field totals show uploads, downloads and conflicts. Each group shows up to five entries; expand **Show remaining…** to see the rest, including every conflict. Reviews, skipped notes, and the reading-list refresh appear separately. Preview does not change your notes.
6. Run **Hardcover Sync: Sync reading records now** to apply the changes.

On mobile, tap **Open Hardcover in browser**. If the browser does not open, use **Copy sign-in link** and paste it into your browser. Connect separately on each device where you want to run sync.

Keep a backup before your first import into a vault with existing book notes.

## Everyday use

Update your books on Hardcover, then click the refresh icon in Obsidian’s ribbon or run **Sync reading records now** from the command palette.

Metadata follows the edition selected in your Hardcover library: its title, subtitle, authors, cover, page count, and publication date take precedence, with missing values falling back to the general book record. Description and genres come from the book record. Switching or clearing the edition updates managed fields in the same note on the next sync.

General book details are cached for seven days to speed up repeat syncs. Run **Hardcover Sync: Refresh catalog and sync** to retrieve the latest book details immediately and update your notes. Selected edition details, reading status, ratings, dates, progress, and imported reviews are fetched fresh on every sync.

For automatic updates, enable **Poll while Obsidian is open**. The default interval is 30 minutes and the minimum is 5 minutes. Sync stops when Obsidian or the plugin is closed.

To investigate a slow sync, run **Measure sync performance (preview only)** or **Show sync performance** from the command palette. The report shows counts and time spent fetching and processing your library. The latest ten reports stay on this device until the plugin reloads. See the [measurement guide](docs/development.md#measuring-sync-performance) for comparing runs.

## Your book notes

### Sync reading fields both ways

Enable **Sync back to Hardcover** in settings to sync rating, status, page progress, date started and date finished in both directions. This single toggle defaults off. Manual sync and polling send local-only changes and import remote-only changes when enabled. With it off, these fields are import-only and local edits are replaced during sync. Existing partial selections from older builds are preserved and explained in settings until you change the switch; turning it off and on enables all five fields.

Browser connections need library write access; disconnect and reconnect if your connection only has read access. Personal tokens need `write:library` alongside the usual read scopes. No additional permission is needed if you already approved library writes for rating or status. Review write permission is requested only when review publishing is enabled.

Keep enabled fields placed in **YAML** or **YAML and note body**. Edit their mapped Properties; managed body displays follow those Properties. Body-only edits are not a write-back source.

| Field | Default property | Accepted edits |
| --- | --- | --- |
| Rating | `hardcover_rating` | Number from 0 to 5; explicit YAML `null` clears it |
| Status | `hardcover_status` | `to-read`, `currently-reading`, `read`, `paused`, `did-not-finish`, `ignored` |
| Reading progress | `hardcover_progress_pages` | Whole pages at or above zero; `null` clears it |
| Date started | `hardcover_started` | Valid `YYYY-MM-DD`; `null` clears it |
| Date finished | `hardcover_finished` | Valid `YYYY-MM-DD`; `null` clears it |

Deleting a previously synced property reports an issue instead of clearing Hardcover. Start dates must not follow finish dates. Explicit finish-date edits use day precision. Percentages and audiobook time are not supported by the page-progress field.

**Progress and dates target one reading session.** Sync selects the single started, unfinished session; with none open, it selects the most recent session for date corrections. Multiple open sessions require fixing in Hardcover. The session's own edition determines page units and limits. Progress uploads require a physical or ebook edition and an open session; you can explicitly reopen the same session by clearing its finish date. Start a new reread in Hardcover or sync Currently Reading status first. Sync does not automatically create a session from a date or progress edit, or edit older historical sessions.

Start date, finish date and progress always come from that one selected session, including when sync-back is off. An open reread has no finish date until that session is finished. Missing dates stay empty; dates from previous reads are never combined. Existing notes with older aggregate dates may need reconciliation when sync-back is enabled. Preview shows upload/download directions, conflicts, session ID, edition and dates without modifying notes, Hardcover records, baselines, or upload intentions.

When both sides differ from their last confirmed shared value, sync preserves your local value and reports a conflict. Existing differences on opt-in also require a choice. After a manual sync, choose **Keep Obsidian** or **Keep Hardcover**, then sync again. Saved choices disable their buttons; the dialog closes after the last choice is saved. **Close** leaves remaining conflicts unresolved. Each choice applies once, only while both values and the target identity still match. Unsupported uploads disable **Keep Obsidian** and explain what needs correcting. After a polling conflict, run a manual sync to open the dialog.

Baselines bind account, library entry, note path, mapped property, and—for session fields—session and edition. A new reread or changed session edition imports untouched values, while pending local edits require a fresh choice. **Keep Obsidian** then explicitly applies the value to the displayed session. Moving a note or renaming its mapping may require reconciliation again; toggling a field resets its baseline. Invalid properties and unsupported layouts skip the note until corrected. Other valid fields can sync alongside field conflicts.

Failed uploads preserve local edits. Pending intentions are saved before sending; an unconfirmed upload is checked on the next sync and needs another conflict choice if its intended value is absent. Book and session updates are confirmed separately. If a status update changes the target session or an edited remote value, sync defers session edits for reconciliation. Hardcover may change status, dates or journal entries when it records completion; the next sync imports those changes under the normal conflict rules. Remote reads and writes are separate, so a concurrent Hardcover edit between them remains possible.

### Import your Hardcover reviews

Enable **Import reviews** in **Settings → Hardcover Sync**, then run **Sync reading records now**. Sync copies reviews you wrote on Hardcover into **My review** in your book notes, including reviews stored in older Hardcover formats. Import uses your existing read access. **Preview reading note changes** shows which reviews can be imported and flags conflicts.

Use **Review section heading** to choose another heading, such as `Meine Rezension`. Enter the text without `##`; blank uses `My review`. Use `## Meine Rezension` in a custom template, with an empty section for importing. Existing `## My review` and `## Review` sections remain supported and keep their headings. Multiple matching sections are reported as conflicts. Changing the setting does not rename existing headings.

Later syncs update untouched imports and restore the Hardcover review when sync recreates a missing book note. If you edit or clear a review in an existing Obsidian note, sync preserves your change. If the Hardcover version also changes, sync reports the difference. Removing a review on Hardcover leaves your Obsidian copy in place.

### Publish a review

1. Enable **Publish reviews** in **Settings → Hardcover Sync**. For browser sign-in, disconnect and reconnect to approve library and review write access. For a personal API token, select one with `write:library` and `write:reviews` in addition to the usual read scopes.
2. Sync reading records once to link this vault to your Hardcover account. Open a linked book note and write or edit your review under the configured level-two heading (`## My review` by default). The review ends at the next heading of the same or higher level. Existing `## My review` and `## Review` headings also work. Use one matching review heading per note.
3. Choose **Publish review to Hardcover** in the open note’s **More options** or right-click menu. You can also run it from the command palette. Check the destination, the existing review, the outgoing text, and the spoiler flag. Select **Publish review** or **Replace review** when ready.

If the existing review changes after preview, the command shows the latest version for another confirmation. Regular sync and polling only import reviews. Disconnect and reconnect with **Publish reviews** and **Sync back to Hardcover** off to return to a read-only browser connection.

### Note layout

New notes use the title, an optional subtitle, authors, cover, description, and genres, followed by **My review** and **My notes**. Keep the text you want to review under **My review** and your other writing under **My notes**.

By default, the description appears only in the note body. Authors, cover, and genres also appear in the note’s Properties, along with the title, reading details, and other book information. Subtitle defaults to **Placeholder only**, so it is omitted from Properties unless you choose another placement. Starred is hidden from the metadata mapping list and settings search because its purpose in the current Hardcover interface is unverified. New configurations omit it from Properties and the automatic metadata section; explicit placeholders and existing saved mappings continue to work. Existing saved layouts are preserved on update.

Sync refreshes the imported properties and marked text blocks. It preserves your personal writing, unrelated properties, filenames, and folder locations. The title and subtitle headings are set when a note is created; later syncs preserve those headings.

Removing a book from Hardcover does not delete its Obsidian note. Books marked paused, did not finish, or ignored update an existing note, but do not create a new one.

## Use your existing book notes

Add the book’s Hardcover URL to a property named `hardcover_url`. For example:

```yaml
hardcover_url: https://hardcover.app/books/the-book-slug
```

Alternatively, use `hardcover_id` with the Hardcover **book ID**. Sync looks throughout your vault for matching notes, so they can stay in their current folders. If more than one note matches a book, it reports the conflict for you to resolve.

Use **Excluded folders** to skip folders such as archives or templates. Exclusions include their subfolders. Keep notes you want to sync outside those exclusions.

## Make the layout your own

Under **Book metadata**, choose where each field appears: in **YAML** (Obsidian Properties), the **Note body**, or **YAML and note body**. Choose **Placeholder only** to keep a field out of Properties and the automatic metadata section; it will still fill any explicit field placeholders in your note. You can also rename properties to match your vault’s conventions, such as `authors` or `pages`.

For more control, use your own Markdown template or an optional Templater template. Start with the [customization guide](docs/customization.md), which explains field placeholders and includes examples.

Custom templates are used for new notes. Changing a template does not rewrite existing notes. Existing saved mappings and templates are kept when you update the plugin.

## If something needs attention

- **Sign-in expired:** reconnect from **Hardcover connection** and try again.
- **A note was skipped:** check the sync report for duplicate book links, conflicting IDs, or invalid Properties.
- **A book is missing:** check that it is in your Hardcover library, that its note is not excluded, and that no conflict was reported.
- **Using multiple Hardcover accounts:** use a separate vault for each account. A vault is linked to one Hardcover account after its first successful sync.

If you need a personal API token or your own app registration, see [connection options](docs/connection.md). To report a problem, [open an issue](https://github.com/jmiba/hardcover-sync/issues) with the error message and relevant steps. Never include tokens or credentials.

## Privacy

The plugin requests read access to retrieve your library and book details. When you enable bidirectional reading fields, manual sync and polling can send the selected rating, status, page progress, and start/finish date values to your Hardcover library or reading session. If you enable review publishing and confirm a preview, the plugin sends the designated review text and spoiler flag to Hardcover. Book covers load from the image addresses supplied by Hardcover when Obsidian displays them.

Credentials are stored in Obsidian’s secret storage. Imported notes stay in your vault and are included in any sync or backup you use for that vault. The plugin has no telemetry.

The catalog cache is stored with the plugin's data in your vault, associated with the connected account. It contains book details and their IDs, and is included in any sync or backup of that plugin data.

Bidirectional sync stores confirmed field values, note paths, property names, library entry and session/edition IDs, conflict choices and pending upload intentions in plugin data. These are associated with your account and included in any sync or backup of that data; they contain no credentials.

To find existing book notes, sync scans local Markdown files for Hardcover IDs and URLs, skipping excluded folders and the selected template. Matching happens locally.

On mobile, **Copy sign-in link** writes the authorization link to your clipboard only when you press it. The plugin never reads your clipboard.

**Copy report** copies performance counts and timings only when pressed. Performance reports contain no credentials, book titles, note paths, or note content and are never uploaded automatically.

## License

[MIT](LICENSE).
