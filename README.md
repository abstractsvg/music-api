# @abstractsvg/music

Zero-dependency **Deezer Music REST API** written in TypeScript for Node.js 20+, with in-memory search & stream-URL caching, HTTP `Range` audio streaming, `dzcdn.net` album art proxy, and **LRCLIB** synced lyrics.

## Quick Start

```bash
git clone https://github.com/abstractsvg/music-api.git
cd music-api
npm start
```

Server starts on `http://localhost:3030` (override with `PORT`).

## Endpoints

- `GET /health` — Server status
- `GET /api/music/search?q=<query>&limit=30` — Search Deezer tracks (cached 10 min)
- `GET /api/music/stream?id=<deezer_id>` — Stream audio with `Range` seeking support
- `GET /api/music/art?u=<encoded_dzcdn_url>` — Proxy Deezer album art (`Cache-Control: public, max-age=86400`)
- `GET /api/music/lyrics?title=<title>&artist=<artist>` — Synced + plain lyrics via LRCLIB

## Live Benchmarks (Production VPS)

| Endpoint | Cold | Warm / Cached | Status |
| :--- | ---: | ---: | :---: |
| `GET /api/music/search` (Deezer) | 190 ms | **< 5 ms** *(in-memory cache)* | `200` |
| `GET /api/music/stream` (Deezer, `bytes=0-16383`) | 2,106 ms | 380 ms | `206` |

## Credits

LRCLIB lyrics integration inspired by [Rubiks-Head/MusicAPI](https://github.com/Rubiks-Head/MusicAPI).

## License

MIT
