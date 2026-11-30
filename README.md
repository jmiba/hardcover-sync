# Hardcover Sync for Obsidian

Import Hardcover reading lists, ratings, stars, progress, and book metadata into Obsidian. Match existing book notes, configure YAML and body fields, and create new notes using Markdown or Templater templates. Hardcover covers every reading format, including physical books.

## Installation for testing

Requires Obsidian 1.11.5 or later and a Hardcover account for live sync. Version 0.1.8 is a prerelease and has not been submitted to the Community directory.

If you use BRAT, add `jmiba/hardcover-sync` and select version **0.1.8**. For a manual installation:

1. Download `main.js`, `manifest.json`, and `styles.css` from the [0.1.8 release](https://github.com/jmiba/hardcover-sync/releases/tag/0.1.8).
2. Put all three files in your vault's `.obsidian/plugins/hardcover-sync/` folder.
3. Reload Obsidian, allow community plugins, and enable **Hardcover Sync**.
4. Follow **Live reading sync** below. Preview changes before the first sync, and keep a backup of existing book notes.

Existing imported highlights stay in your notes. Version 0.1.7 removes the Goodreads review queue and the KOReader/Nextcloud highlight importer.

## Development vault

Requires Node 22.18 or later, npm, and Obsidian 1.11.5 or later.

```sh
npm install
npm run dev:vault
npm run dev:open
```

The isolated vault lives in `.dev-vault/` inside this repository and is ignored by Git. Setup installs the plugin, seeds synthetic notes, and starts with **Offline demo** enabled and polling disabled. Enable community plugins if Obsidian asks. Follow **Start here.md** to preview and sync the demo records. Re-running setup preserves notes and settings; it only replaces the plugin bundle and manifest.

`npm run dev` watches source changes and copies builds into the existing dev vault. Reload the plugin in Obsidian by disabling and re-enabling it. `npm run check` runs Obsidian's recommended ESLint rules, tests, the production build, and Lat validation.

## Live reading sync

1. Open Hardcover Sync settings. If you are using the development vault, disable **Offline demo**.
2. In the **Hardcover connection** card, choose **Sign in with Hardcover** and click **Connect**. On mobile, tap **Open Hardcover in browser**. If the browser stays closed, tap **Copy sign-in link** and paste it into your browser. Approve read access and allow the browser to return to Obsidian. Keep the same vault open until it shows **Connected**. Existing personal-token setups can continue to use **Personal API token**.
3. Choose a destination folder and run **Preview reading note changes**.
4. Run **Sync reading records now**. Optionally enable polling while Obsidian is open.

### Use your own Hardcover OAuth app

Hardcover Sync has a built-in public client ID. To use your own app registration, create a **Mobile, desktop, or CLI** app in [Hardcover Developer Apps](https://hardcover.app/account/developer-apps/new). Use `obsidian://hardcover-sync-auth` as the exact redirect URI and leave Device Authorization Grant off. Allow `read:me:content`, `read:library`, and `read:catalog:data`. Enter the resulting public client ID under **Advanced OAuth settings**. See the [native OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth/Getting-Started-Device.mdx).

An existing note can contain either:

```yaml
hardcover_id: 12345
```

or:

```yaml
hardcover_url: https://hardcover.app/books/the-book-slug
```

The ID is the **book ID**, not a user-book, edition, or list ID. Matching searches the vault outside excluded folders and preserves note paths. Ambiguous or contradictory identities are skipped and reported. New notes are created for `to-read`, `currently-reading`, and `read`; existing notes also receive paused/DNF/ignored states. Removed library entries do not delete local notes.

Use **Book folder → Choose folder** to select an existing destination, or enter a new folder path. Under **Excluded folders → Add folder**, select folders to skip during book matching, including their subfolders. Keep linked book notes in searched folders so sync can find them and avoid creating a new copy.

The book ID stays in YAML so sync can match the note after a move or rename. The generated **Reading lists.md** is managed by this plugin.

## Built-in book layout

Leave **Book template file** empty and choose **Plain Markdown** to create notes with a title, optional subtitle, authors, cover image, **HardCover book info** containing the description, **Genres**, and **My notes**. No Templater installation is needed.

The default YAML mapping stores all fields except the description. Authors, cover, and genres are also displayed in individual synced body blocks; title and subtitle are initial headings, matching the Templater example. The description appears only in the body. The book ID, URL, reading state, rating, dates, and other catalog fields remain in YAML using their existing property names.

Authors, cover, description, and genres refresh on later syncs. The title/subtitle headings and your personal writing are preserved. Existing notes are not reformatted, and saved custom mappings and template selections are kept when upgrading. New defaults apply to configurations that have no saved metadata layout.

## Book metadata layout

Under **Hardcover Sync → Book metadata**, choose **YAML**, **Note body**, **YAML and note body**, or **Placeholder only** for each optional catalog or reading field. YAML keeps the original property names by default. Enter a name such as `pages`, `authors`, or `title` to use an existing vault convention. A name you select is then managed by Hardcover Sync.

**Date added to library** (`hardcover_date_added`) is Hardcover’s library entry date. It records when you saved a book if you originally added it as **Want to Read**, and stays available after you start or finish it. To place it in a Templater note body, use `<% book.field("hardcover_date_added") %>` on its own line. The raw value is `book.dateAdded`.

For example, put cover, genres, and description in the body and store page count as `pages` in YAML. To keep only the ID and your personal properties in YAML, choose **Note body** or **Placeholder only** for every optional field. Use **Preview reading note changes** before applying a new layout to existing notes. Sync removes the prior managed properties when you move, rename, or omit them.

Body fields refresh together in a **Hardcover book info** section, with the cover rendered as an external Markdown image. Add the following standalone line in a Markdown or Templater template, or in an existing note, to choose the section's position. With no marker in an existing note, sync appends the section. Add personal writing outside the section's start and end comments.

To show fields in both places on notes created before you configured a template, select **YAML and note body** and sync. Those notes use the shared section until you add individual placeholders. The template is applied when creating new notes.

```markdown
<!-- hardcover-sync:book-info -->
```

### Position individual fields

Hardcover markers are hidden in Live Preview. Switch the note to Source mode to see or edit the comments that mark each synced block.

Choose **Placeholder only** for fields you want to place yourself without YAML. Copy each field's placeholder from plugin settings and put it on its own line in your Templater or Markdown template. For example:

```markdown
<!-- hardcover-sync:field hardcover_cover_url -->

## What it's about

<!-- hardcover-sync:field hardcover_description -->

## Genres

<!-- hardcover-sync:field hardcover_genres -->

## My notes
```

Hardcover Sync fills the placeholders after the template runs and refreshes them on later syncs. You can paste the same placeholders into existing notes. Placeholder IDs follow the Hardcover field names shown in settings, even if you rename a YAML property. A field placed explicitly is skipped in the shared section, including when you choose **YAML and note body**. A missing value renders blank and fills in when Hardcover supplies it. To move or remove a populated field, move or remove its whole block, including both comments. Place your headings and personal writing outside the comments.

## Book note templates

In Hardcover Sync settings, enter a vault-relative **Book template file**, such as `Templates/Book.md`, and choose a **Book template engine**.

- **Plain Markdown** copies the template’s text and YAML properties. Leave the path blank for the built-in layout.
- **Templater** runs the selected file through the enabled Templater community plugin. If Templater’s new-file trigger is on, add the book folder to its **Excluded folders** so Hardcover Sync applies the template just once.

Both engines apply the template when creating a missing book note. Hardcover supplies its managed fields after the template, so other fields such as `format`, `owned`, and `tags` can carry your own defaults. Later syncs preserve personal YAML values and text outside the managed sections. Changing the template affects future notes.

### Use book data inside Templater

When Hardcover Sync creates a note with Templater, retrieve the book at the top of the template using `tp.app.plugins.getPlugin("hardcover-sync").getTemplateBook(tp.config)`. This works with **Placeholder only** fields and requires no user script. The book object includes `id`, `title`, `authors`, `url`, `statusName`, `rating`, and the catalog values under `book.catalog`, including `description`, `coverUrl`, `genres`, and `pages`.

```markdown
<%*
const book = tp.app.plugins.getPlugin("hardcover-sync").getTemplateBook(tp.config);
%>
<% book.field("hardcover_cover_url") %>

## <% book.catalog.genres.includes("Fantasy") ? "The world of the book" : "About the book" %>

<% book.field("hardcover_description") %>

## Genres

<% book.field("hardcover_genres") %>

## My notes
```

The book data is available during creation. Use it for initial layout decisions and `book.field("hardcover_…")` on its own line for values that should stay in sync. Direct output such as `<% book.catalog.description %>` is a snapshot. Later syncs refresh the fields emitted by `book.field()` while preserving headings, prose, and personal properties. Set each field to **Placeholder only** to keep it out of YAML.

If you prefer `tp.user.hardcover(tp)`, save this as `hardcover.js` in your configured Templater user scripts folder:

```javascript
module.exports = tp => tp.app.plugins.getPlugin("hardcover-sync").getTemplateBook(tp.config);
```

## Status and privacy

OAuth sign-in and a live sync preview have been verified on macOS. The user has confirmed that mobile sync works. Android-specific testing, multiple-vault callback routing, and live OAuth refresh/reconnect remain unverified. Automated tests cover OAuth refresh and revocation. See [the submission assessment](docs/community-submission.md).

A Hardcover account is required for live reading sync. The plugin contacts Hardcover to fetch your reading records and book metadata. Obsidian loads remote cover images from the URLs supplied by Hardcover when it renders them in notes.

Previously imported highlights remain in your notes as ordinary content. The plugin does not import or refresh highlights.

The plugin has no telemetry, embedded browser, or background service. Polling runs only while Obsidian and the plugin are running. OAuth credentials are stored in Obsidian's secret store. Settings save the public client ID and secret names. Imported reading records live in the vault and may be copied by your vault sync or backup tools.

Lat.md's implemented-state graph starts in [lat.md/lat.md](lat.md/lat.md). CodeGraph indexes source code; run `codegraph explore "your question"` before locating or reading code and `codegraph sync .` after changes. Lat's generated Codex hooks may need to be trusted through `/hooks`.

## License

Hardcover Sync is licensed under the [MIT License](LICENSE).
