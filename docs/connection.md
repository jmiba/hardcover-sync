# Connection options

The normal connection uses **Sign in with Hardcover** and the app registration included with Hardcover Sync. You do not need to create your own OAuth app.

## Personal API token

You can use a personal token instead of browser sign-in. Get it from your [Hardcover account](https://hardcover.app/account/api), save it in Obsidian’s secret storage, then choose **Personal API token** in the **Hardcover connection** card and select that secret. Configure credentials separately on each device.

## Use your own Hardcover OAuth app

Hardcover Sync has a built-in public client ID. To use your own app registration, create a **Mobile, desktop, or CLI** app in [Hardcover Developer Apps](https://hardcover.app/account/developer-apps/new). Use `obsidian://hardcover-sync-auth` as the exact redirect URI and leave Device Authorization Grant off. Allow `read:me:content`, `read:library`, and `read:catalog:data`. Enter the resulting public client ID under **Advanced OAuth settings**. See the [native OAuth guide](https://github.com/hardcoverapp/hardcover-docs/blob/main/src/content/docs/api/OAuth/Getting-Started-Device.mdx).
