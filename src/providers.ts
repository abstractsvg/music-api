import { createDecipheriv } from 'node:crypto'

export type MusicProvider = 'auto' | 'jiosaavn' | 'deezer' | 'jamendo'

export type TrackItem = {
  id: string | number
  title: string
  artist: string
  album?: string
  artwork: string
  duration: number
  explicit?: boolean
  source: 'jiosaavn' | 'deezer' | 'jamendo'
}

const JAMENDO_CLIENT_ID = process.env.JAMENDO_CLIENT_ID || '56d30c95'
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function decodeHtml(str: string): string {
  return str
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replaceAll('&#039;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
}

function decryptJioSaavnUrl(encrypted: string): string {
  try {
    const decipher = createDecipheriv('des-ecb', Buffer.from('38346591', 'utf8'), null)
    decipher.setAutoPadding(true)
    const decrypted = Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8')
    return decrypted.replace('_96.mp4', '_320.mp4').replace(/^http:\/\//, 'https://')
  } catch {
    return ''
  }
}

export async function searchJioSaavn(query: string, limit = 30): Promise<TrackItem[]> {
  if (!query.trim()) return []
  const url = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=${encodeURIComponent(query)}&n=${limit}`
  const res = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA },
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) return []
  const data = (await res.json()) as { results?: Record<string, unknown>[] }
  const items: TrackItem[] = []
  for (const row of data.results ?? []) {
    const id = String(row.id ?? '')
    const more = (row.more_info ?? {}) as Record<string, unknown>
    const artistMap = (more.artistMap ?? {}) as { primary_artists?: { name?: string }[] }
    const artist =
      artistMap.primary_artists?.map((a) => a.name).filter(Boolean).join(', ') ||
      String(row.subtitle ?? '').split(' - ')[0] ||
      'Unknown Artist'
    if (!id) continue
    items.push({
      id,
      title: decodeHtml(String(row.title ?? 'Untitled')),
      artist: decodeHtml(artist),
      album: decodeHtml(String(more.album ?? '')),
      artwork: String(row.image ?? '').replace('150x150', '500x500'),
      duration: Number(more.duration ?? 0) || 0,
      explicit: String(row.explicit_content ?? '0') === '1',
      source: 'jiosaavn',
    })
  }
  return items
}

export async function resolveJioSaavnStream(id: string): Promise<string | null> {
  const url = `https://www.jiosaavn.com/api.php?__call=song.getDetails&_format=json&_marker=0&api_version=4&ctx=web6dot0&pids=${encodeURIComponent(id)}`
  const res = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA },
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { songs?: { more_info?: { encrypted_media_url?: string } }[] }
  const enc = data.songs?.[0]?.more_info?.encrypted_media_url
  if (!enc) return null
  return decryptJioSaavnUrl(enc) || null
}

export async function searchDeezer(query: string, limit = 30): Promise<TrackItem[]> {
  if (!query.trim()) return []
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
  return (data.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    artist: t.artist?.name ?? 'Unknown Artist',
    album: t.album?.title ?? '',
    artwork: t.album?.cover_big || t.album?.cover_medium || '',
    duration: t.duration || 0,
    explicit: Boolean(t.explicit_lyrics),
    source: 'deezer',
  }))
}

export async function resolveDeezerStream(id: string): Promise<string | null> {
  const res = await fetch(`https://api.deezer.com/track/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) return null
  const data = (await res.json()) as { preview?: string }
  return data.preview || null
}

export async function searchJamendo(query: string, limit = 30): Promise<TrackItem[]> {
  if (!query.trim()) return []
  const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(JAMENDO_CLIENT_ID)}&format=json&limit=${limit}&search=${encodeURIComponent(query)}&audioformat=mp32`
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) })
  if (!res.ok) return []
  const data = (await res.json()) as {
    results?: { id: string; name: string; artist_name: string; album_name?: string; album_image?: string; image?: string; duration: number }[]
  }
  return (data.results ?? []).map((t) => ({
    id: t.id,
    title: t.name,
    artist: t.artist_name || 'Unknown Artist',
    album: t.album_name || '',
    artwork: t.album_image || t.image || '',
    duration: Number(t.duration) || 0,
    source: 'jamendo',
  }))
}

export async function resolveJamendoStream(id: string): Promise<string | null> {
  const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(JAMENDO_CLIENT_ID)}&format=json&id=${encodeURIComponent(id)}&audioformat=mp32`
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) })
  if (!res.ok) return null
  const data = (await res.json()) as { results?: { audio?: string }[] }
  return data.results?.[0]?.audio || null
}

export async function searchAuto(query: string, limit = 30): Promise<TrackItem[]> {
  const [jio, dz] = await Promise.all([
    searchJioSaavn(query, Math.ceil(limit / 2)).catch(() => [] as TrackItem[]),
    searchDeezer(query, Math.ceil(limit / 2)).catch(() => [] as TrackItem[]),
  ])
  if (jio.length + dz.length > 0) return [...jio, ...dz].slice(0, limit)
  return searchJamendo(query, limit).catch(() => [] as TrackItem[])
}
