# Hardcover Sync for Obsidian

Bring your [Hardcover](https://hardcover.app) library into Obsidian. Keep book notes up to date with your reading status, ratings, dates, progress, and book details, while keeping your own notes alongside them.

Hardcover is the source for reading records. Make reading updates there, then sync them into Obsidian. This includes physical books, ebooks, and audiobooks. You can opt in to import your Hardcover reviews or publish individual reviews from Obsidian.

## What you get

- A note for each book on your Want to Read, Currently Reading, and Read shelves.
- A **Reading lists.md** overview, grouped by reading status.
- Book covers, descriptions, authors, genres, and publication details.
- Your ratings, starred status, reading dates, and progress when available in Hardcover.
- A **My notes** section for your thoughts, quotes, and links.

You need **Obsidian 1.11.5 or later**, a Hardcover account, and an internet connection to sync. No template plugin is required.

## Install

### Community plugins

When Hardcover Sync is listed in Obsidian’s plugin browser:

1. Open **Settings → Community plugins → Browse**.
2. Search for **Hardcover Sync**.
3. Select **Install**, then **Enable**.

If it is not listed yet, use BRAT or install manually as described below.

### Beta versions with BRAT

To try a prerelease, add `jmiba/hardcover-sync` in BRAT and select the version you want from the [releases page](https://github.com/jmiba/hardcover-sync/releases). This also works before the plugin is available in Community plugins.

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the version you want on the [releases page](https://github.com/jmiba/hardcover-sync/releases).
2. Place all three files in your vault’s `.obsidian/plugins/hardcover-sync/` folder.
3. Restart Obsidian, allow community plugins, and enable **Hardcover Sync**.

## Connect and sync

1. Open **Settings → Hardcover Sync**.
2. Under **Hardcover connection**, select **Sign in with Hardcover** and click **Connect**.
3. Approve read access in your browser, then return to Obsidian. Keep the same vault open until the connection shows **Connected on this device**.
4. Choose a **Book folder** for new book notes and the reading-list overview. The default is `Books`.
5. Open the command palette and run **Hardcover Sync: Preview reading note changes** to see what will be created or updated. Preview does not change your notes.
6. Run **Hardcover Sync: Sync reading records now** to apply the changes.

On mobile, tap **Open Hardcover in browser**. If the browser does not open, use **Copy sign-in link** and paste it into your browser. Connect separately on each device where you want to run sync.

Keep a backup before your first import into a vault with existing book notes.

## Everyday use

Update your books on Hardcover, then click the refresh icon in Obsidian’s ribbon or run **Sync reading records now** from the command palette.

For automatic updates, enable **Poll while Obsidian is open**. The default interval is 30 minutes and the minimum is 5 minutes. Sync stops when Obsidian or the plugin is closed.

## Your book notes

### Import your Hardcover reviews

Enable **Import reviews** in **Settings → Hardcover Sync**, then sync. New review sections use `## My review` in linked notes. Existing `## Review` sections still work for import and publishing. You can rename them in place. Import uses your existing read access. Preview shows which notes are due for a review import or need your attention.

Later syncs update a review you’ve left untouched. If you edit it in Obsidian, your draft stays in the note. If the Hardcover version also changes, sync reports the difference. Removing a review on Hardcover leaves your Obsidian copy in place. To send your edited draft back, use **Publish review to Hardcover** below.

### Publish a review

1. Enable **Publish reviews** in **Settings → Hardcover Sync**. For browser sign-in, disconnect and reconnect to approve library and review write access. For a personal API token, select one with `write:library` and `write:reviews` in addition to the usual read scopes.
2. Sync reading records once to link this vault to your Hardcover account. Open a linked book note and write your review under a top-level `## My review` heading. The review ends at the next heading of the same or higher level.
3. Choose **Publish review to Hardcover** in the open note’s **More options** or right-click menu. You can also run it from the command palette. Check the destination, the existing review, the outgoing text, and the spoiler flag. Select **Publish review** or **Replace review** when ready.

If the existing review changes after preview, the command shows the latest version for another confirmation. Turning off **Publish reviews** disables the command. Disconnect and reconnect with the option off to return to a read-only browser connection.

### Note layout

New notes use the title, an optional subtitle, authors, cover, description, and genres, followed by **My review** and **My notes**. Keep the text you want to review under **My review** and your other writing under **My notes**.

By default, the description appears only in the note body. Authors, cover, and genres also appear in the note’s Properties, along with the title, subtitle, reading details, and other book information.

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

Under **Book metadata**, choose where each field appears: in **YAML** (Obsidian Properties), the **Note body**, or **both**. You can also rename properties to match your vault’s conventions, such as `authors` or `pages`.

For more control, use your own Markdown template or an optional Templater template. Start with the [customization guide](docs/customization.md), which explains field placeholders and includes examples.

Custom templates are used for new notes. Changing a template does not rewrite existing notes. Existing saved mappings and templates are kept when you update the plugin.

## If something needs attention

- **Sign-in expired:** reconnect from **Hardcover connection** and try again.
- **A note was skipped:** check the sync report for duplicate book links, conflicting IDs, or invalid Properties.
- **A book is missing:** check that it is in your Hardcover library, that its note is not excluded, and that no conflict was reported.
- **Using multiple Hardcover accounts:** use a separate vault for each account. A vault is linked to one Hardcover account after its first successful sync.

If you need a personal API token or your own app registration, see [connection options](docs/connection.md). To report a problem, [open an issue](https://github.com/jmiba/hardcover-sync/issues) with the error message and relevant steps. Never include tokens or credentials.

## Privacy

The plugin requests read access to retrieve your library and book details. If you enable review publishing and confirm a preview, the plugin sends the designated review text and spoiler flag to Hardcover. Regular sync and polling only import data. Book covers load from the image addresses supplied by Hardcover when Obsidian displays them.

Credentials are stored in Obsidian’s secret storage. Imported notes stay in your vault and are included in any sync or backup you use for that vault. The plugin has no telemetry.

To find existing book notes, sync scans local Markdown files for Hardcover IDs and URLs, skipping excluded folders and the selected template. It does not upload your vault’s contents to Hardcover.

On mobile, **Copy sign-in link** writes the authorization link to your clipboard only when you press it. The plugin never reads your clipboard.

## License

[MIT](LICENSE).
