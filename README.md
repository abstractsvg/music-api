# @abstractsvg/music

Zero-dependency, multi-provider **Music REST API** written in TypeScript for Node.js 20+.

Full-length, zero-auth music streaming out of the box — **SoundCloud API v2** (auto-scraped public `client_id`), **JioSaavn** (320kbps `.mp4`), and **LRCLIB** synced lyrics — plus optional upstream failover (`MUSIC_UPSTREAM`) with HTTP `Range` audio streaming and a built-in album art proxy.

## Credits

SoundCloud public `client_id` scraping and LRCLIB lyrics architecture inspired by [Rubiks-Head/MusicAPI](https://github.com/Rubiks-Head/MusicAPI).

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
Returns server status and available providers (`auto`, `soundcloud`, `jiosaavn`).

### `GET /api/music/search`
| Query Param | Default | Description |
| :--- | :--- | :--- |
| `q` | *(required)* | Search query (song, artist, album) |
| `provider` | `auto` | `auto`, `soundcloud`, or `jiosaavn` |
| `limit` | `30` | Max results (`1`–`50`) |

### `GET /api/music/stream`
Streams full-length audio with `Range` / seeking support.

| Query Param | Description |
| :--- | :--- |
| `id` | Track ID from `/api/music/search` |
| `source` | `soundcloud`, `jiosaavn`, or `auto` |
| `title` | *(optional)* Used for automatic failover |
| `artist` | *(optional)* Used for automatic failover |

### `GET /api/music/lyrics?title=...&artist=...`
Fetches synced + plain lyrics via **LRCLIB** (`lrclib.net/api/get`).

### `GET /api/music/art?u=<encoded_url>`
Proxies album cover images from allowlisted CDNs (`sndcdn.com`, `saavncdn.com`, `tidal.com`, `googleusercontent.com`, `ytimg.com`).

## License

MIT
