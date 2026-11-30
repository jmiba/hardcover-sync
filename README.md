# Hardcover Sync for Obsidian

Personal development build for importing Hardcover reading lists, ratings, stars, and progress. Hardcover integrates every reading format, including physical books. Kindle/KOReader and Nextcloud highlights are optional branches.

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

1. In the dev vault, disable **Offline demo** in Hardcover Sync settings.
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

Use **Book folder → Choose folder** to select an existing destination, or enter a new folder path. Under **Excluded folders → Add folder**, select folders to skip during book matching and highlight import, including their subfolders. Keep linked book notes in searched folders so sync can find them and avoid creating a new copy.

The book ID stays in YAML so sync can match the note after a move or rename. The generated **Reading lists.md** is managed by this plugin.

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

## Wireless Kindle highlights

Read in KOReader on a compatible jailbroken Oasis. Use the existing [Hardcover plugin](https://github.com/billiam/hardcoverapp.koplugin) to send progress/status/ratings to Hardcover. No routine USB import is part of this design.

For highlights, install Nextcloud Notes on your server and configure [KOReader's Nextcloud Notes export](https://github.com/koreader/koreader/wiki/Nextcloud-notes) with a dedicated app password. Export the desired book's highlights over Wi-Fi.

Enable **Nextcloud highlights** in this plugin and enter your Nextcloud root URL, username, and another app password through the secret picker. Open the corresponding book note and run **Link current book to a Nextcloud note** to choose the exact export. Then run **Import linked Nextcloud highlights**, or sync Hardcover to refresh linked highlights too.

Only explicitly linked IDs are imported. The marked **Kindle highlights** section is replaced from the Nextcloud export; put personal comments outside it. Physical books require no Nextcloud setup. Highlights reach Nextcloud when you export them from KOReader; the importer does not trigger device exports.

## Goodreads

The optional **Collect Goodreads updates** setting creates a local queue for the unified Hardcover library, including physical books. Review it with **Review Goodreads update queue**. Search links open Goodreads, and you can acknowledge updates after applying them manually. First enablement queues the current library.

**Automatic browser posting is not implemented.** The investigation and proposed account/edition matching and verification workflow are in [docs/design.md](docs/design.md). The queue is preparation for that adapter, not proof of delivery.

## Status and privacy

OAuth sign-in and a live sync preview have been verified on macOS, and browser sign-in has been confirmed on iOS. Android and multiple-vault callback routing still need testing. See [the design notes](docs/design.md).

A Hardcover account is required for live reading sync. The plugin contacts Hardcover to fetch your reading records and book metadata, and can contact your configured Nextcloud server to retrieve linked highlights. Obsidian loads remote cover images from the URLs supplied by Hardcover when it renders them in notes. The Goodreads queue stores metadata locally and opens Goodreads search links only when clicked.

The plugin has no telemetry, embedded browser, or background service. Polling runs only while Obsidian and the plugin are running. OAuth credentials are stored in Obsidian's secret store. Settings save the public client ID and secret names. Imported reading records and highlights live in the vault and may be copied by your vault sync or backup tools.

Lat.md's implemented-state graph starts in [lat.md/lat.md](lat.md/lat.md). CodeGraph indexes source code; run `codegraph explore "your question"` before locating or reading code and `codegraph sync .` after changes. Lat's generated Codex hooks may need to be trusted through `/hooks`.

## License

Hardcover Sync is licensed under the [MIT License](LICENSE).
