import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { fetchLyrics, resolveDeezerStream, searchDeezer } from './providers.ts'

try {
  process.loadEnvFile('.env')
} catch {}

const PORT = Number(process.env.PORT) || 3030
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*'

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
    return sendJson(response, 200, { ok: true, name: '@abstractsvg/music', provider: 'deezer' })
  }

  if (parsed.pathname === '/api/music/art') {
    const rawUrl = parsed.searchParams.get('u') ?? ''
    try {
      const imgUrl = new URL(rawUrl)
      if ((imgUrl.protocol === 'https:' || imgUrl.protocol === 'http:') && imgUrl.hostname.toLowerCase().endsWith('dzcdn.net')) {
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
    const q = (parsed.searchParams.get('q') ?? '').trim()
    const limit = Math.min(50, Math.max(1, Number(parsed.searchParams.get('limit')) || 30))
    try {
      const items = await searchDeezer(q, limit)
      return sendJson(response, 200, { items, albums: [], artists: [] })
    } catch {
      return sendJson(response, 502, { error: 'deezer search failed' })
    }
  }

  if (parsed.pathname === '/api/music/stream') {
    const id = parsed.searchParams.get('id') ?? ''
    const title = parsed.searchParams.get('title') ?? ''
    const artist = parsed.searchParams.get('artist') ?? ''
    try {
      let audioUrl: string | null = null
      if (id) audioUrl = await resolveDeezerStream(id)
      if (!audioUrl && (title || artist)) {
        const items = await searchDeezer(`${title} ${artist}`.trim(), 1)
        if (items[0]) audioUrl = await resolveDeezerStream(String(items[0].id))
      }
      if (!audioUrl) return sendJson(response, 404, { error: 'track not found on deezer' })
      return pipeRemote(audioUrl, request, response)
    } catch {
      return sendJson(response, 502, { error: 'deezer stream failed' })
    }
  }

  sendJson(response, 404, { error: 'not found' })
}

const server = createServer((req, res) => {
  void handleRequest(req, res)
})

server.listen(PORT, () => {
  console.log(`@abstractsvg/music (Deezer) listening on http://localhost:${PORT}`)
})
