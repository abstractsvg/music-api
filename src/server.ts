import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import {
  fetchLyrics,
  resolveAppleStream,
  resolveDeezerStream,
  resolveJamendoStream,
  resolveJioSaavnStream,
  resolveSoundCloudStream,
  searchApple,
  searchAuto,
  searchDeezer,
  searchJamendo,
  searchJioSaavn,
  searchSoundCloud,
} from './providers.ts'

try {
  process.loadEnvFile('.env')
} catch {}

const PORT = Number(process.env.PORT) || 3030
const UPSTREAM = (process.env.MUSIC_UPSTREAM || '').trim()
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*'
const ALLOWED_ART_HOSTS = ['sndcdn.com', 'mzstatic.com', 'dzcdn.net', 'saavncdn.com', 'jamendo.com', 'tidal.com', 'googleusercontent.com', 'ytimg.com']
const FORWARDED = ['range', 'accept', 'accept-encoding', 'if-none-match', 'if-modified-since', 'if-range', 'content-type']

function sendJson(response: ServerResponse, status: number, payload: unknown) {
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(payload))
}

function pipeRemote(remoteUrl: string, request: IncomingMessage, response: ServerResponse, maxAge = 3600) {
  const target = new URL(remoteUrl)
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest
  const headers: Record<string, string> = {
    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
  }
  for (const name of ['range', 'if-range']) {
    const val = request.headers[name]
    if (typeof val === 'string') headers[name] = val
  }
  const outgoing = send(target, { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers }, (incoming) => {
    if (incoming.statusCode && incoming.statusCode >= 300 && incoming.statusCode < 400 && incoming.headers.location) {
      incoming.resume()
      pipeRemote(new URL(incoming.headers.location, target).toString(), request, response, maxAge)
      return
    }
    const outHeaders: Record<string, string | string[]> = {}
    for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = incoming.headers[key]
      if (v) outHeaders[key] = v
    }
    outHeaders['cache-control'] = `public, max-age=${maxAge}`
    response.writeHead(incoming.statusCode ?? 200, outHeaders)
    incoming.pipe(response)
  })
  outgoing.on('error', () => {
    if (response.headersSent) return void response.destroy()
    sendJson(response, 502, { error: 'upstream media stream failed' })
  })
  response.on('close', () => outgoing.destroy())
  outgoing.end()
}

async function fallbackStream(title: string, artist: string, request: IncomingMessage, response: ServerResponse): Promise<boolean> {
  const q = `${title} ${artist}`.trim()
  if (!q) return false
  try {
    const jio = await searchJioSaavn(q, 3)
    if (jio[0]) {
      const url = await resolveJioSaavnStream(String(jio[0].id))
      if (url) {
        pipeRemote(url, request, response)
        return true
      }
    }
  } catch {}
  try {
    const dz = await searchDeezer(q, 3)
    if (dz[0]) {
      const url = await resolveDeezerStream(String(dz[0].id))
      if (url) {
        pipeRemote(url, request, response)
        return true
      }
    }
  } catch {}
  return false
}

function proxyToUpstream(request: IncomingMessage, response: ServerResponse, parsed: URL) {
  const target = new URL(request.url ?? '/', UPSTREAM)
  const send = target.protocol === 'https:' ? httpsRequest : httpRequest
  const headers: Record<string, string> = {}
  for (const name of FORWARDED) {
    const value = request.headers[name]
    if (typeof value === 'string') headers[name] = value
  }
  const outgoing = send(target, { method: request.method, headers }, (incoming) => {
    const status = incoming.statusCode ?? 502
    if (parsed.pathname === '/api/music/stream' && status >= 500) {
      incoming.resume()
      const title = parsed.searchParams.get('title') ?? ''
      const artist = parsed.searchParams.get('artist') ?? ''
      void fallbackStream(title, artist, request, response).then((ok) => {
        if (!ok && !response.headersSent) sendJson(response, 502, { error: 'track unavailable on all sources' })
      })
      return
    }
    response.writeHead(status, incoming.headers)
    incoming.pipe(response)
  })
  outgoing.on('error', () => {
    if (response.headersSent) return void response.destroy()
    sendJson(response, 502, { error: 'upstream music server unreachable' })
  })
  response.on('close', () => outgoing.destroy())
  request.pipe(outgoing)
}

export async function handleRequest(request: IncomingMessage, response: ServerResponse) {
  response.setHeader('access-control-allow-origin', CORS_ORIGIN)
  response.setHeader('access-control-allow-methods', 'GET, HEAD, OPTIONS')
  response.setHeader('access-control-allow-headers', 'Range, Content-Type')
  if (request.method === 'OPTIONS') {
    response.statusCode = 204
    return void response.end()
  }

  const parsed = new URL(request.url ?? '/', 'http://localhost')

  if (parsed.pathname === '/health' || parsed.pathname === '/') {
    return sendJson(response, 200, {
      ok: true,
      name: '@abstractsvg/music',
      providers: ['auto', 'soundcloud', 'apple', 'jiosaavn', 'deezer', 'jamendo'],
      upstreamConfigured: Boolean(UPSTREAM),
    })
  }

  if (parsed.pathname === '/api/music/art') {
    const rawUrl = parsed.searchParams.get('u') ?? ''
    try {
      const imgUrl = new URL(rawUrl)
      const host = imgUrl.hostname.toLowerCase()
      if ((imgUrl.protocol === 'https:' || imgUrl.protocol === 'http:') && ALLOWED_ART_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
        return pipeRemote(imgUrl.toString(), request, response, 86_400)
      }
    } catch {}
    return sendJson(response, 400, { error: 'unsupported artwork host' })
  }

  if (parsed.pathname === '/api/music/lyrics') {
    const title = (parsed.searchParams.get('title') ?? '').trim()
    const artist = (parsed.searchParams.get('artist') ?? '').trim()
    const lyrics = await fetchLyrics(title, artist).catch(() => null)
    return sendJson(response, lyrics ? 200 : 404, lyrics ?? { error: 'lyrics not found' })
  }

  if (parsed.pathname === '/api/music/search') {
    const provider = (parsed.searchParams.get('provider') ?? 'auto').toLowerCase()
    const q = (parsed.searchParams.get('q') ?? '').trim()
    const limit = Math.min(50, Math.max(1, Number(parsed.searchParams.get('limit')) || 30))
    if (provider === 'auto' && UPSTREAM) return proxyToUpstream(request, response, parsed)
    try {
      const items =
        provider === 'soundcloud'
          ? await searchSoundCloud(q, limit)
          : provider === 'apple'
            ? await searchApple(q, limit)
            : provider === 'jiosaavn'
              ? await searchJioSaavn(q, limit)
              : provider === 'deezer'
                ? await searchDeezer(q, limit)
                : provider === 'jamendo'
                  ? await searchJamendo(q, limit)
                  : await searchAuto(q, limit)
      return sendJson(response, 200, { items, albums: [], artists: [] })
    } catch {
      return sendJson(response, 502, { error: `${provider} search failed` })
    }
  }

  if (parsed.pathname === '/api/music/stream') {
    const source = (parsed.searchParams.get('source') ?? 'auto').toLowerCase()
    const id = parsed.searchParams.get('id') ?? ''
    if (source === 'soundcloud' || source === 'apple' || source === 'jiosaavn' || source === 'deezer' || source === 'jamendo') {
      try {
        const audioUrl =
          source === 'soundcloud'
            ? await resolveSoundCloudStream(id)
            : source === 'apple'
              ? await resolveAppleStream(id)
              : source === 'jiosaavn'
                ? await resolveJioSaavnStream(id)
                : source === 'deezer'
                  ? await resolveDeezerStream(id)
                  : await resolveJamendoStream(id)
        if (!audioUrl) return sendJson(response, 404, { error: `track not available on ${source}` })
        return pipeRemote(audioUrl, request, response)
      } catch {
        return sendJson(response, 502, { error: `${source} stream failed` })
      }
    }
    if (UPSTREAM) return proxyToUpstream(request, response, parsed)
    const ok = await fallbackStream(parsed.searchParams.get('title') ?? '', parsed.searchParams.get('artist') ?? '', request, response)
    if (!ok && !response.headersSent) sendJson(response, 404, { error: 'track not found' })
    return
  }

  if (UPSTREAM && parsed.pathname.startsWith('/api/music/')) {
    return proxyToUpstream(request, response, parsed)
  }

  sendJson(response, 404, { error: 'not found' })
}

const server = createServer((req, res) => {
  void handleRequest(req, res)
})

server.listen(PORT, () => {
  console.log(`@abstractsvg/music listening on http://localhost:${PORT}`)
})
