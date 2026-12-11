import { createDecipheriv } from 'node:crypto'

export type MusicProvider = 'auto' | 'soundcloud' | 'jiosaavn'

export type TrackItem = {
  id: string | number
  title: string
  artist: string
  album?: string
  artwork: string
  duration: number
  explicit?: boolean
  source: 'soundcloud' | 'jiosaavn'
}

const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function decodeHtml(str: string): string {
  return str
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replaceAll('&#039;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
}

let scClientId = ''
let scClientIdAt = 0

async function getSoundCloudClientId(): Promise<string> {
  if (scClientId && Date.now() - scClientIdAt < 12 * 60 * 60 * 1000) return scClientId
  const html = await fetch('https://soundcloud.com/', {
    headers: { 'user-agent': BROWSER_UA },
    signal: AbortSignal.timeout(8_000),
  }).then((r) => (r.ok ? r.text() : ''))
  const scripts = [...html.matchAll(/<script crossorigin src="([^"]+)"/g)].map((m) => m[1])
  for (let i = scripts.length - 1; i >= 0; i--) {
    const src = scripts[i].startsWith('/') ? `https://soundcloud.com${scripts[i]}` : scripts[i]
    try {
      const js = await fetch(src, { signal: AbortSignal.timeout(6_000) }).then((r) => (r.ok ? r.text() : ''))
      const match = js.match(/client_id[:=]\s*["']([0-9a-zA-Z]{32})["']/)
      if (match?.[1]) {
        scClientId = match[1]
        scClientIdAt = Date.now()
        return scClientId
      }
    } catch {}
  }
  return ''
}

export async function searchSoundCloud(query: string, limit = 30): Promise<TrackItem[]> {
  if (!query.trim()) return []
  const cid = await getSoundCloudClientId()
  if (!cid) return []
  const url = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${encodeURIComponent(cid)}&limit=${limit}`
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) })
  if (!res.ok) return []
  const data = (await res.json()) as {
    collection?: {
      id: number
      title?: string
      duration?: number
      artwork_url?: string
      user?: { username?: string; avatar_url?: string }
      media?: { transcodings?: { format?: { protocol?: string } }[] }
    }[]
  }
  return (data.collection ?? [])
    .filter((t) => t.media?.transcodings?.some((tr) => tr.format?.protocol === 'progressive'))
    .map((t) => ({
      id: t.id,
      title: t.title || 'Untitled',
      artist: t.user?.username || 'Unknown Artist',
      artwork: (t.artwork_url || t.user?.avatar_url || '').replace('-large', '-t500x500'),
      duration: Math.round((t.duration || 0) / 1000),
      source: 'soundcloud' as const,
    }))
}

export async function resolveSoundCloudStream(id: string): Promise<string | null> {
  const cid = await getSoundCloudClientId()
  if (!cid) return null
  const res = await fetch(`https://api-v2.soundcloud.com/tracks/${encodeURIComponent(id)}?client_id=${encodeURIComponent(cid)}`, {
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) return null
  const track = (await res.json()) as {
    media?: { transcodings?: { url?: string; format?: { protocol?: string } }[] }
  }
  const prog = track.media?.transcodings?.find((tr) => tr.format?.protocol === 'progressive' && tr.url)
  if (!prog?.url) return null
  const sep = prog.url.includes('?') ? '&' : '?'
  const mediaRes = await fetch(`${prog.url}${sep}client_id=${encodeURIComponent(cid)}`, {
    signal: AbortSignal.timeout(8_000),
  })
  if (!mediaRes.ok) return null
  const media = (await mediaRes.json()) as { url?: string }
  return media.url || null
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

export async function fetchLyrics(title: string, artist: string): Promise<{ syncedLyrics?: string; plainLyrics?: string } | null> {
  if (!title.trim()) return null
  const url = `https://lrclib.net/api/get?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`
  const res = await fetch(url, { headers: { 'user-agent': '@abstractsvg/music' }, signal: AbortSignal.timeout(6_000) })
  if (!res.ok) return null
  const data = (await res.json()) as { syncedLyrics?: string; plainLyrics?: string }
  return { syncedLyrics: data.syncedLyrics, plainLyrics: data.plainLyrics }
}

export async function searchAuto(query: string, limit = 30): Promise<TrackItem[]> {
  const [sc, jio] = await Promise.all([
    searchSoundCloud(query, Math.ceil(limit / 2)).catch(() => [] as TrackItem[]),
    searchJioSaavn(query, Math.ceil(limit / 2)).catch(() => [] as TrackItem[]),
  ])
  return [...sc, ...jio].slice(0, limit)
}
