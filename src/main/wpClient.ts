import { readFile } from 'fs/promises'
import { basename, extname } from 'path'
import type { WpSite } from '../shared/types'
import { WpRestError } from '../shared/types'
import { loadSiteWithCreds } from './credentials'

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.json': 'application/json'
}

function mimeFromFilename(filename: string): string {
  const ext = extname(filename).toLowerCase()
  return MIME_BY_EXT[ext] ?? 'application/octet-stream'
}

export interface WpApi {
  site: WpSite
  baseUrl: string
  apiBase: string
  authHeader: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get: <T = any>(path: string, qs?: Record<string, string | number | undefined>) => Promise<T>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  post: <T = any>(path: string, body?: unknown) => Promise<T>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  put: <T = any>(path: string, body?: unknown) => Promise<T>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  del: <T = any>(path: string, qs?: Record<string, string | number | undefined>) => Promise<T>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  upload: <T = any>(path: string, filePath: string, fields?: Record<string, unknown>) => Promise<T>
}

export async function withWpClient<T>(
  rootPath: string,
  siteRef: string | undefined,
  cb: (api: WpApi) => Promise<T>
): Promise<T> {
  const { site, appPassword } = await loadSiteWithCreds(rootPath, siteRef)
  return cb(buildApi(site, appPassword))
}

export function buildApi(site: WpSite, appPassword: string): WpApi {
  const baseUrl = site.baseUrl.replace(/\/+$/, '')
  const apiBase = `${baseUrl}/wp-json`
  const authHeader = 'Basic ' + Buffer.from(`${site.username}:${appPassword}`).toString('base64')

  async function request<T>(
    method: string,
    path: string,
    opts?: { qs?: Record<string, string | number | undefined>; body?: unknown }
  ): Promise<T> {
    const url = new URL(`${apiBase}${path}`)
    if (opts?.qs) {
      for (const [k, v] of Object.entries(opts.qs)) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
      }
    }
    const headers: Record<string, string> = {
      Authorization: authHeader,
      'User-Agent': 'rose-wordpress/1.0',
      Accept: 'application/json'
    }
    if (opts?.body !== undefined) headers['Content-Type'] = 'application/json'

    const res = await fetch(url.toString(), {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined
    })
    return parseResponse<T>(res, method, path)
  }

  async function upload<T>(path: string, filePath: string, fields?: Record<string, unknown>): Promise<T> {
    const buf = await readFile(filePath)
    const filename = basename(filePath)
    const contentType = mimeFromFilename(filename)
    const headers: Record<string, string> = {
      Authorization: authHeader,
      'User-Agent': 'rose-wordpress/1.0',
      Accept: 'application/json',
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename.replace(/"/g, '')}"`,
      'Content-Length': String(buf.byteLength)
    }
    const res = await fetch(`${apiBase}${path}`, { method: 'POST', headers, body: buf })
    const created = await parseResponse<{ id: number } & T>(res, 'POST', path)
    if (fields && Object.keys(fields).length > 0 && typeof created.id === 'number') {
      return request<T>('POST', `${path}/${created.id}`, { body: fields })
    }
    return created
  }

  return {
    site,
    baseUrl,
    apiBase,
    authHeader,
    get: (path, qs) => request('GET', path, { qs }),
    post: (path, body) => request('POST', path, { body }),
    put: (path, body) => request('PUT', path, { body }),
    del: (path, qs) => request('DELETE', path, { qs }),
    upload
  }
}

async function parseResponse<T>(res: Response, method: string, path: string): Promise<T> {
  const text = await res.text()
  let body: unknown = null
  if (text) {
    try { body = JSON.parse(text) } catch { /* not JSON */ }
  }
  if (!res.ok) {
    const errBody = body as { code?: string; message?: string; data?: { status?: number } } | null
    const code = errBody?.code ?? `http_${res.status}`
    const message = errBody?.message ?? `${res.status} ${res.statusText}`
    const status = errBody?.data?.status ?? res.status
    throw new WpRestError(code, message, status, method, path)
  }
  return body as T
}
