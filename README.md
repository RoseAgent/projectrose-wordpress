# rose-wordpress

WordPress site management for ProjectRose. Connect one or more self-hosted WordPress sites via Application Passwords; both the AI agent and the user-facing UI can browse and operate on posts, pages, custom post types, media, comments, users, taxonomies, plugins, themes, and site settings.

## Setup

1. On each WordPress site (5.6+), generate an Application Password:
   `<site>/wp-admin/profile.php` → Application Passwords section.
2. In Rose, open the WordPress extension's Settings page.
3. Add a site: friendly name, base URL (must be `https://` unless `localhost`), username, and the App Password from step 1.
4. Click **Test Connection** — discovers post types, taxonomies, and confirms the credentials.

## Permissions

The user whose Application Password you configure determines what the extension can do. For full management, configure an **Administrator**. Other roles will see `403 rest_forbidden` errors when they try to do something outside their capabilities.

## Caveats

- **Self-hosted WordPress only.** WordPress.com hosted sites use a different OAuth flow; not supported in v1.
- **WP Multisite (Network) is not supported.** REST endpoints differ on a network setup.
- **Plugin/theme update + theme install via REST.** Core WordPress does not always expose these. The corresponding tools return graceful "REST not available" guidance and ask the user to use the admin Updates page.
- **Gutenberg blocks.** When a post contains `<!-- wp:` block markers, editing in Markdown mode loses the block structure. The editor detects this and recommends the HTML toggle.
- **Application Passwords over HTTPS only.** The extension rejects `http://` URLs except when the host is `localhost` (for local development).

## Storage

- Site metadata (`wpSites`) lives in the project's `.projectrose/config.json` — safe to commit.
- App passwords (`wpCreds`) live in the user's `userData/settings.json` — never committed.

Removing a site removes both records.
