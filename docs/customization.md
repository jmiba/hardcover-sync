# Customize your book notes

The built-in layout works without a template. This guide covers custom property names, field positions, and Markdown or Templater templates.

## Book metadata layout

Under **Hardcover Sync → Book metadata**, choose **YAML**, **Note body**, **YAML and note body**, or **Placeholder only** for each optional catalog or reading field. YAML keeps the original property names by default. Enter a name such as `pages`, `authors`, or `title` to use an existing vault convention. A name you select is then managed by Hardcover Sync.

**Starred** is hidden from the metadata mapping list and settings search while its purpose in the current Hardcover interface is unverified. New configurations put it at **Placeholder only**, keeping it out of Properties and the automatic metadata section. Explicit placeholders still work, and existing saved placements and property names remain unchanged.

Metadata uses the edition selected on your Hardcover library entry. Its title, subtitle, authors, cover, positive page count, publication date, and publication year override the corresponding book values where available; blank or missing fields fall back individually. If only an edition publication date is available, its year supplies the publication year. Description and genres remain book-level. No selection or an unavailable edition uses the general book metadata. The current library selection takes precedence over editions from historical reading sessions.

Edition details are fetched fresh on every sync, even with a warm catalog cache. Switching or clearing the edition updates managed fields in the existing note without changing its book ID, URL, or filename. Existing headings and direct Templater output remain creation-time text; use field placeholders for values that should follow later edition changes.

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

### Review section

Set **Review section heading** in Hardcover Sync settings to the heading text you want, without `##`. It defaults to `My review`. Review import, publishing, and new built-in notes use this setting. The heading level stays at `##` so a following `##` or `#` heading closes the review section.

For example, set the value to `Meine Rezension` and include this in your Markdown or Templater template:

```markdown
## Meine Rezension

## My notes
```

Leave the review section empty and enable **Import reviews** to fill it during sync. There is no review field placeholder or Templater command to insert. Keep personal notes under a separate heading. The headings `My notes` and `Hardcover book info` are reserved for the built-in layout and cannot be chosen as the review heading.

Existing `## My review` and `## Review` sections remain recognized, case-insensitively, and keep their original headings. If more than one section matches the configured heading or these legacy headings, import and publishing report a conflict. Changing the setting never renames existing sections; update a previous custom heading manually when changing it. The review text and its edit-protection baseline are retained.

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
