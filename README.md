# @abstractsvg/music

Zero-dependency, multi-provider **Music REST API** written in TypeScript for Node.js 20+.

Supports no-auth music providers out of the box — **SoundCloud API v2** (auto-scraped public `client_id`), **Apple Music / iTunes**, **JioSaavn** (320kbps `.mp4`), **Deezer**, **Jamendo** (full MP3), and **LRCLIB** synced lyrics — plus optional upstream failover (`MUSIC_UPSTREAM`) with HTTP `Range` audio streaming and a built-in album art proxy.

## Credits

SoundCloud public `client_id` scraping, Apple Music / iTunes integration, and LRCLIB lyrics architecture inspired by [Rubiks-Head/MusicAPI](https://github.com/Rubiks-Head/MusicAPI).

## Quick Start

```bash
git clone https://github.com/abstractsvg/music-api.git
cd music-api
cp .env.example .env
npm start
```

Server starts on `http://localhost:3030` (override with `PORT`).

## Endpoints

### `GET /health`
Returns server status and available providers.

### `GET /api/music/search`
Search across music providers.

| Query Param | Default | Description |
| :--- | :--- | :--- |
| `q` | *(required)* | Search query (song, artist, album) |
| `provider` | `auto` | `auto`, `soundcloud`, `apple`, `jiosaavn`, `deezer`, or `jamendo` |
| `limit` | `30` | Max results (`1`–`50`) |

### `GET /api/music/stream`
Streams audio with full `Range` / seeking support.

| Query Param | Description |
| :--- | :--- |
| `id` | Track ID from `/api/music/search` |
| `source` | `soundcloud`, `apple`, `jiosaavn`, `deezer`, `jamendo`, or `auto` |
| `title` | *(optional)* Used for automatic failover |
| `artist` | *(optional)* Used for automatic failover |

### `GET /api/music/lyrics?title=...&artist=...`
Fetches synced + plain lyrics via **LRCLIB** (`lrclib.net/api/get`), zero auth required.

### `GET /api/music/art?u=<encoded_url>`
Proxies album cover images from allowlisted CDNs (`sndcdn.com`, `mzstatic.com`, `dzcdn.net`, `saavncdn.com`, `jamendo.com`, `tidal.com`, `googleusercontent.com`, `ytimg.com`) with `Cache-Control: public, max-age=86400`.

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3030` | HTTP listen port |
| `JAMENDO_CLIENT_ID` | public demo | Optional Jamendo API client ID |
| `MUSIC_UPSTREAM` | *(empty)* | Optional upstream server (e.g. `http://localhost:2010`) with automatic failover on `5xx` |
| `CORS_ORIGIN` | `*` | `Access-Control-Allow-Origin` header |

## License

MIT
