export type TrackItem = {
  id: number
  title: string
  artist: string
  album?: string
  artwork: string
  duration: number
  explicit?: boolean
  source: 'deezer'
}

const searchCache = new Map<string, { at: number; items: TrackItem[] }>()
const streamCache = new Map<string, { at: number; url: string }>()
const CACHE_TTL_MS = 10 * 60 * 1000

export async function searchDeezer(query: string, limit = 30): Promise<TrackItem[]> {
  if (!query.trim()) return []
  const key = `${query.trim().toLowerCase()}:${limit}`
  const hit = searchCache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.items

  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=${limit}`
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) })
  if (!res.ok) return []
  const data = (await res.json()) as {
    data?: {
      id: number
      title: string
      duration: number
      explicit_lyrics?: boolean
      artist?: { name?: string }
      album?: { title?: string; cover_big?: string; cover_medium?: string }
    }[]
  }
  const items: TrackItem[] = (data.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist?.name ?? 'Unknown Artist',
    album: t.album?.title ?? '',
    artwork: t.album?.cover_big || t.album?.cover_medium || '',
    duration: t.duration || 0,
    explicit: Boolean(t.explicit_lyrics),
    source: 'deezer',
  }))
  if (searchCache.size > 500) searchCache.delete(searchCache.keys().next().value!)
  searchCache.set(key, { at: Date.now(), items })
  return items
}

export async function resolveDeezerStream(id: string): Promise<string | null> {
  const hit = streamCache.get(id)
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.url

  const res = await fetch(`https://api.deezer.com/track/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { preview?: string }
  if (!data.preview) return null
  if (streamCache.size > 1000) streamCache.delete(streamCache.keys().next().value!)
  streamCache.set(id, { at: Date.now(), url: data.preview })
  return data.preview
}

export async function fetchLyrics(title: string, artist: string): Promise<{ syncedLyrics?: string; plainLyrics?: string } | null> {
  if (!title.trim()) return null
  const url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`
  const res = await fetch(url, { headers: { 'user-agent': '@abstractsvg/music' }, signal: AbortSignal.timeout(6_000) })
  if (!res.ok) return null
  const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string }
  return { syncedLyrics: data.syncedLyrics, plainLyrics: data.plainLyrics }
}
