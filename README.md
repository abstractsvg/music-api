# @abstractsvg/music

Zero-dependency, multi-provider **Music REST API** written in TypeScript for Node.js 20+.

Supports **JioSaavn** (320kbps `.mp4`), **Deezer**, **Jamendo** (full MP3), and optional upstream failover (`MUSIC_UPSTREAM`) with HTTP `Range` audio streaming and a built-in album art proxy.

## Quick Start

```bash
git clone https://github.com/abstractsvg/music.git
cd music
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
| `provider` | `auto` | `auto`, `jiosaavn`, `deezer`, or `jamendo` |
| `limit` | `30` | Max results (`1`–`50`) |

Example:
```bash
curl "http://localhost:3030/api/music/search?q=God+Is+Kanye+West&provider=deezer&limit=5"
```

### `GET /api/music/stream`
Streams audio with full `Range` / seeking support.

| Query Param | Description |
| :--- | :--- |
| `id` | Track ID from `/api/music/search` |
| `source` | `jiosaavn`, `deezer`, `jamendo`, or `auto` |
| `title` | *(optional)* Used for automatic failover |
| `artist` | *(optional)* Used for automatic failover |

### `GET /api/music/art?u=<encoded_url>`
Proxies album cover images from allowlisted CDNs (`dzcdn.net`, `saavncdn.com`, `jamendo.com`, `tidal.com`, `googleusercontent.com`, `ytimg.com`) with `Cache-Control: public, max-age=86400`.

## Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3030` | HTTP listen port |
| `JAMENDO_CLIENT_ID` | public demo | Optional Jamendo API client ID |
| `MUSIC_UPSTREAM` | *(empty)* | Optional upstream server (e.g. `http://localhost:2010`) with automatic failover on `5xx` |
| `CORS_ORIGIN` | `*` | `Access-Control-Allow-Origin` header |

## License

MIT
