# Fetcherr

Fetcherr is a Jellyfin-compatible streaming bridge for Infuse and VidHub that syncs watchlists into a library and resolves playback through Real-Debrid or TorBox streams returned by Stremio add-ons.

## Responsible Use

Fetcherr should only be used with media you own, have lawfully obtained, or are otherwise authorized to access.

## Requirements

- Docker
- TMDB API key
- Real-Debrid or TorBox API key
- Stremio add-on with playable streams (e.g. AIOStreams, Comet, Debridio)
- Optional: TVDB API key, Trakt Client ID (Client Secret optional), MDBList API key

## Quick Start

```yaml
services:
  fetcherr:
    image: ghcr.io/goneturbo/fetcherr:latest
    container_name: fetcherr
    restart: unless-stopped
    ports:
      - "9990:9990"
    environment:
      SERVER_URL: "http://YOUR_SERVER:9990"
    volumes:
      - ./data:/app/data
```

```bash
docker compose up -d
```

Open `http://YOUR_SERVER:9990/ui/setup-admin`, create an admin account, then enter your API keys and provider URLs in Settings.

## Setup

1. Deploy and start the container (see Quick Start above)
2. Open `http://YOUR_SERVER:9990/ui/setup-admin` — create admin account
3. Go to **Settings** and enter:
   - TMDB API key
   - Real-Debrid or TorBox API key, if using a supported debrid provider
   - One or more Stremio add-on manifest URLs (AIOStreams, Comet, Debridio, etc.)
4. Optionally [connect a personal Trakt app](#personal-trakt-app) or add MDBList credentials to sync watchlists
5. Connect your client (see below)

### Personal Trakt App

Trakt is optional. Each installation owner who wants Trakt sync registers their own private app and connects their Trakt account once. You do not need a separate Trakt app for each Fetcherr user, Apple TV, or media player. The registration belongs to the installation owner; Fetcherr does not supply a shared Client ID.

#### 1. Register your app on Trakt

Sign in to the [Trakt developer portal](https://developer.trakt.tv), open **My Apps**, and create an app. Complete the portal's GitHub verification when prompted. Use these settings:

| Field | Value |
|---|---|
| App name | A name you recognize, such as `Fetcherr Personal` |
| Description | Optional, for example `Sync my Trakt watchlist and viewing history with my personal Fetcherr server.` |
| App type | **Development** |
| Redirect URIs | **`http://localhost:9990`** |
| Allowed origins | Leave blank |

Development is appropriate for a private integration even when Fetcherr runs on a VPS or behind an HTTPS reverse proxy. Trakt limits sign-in to the app owner and invited users. Register the exact URI above, with no trailing slash: Fetcherr sends it when refreshing tokens. Keep it unchanged if you use a different Fetcherr port, IP address, or domain.

Fetcherr uses Trakt's **device-code login**: you approve a code on Trakt's website. It does not redirect your browser to localhost or require a callback listener or a publicly accessible port. Your actual Fetcherr address and `SERVER_URL` should remain your normal server URL. The developer portal's PKCE guidance describes a separate browser redirect flow; you can use Fetcherr's device login with just the Client ID.

#### 2. Connect the app in Fetcherr

1. Copy the **Client ID** from your new Trakt app.
2. Open Fetcherr **Settings → Trakt** and paste it into **Client ID**. Leave **Client Secret** blank for a Client ID-only app. Older server-side apps that issued a secret can still supply it.
3. Choose which watchlists and watched status you want to sync.
4. Click **Connect Trakt**. This saves the entered credentials and displays an activation link and a device code.
5. Open that link, sign in to the Trakt account that owns the Development app (or an invited account), enter the code, and approve access.
6. Keep Fetcherr's Settings page open until it shows **Connected**. Authorization starts a background library sync; check Dashboard or Logs for the result.

Credentials and tokens persist in Fetcherr's database. Keep the `/app/data` volume across container updates. You normally only reconnect if authorization expires or is revoked, the Trakt app changes, or Trakt requires a fresh login.

#### Existing installations and reconnecting

Update an older app registration's redirect URI to `http://localhost:9990`, then click **Connect Trakt** and approve a fresh code. You can retain an existing Client Secret. [Trakt's authentication migration](https://developer.trakt.tv/docs/authentication-oauth) invalidated legacy refresh tokens, so affected sessions need a one-time reconnect.

When switching to a different Client ID, Fetcherr clears the previous authorization and removes the old secret unless you supply a new one. Changing the Client ID requires approving the new app; saving it alone does not sign you in.

#### Troubleshooting

| Symptom | What to check |
|---|---|
| The portal only shows a Client ID | This is supported. Leave Client Secret blank and use **Connect Trakt**. |
| App creation requests GitHub verification | Complete verification through the Developer panel in Trakt's portal. |
| Code expired or authorization was cancelled | Click **Connect Trakt** again and approve the new code. |
| `401`, `invalid_grant`, or `session not found` | Reconnect to obtain fresh authorization. Check the registered localhost URI if token refresh fails. |
| `403 Forbidden` | Check that the Client ID matches an existing, approved app in the developer portal. A 403 alone does not establish that a VIP subscription is required. If the app is restricted or missing, ask Trakt support to review it. |
| Trakt reports a connected-app limit | Review **Trakt Settings → Apps → Connected Apps** and the account's current limits before retrying authorization. |
| Development app refuses another account | Sign in as its owner or invite that account through Trakt. |
| Connected, but library updates fail | Check Fetcherr Logs for the sync error. Authorization and library sync are separate steps. |

See Trakt's [app registration guide](https://developer.trakt.tv/docs/create-an-app), [authentication guide](https://developer.trakt.tv/docs/authentication-oauth), and [API status codes](https://developer.trakt.tv/docs/status-codes) for current requirements.

### Add-on Providers

Configure AIOStreams with your provider, then paste the manifest URL into Fetcherr Settings under **Add-on Provider URLs**. Recommended settings:

- **Only Cached:** On — Fetcherr streams cached content only; uncached will fail
- **Season/Episode Matching:** Off — breaks daily/late-night shows otherwise
- **Language filter:** Set to your preferred language for pre-filtered results
- In Fetcherr Settings, set **Stream Ranking** to **Provider Order** to preserve AIOStreams sort

Fetcherr also has mediated support for direct playable URLs returned by AIOStreams. For example, if your AIOStreams instance is configured with EasyNews and returns an EasyNews-backed stream URL, Fetcherr can unwrap and play that URL through the normal playback resolver. When AIOStreams returns mixed direct URL, TorBox, and Real-Debrid candidates, Fetcherr can try the direct URL first, then fall back to TorBox or Real-Debrid.

## Search Results

Fetcherr exposes Jellyfin-compatible search results from both the synced library and configured Stremio add-ons. This lets clients find playable movies and shows returned by providers such as AIOStreams, then open them through the same Fetcherr playback resolver used by library items.

For shows, Fetcherr hydrates search results into seasons and aired episodes so clients can drill into a result before playback. Future or unaired episodes are hidden from search drill-downs using the same visibility rules as the local library.

## Media Source Selection

Fetcherr can optionally expose multiple cached stream candidates as Jellyfin media sources. Infuse presents these as selectable versions before playback (long press on play button), which is useful when a provider returns multiple quality, codec, or source options for the same movie or episode.

Enable **Media source selection** in Settings to offer source choices. By default Fetcherr keeps automatic playback behavior and selects a stream itself. The Settings UI also lets you choose whether to offer 5, 10, or 20 sources.

## Connecting Infuse

Add Fetcherr as a Jellyfin server in Infuse with your server URL and a Fetcherr account. Enable **Library Mode** and **Auto Scan** for the normal library connection.

### Infuse Search

Fetcherr can also be added to Infuse a second time for broad search:

1. In Infuse, add a second Jellyfin server pointing to the same Fetcherr URL
2. Set the connection **Path** to `/search`
3. Do **not** enable Library Mode on this connection
4. Sign in with the same Fetcherr account

In Fetcherr Settings:
- Enable **Stremio Search** globally and ensure the user account has search enabled
- Enable **Media Source Selection** — required for search playback to work; without it Infuse will show "Unexpected Server Response" when attempting to play search results

Search results can always include synced Fetcherr library items. When Stremio search is enabled, results can also include Cinemeta, Trakt, or configured add-on catalogs such as AIOStreams. Fetcherr uses TMDB metadata for local catalog entries and search-result details.

> [!NOTE]
> The `/search` endpoint presents a separate Jellyfin server identity with no library folders or library items. Infuse can use that second connection for search results, while the normal connection remains available for Library Mode browsing and scanning.

### Experimental Infuse version discovery

This branch also preserves a separate Infuse workaround for version discovery. Some Infuse library views only request compact list items and do not request their detail records, so Fetcherr never gets the opportunity to resolve and expose the real Stremio-backed versions. When **Media source selection** is enabled, Fetcherr advertises two lightweight discovery markers on movie and episode list items; when Infuse follows up with the detail or playback request, those markers are replaced by the real filtered and renamed playable sources. Series folders remain non-playable, so discovery markers belong on their episode items rather than on the series itself. The markers are not separate transcodes or quality profiles, and the `A`/`B` names are discovery signals only. Library enumeration performs no provider probing; actual sources are resolved just in time when Infuse requests them. Provider responses are cached briefly and duplicate in-flight probes are coalesced. This is client-specific experimental behavior and should be evaluated independently before proposing it upstream.

### Experimental Infuse collection deletion

Admin users can delete configured Trakt and MDBList list items from Infuse when those lists are exposed as folders or collections. The delete removes the list from Fetcherr's persisted configuration, removes its local source rows, and prunes titles that no longer have any remaining source. It does not delete the remote Trakt or MDBList list. The aggregate **Collections** container and generated Discover categories remain non-deletable.

## Connecting VidHub

Add Fetcherr as a Jellyfin server in VidHub. If prompted for an Emby endpoint, use `http://YOUR_SERVER:9990/emby`.

## Jellyfin playback probe

`scripts/integration/jellyfin-playback-probe.mjs` is a client-side integration probe. It exercises a Jellyfin-compatible endpoint (Fetcherr by default, or a real Jellyfin server) through authentication, search, playback-info/media-source discovery, redirect handling, and a small provider byte request. It does not provide a mock Jellyfin server.

Run it with `npm run probe:jellyfin`. Set `JELLYFIN_BASE_URL` to target another endpoint and use the `JELLYFIN_PROBE_*` variables shown by `npm run probe:jellyfin -- --help` to select media and playback checks.

To probe a specific episode, set the series, season, and episode explicitly:

```bash
JELLYFIN_PROBE_MEDIA=episode \
JELLYFIN_PROBE_SERIES="Series name" \
JELLYFIN_PROBE_SEASON=2 \
JELLYFIN_PROBE_EPISODE=13 \
npm run probe:jellyfin
```

## Environment

| Variable | Description |
|---|---|
| `SERVER_URL` | External base URL used for playback redirects (required) |
| `PLAYBACK_SIGNING_SECRET` | Optional secret used to sign short-lived playback URLs. If omitted, Fetcherr generates and stores a persistent random secret in SQLite. |
| `MDBLIST_MAX_ITEMS` | Max items per MDBList list (default: 1000) |

All other configuration is managed through the Settings UI and stored in the database.
