# Connection options

The normal connection uses **Sign in with Hardcover** and the app registration included with Hardcover Sync. You do not need to create your own OAuth app.

## Personal API token

You can use a personal token instead of browser sign-in. Get it from your [Hardcover account](https://hardcover.app/account/api), save it in Obsidian’s secret storage, then choose **Personal API token** in the **Hardcover connection** card and select that secret. Configure credentials separately on each device.

For optional [review publishing](../README.md#publish-a-review), grant `write:library` and `write:reviews` as well as read access. With browser sign-in, disconnect and reconnect after changing the **Publish reviews** setting so the new connection requests the appropriate scopes.

For [bidirectional reading fields](../README.md#sync-reading-fields-both-ways), grant `write:library` alongside read access. Enable **Sync back to Hardcover**, then disconnect and reconnect when using browser sign-in if library write access has not been approved. These fields do not require `write:reviews`.

## Use your own Hardcover OAuth app

Hardcover Sync has a built-in public client ID. To use your own app registration, create a **Mobile, desktop, or CLI** app in [Hardcover Developer Apps](https://hardcover.app/account/developer-apps). Use `obsidian://hardcover-sync-auth` as the exact redirect URI and leave Device Authorization Grant off. Allow `read:me:content`, `read:library`, and `read:catalog:data`. Enter the public client ID under **Advanced OAuth settings**. See the [native OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth/Getting-Started-Device.mdx).

For review publishing, edit the existing registration and add `write:library` and `write:reviews` to its allowed scopes. Keep the same client ID and redirect URI in Obsidian. With **Publish reviews** enabled, disconnect and reconnect to consent to the two new permissions.

For any bidirectional reading field, add only `write:library` to the allowed scopes. Keep **Sync back to Hardcover** and **Publish reviews** off when reconnecting if you want a read-only connection.
