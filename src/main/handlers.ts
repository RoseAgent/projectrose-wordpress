import { ipcMain } from 'electron'
import type { ExtensionMainContext } from '../../../../ProjectRose/src/shared/extension-contract'
import type {
  WpSite, WpCreds, TestConnectionResult, WpDiscovery
} from '../shared/types'
import { WpRestError } from '../shared/types'
import {
  readSitesAndCreds, writeSites, writeCreds, loadSiteWithCreds
} from './credentials'
import { buildApi } from './wpClient'
import { probeAndDiscover, refreshSiteDiscovery } from './discovery'
import { mdToHtml, htmlToMd, detectGutenberg } from './markdownConvert'

interface SiteUpsertInput {
  id?: string
  name: string
  baseUrl: string
  username: string
  appPassword?: string
}

function uuid(): string {
  // RFC4122-ish v4
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('crypto').randomUUID() as string
}

async function asJson<T>(fn: () => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const data = await fn()
    return { ok: true, data }
  } catch (err) {
    if (err instanceof WpRestError) return { ok: false, error: err.formatForAgent() }
    return { ok: false, error: (err as Error).message }
  }
}

export function registerHandlers(ctx: ExtensionMainContext): () => void {
  const { rootPath } = ctx
  const channels: string[] = []

  function handle(name: string, fn: (...args: unknown[]) => Promise<unknown>): void {
    ipcMain.handle(name, async (_event, ...args) => fn(...args))
    channels.push(name)
  }

  // ---- Sites ----------------------------------------------------------------
  handle('rose-wordpress:sites.list', async () => {
    const { sites, creds } = await readSitesAndCreds(rootPath)
    return sites.map(s => ({ ...s, hasAppPassword: Boolean(creds[s.id]?.appPassword) }))
  })

  handle('rose-wordpress:sites.upsert', async (input) => {
    const { id, name, baseUrl, username, appPassword } = (input ?? {}) as SiteUpsertInput
    if (!name || !baseUrl || !username) return { ok: false, error: 'name, baseUrl, and username are required.' }
    const trimmedName = String(name).trim()
    const trimmedBaseUrl = String(baseUrl).trim().replace(/\/+$/, '')
    const trimmedUser = String(username).trim()

    const { sites: existingSites, creds: existingCreds } = await readSitesAndCreds(rootPath)
    const dup = existingSites.find(s => s.name === trimmedName && s.id !== id)
    if (dup) return { ok: false, error: `A site named "${trimmedName}" already exists.` }

    const siteId = id ?? uuid()
    const updatedSite: WpSite = (() => {
      const existing = existingSites.find(s => s.id === siteId)
      return {
        id: siteId,
        name: trimmedName,
        baseUrl: trimmedBaseUrl,
        username: trimmedUser,
        discovery: existing?.discovery
      }
    })()

    const newSites = id
      ? existingSites.map(s => s.id === id ? updatedSite : s)
      : [...existingSites, updatedSite]
    await writeSites(rootPath, newSites)

    if (appPassword !== undefined && appPassword !== '') {
      const newCreds: WpCreds = { ...existingCreds, [siteId]: { appPassword } }
      await writeCreds(rootPath, newCreds)
    }

    return { ok: true, site: { ...updatedSite, hasAppPassword: Boolean(appPassword || existingCreds[siteId]?.appPassword) } }
  })

  handle('rose-wordpress:sites.remove', async (id) => {
    const siteId = String(id)
    const { sites, creds } = await readSitesAndCreds(rootPath)
    const newSites = sites.filter(s => s.id !== siteId)
    const newCreds: WpCreds = { ...creds }; delete newCreds[siteId]
    await writeSites(rootPath, newSites)
    await writeCreds(rootPath, newCreds)
    return { ok: true }
  })

  handle('rose-wordpress:sites.testConnection', async (input) => {
    const { baseUrl, username, appPassword } = (input ?? {}) as { baseUrl: string; username: string; appPassword: string }
    const result = await probeAndDiscover({
      baseUrl: String(baseUrl ?? ''),
      username: String(username ?? ''),
      appPassword: String(appPassword ?? '')
    })
    return result as TestConnectionResult
  })

  handle('rose-wordpress:sites.refreshDiscovery', async (id) => {
    const result = await refreshSiteDiscovery(rootPath, String(id))
    return result
  })

  // ---- Generic helpers ------------------------------------------------------
  async function withSite<T>(siteRef: string | undefined, cb: (api: ReturnType<typeof buildApi>, discovery: WpDiscovery | undefined) => Promise<T>): Promise<T> {
    const { site, appPassword } = await loadSiteWithCreds(rootPath, siteRef)
    return cb(buildApi(site, appPassword), site.discovery)
  }

  // ---- Posts / pages / CPTs -------------------------------------------------
  handle('rose-wordpress:posts.list', (input) => asJson(async () => {
    const { site, postType, status, search, page, perPage } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api, discovery) => {
      const slug = (postType as string) ?? 'post'
      const restBase = discovery?.postTypes.find(t => t.slug === slug)?.rest_base ?? slug
      return api.get(`/wp/v2/${restBase}`, {
        context: 'edit',
        status: (status as string) ?? 'any',
        search: search as string | undefined,
        page: (page as number) ?? 1,
        per_page: (perPage as number) ?? 20
      })
    })
  }))

  handle('rose-wordpress:posts.get', (input) => asJson(async () => {
    const { site, postType, id } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api, discovery) => {
      const slug = (postType as string) ?? 'post'
      const restBase = discovery?.postTypes.find(t => t.slug === slug)?.rest_base ?? slug
      const post = await api.get(`/wp/v2/${restBase}/${id}`, { context: 'edit' })
      const raw = (post as { content?: { raw?: string } }).content?.raw ?? ''
      return { ...post, _gutenberg: detectGutenberg(raw) }
    })
  }))

  handle('rose-wordpress:posts.create', (input) => asJson(async () => {
    const { site, postType, payload, bodyFormat } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api, discovery) => {
      const slug = (postType as string) ?? 'post'
      const restBase = discovery?.postTypes.find(t => t.slug === slug)?.rest_base ?? slug
      const body = { ...(payload as Record<string, unknown>) }
      if (typeof body.content === 'string' && bodyFormat === 'markdown') body.content = mdToHtml(body.content)
      return api.post(`/wp/v2/${restBase}`, body)
    })
  }))

  handle('rose-wordpress:posts.update', (input) => asJson(async () => {
    const { site, postType, id, payload, bodyFormat } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api, discovery) => {
      const slug = (postType as string) ?? 'post'
      const restBase = discovery?.postTypes.find(t => t.slug === slug)?.rest_base ?? slug
      const body = { ...(payload as Record<string, unknown>) }
      if (typeof body.content === 'string' && bodyFormat === 'markdown') body.content = mdToHtml(body.content)
      return api.post(`/wp/v2/${restBase}/${id}`, body)
    })
  }))

  handle('rose-wordpress:posts.delete', (input) => asJson(async () => {
    const { site, postType, id, force } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api, discovery) => {
      const slug = (postType as string) ?? 'post'
      const restBase = discovery?.postTypes.find(t => t.slug === slug)?.rest_base ?? slug
      return api.del(`/wp/v2/${restBase}/${id}`, force ? { force: 'true' } : undefined)
    })
  }))

  // Body conversions for the editor
  handle('rose-wordpress:editor.htmlToMd', async (html) => htmlToMd(String(html ?? '')))
  handle('rose-wordpress:editor.mdToHtml', async (md) => mdToHtml(String(md ?? '')))
  handle('rose-wordpress:editor.detectGutenberg', async (html) => detectGutenberg(String(html ?? '')))

  // ---- Media ----------------------------------------------------------------
  handle('rose-wordpress:media.list', (input) => asJson(async () => {
    const { site, mediaType, search, page, perPage } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.get('/wp/v2/media', {
        context: 'edit',
        media_type: mediaType as string | undefined,
        search: search as string | undefined,
        page: (page as number) ?? 1,
        per_page: (perPage as number) ?? 24
      })
    )
  }))

  handle('rose-wordpress:media.upload', (input) => asJson(async () => {
    const { site, filePath, fields } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.upload('/wp/v2/media', String(filePath), fields as Record<string, unknown> | undefined)
    )
  }))

  handle('rose-wordpress:media.update', (input) => asJson(async () => {
    const { site, id, payload } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.post(`/wp/v2/media/${id}`, payload)
    )
  }))

  handle('rose-wordpress:media.delete', (input) => asJson(async () => {
    const { site, id, force } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.del(`/wp/v2/media/${id}`, force ? { force: 'true' } : undefined)
    )
  }))

  // ---- Comments -------------------------------------------------------------
  handle('rose-wordpress:comments.list', (input) => asJson(async () => {
    const { site, status, postId, page, perPage } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.get('/wp/v2/comments', {
        context: 'edit',
        status: (status as string) ?? 'approve,hold,spam',
        post: postId as number | undefined,
        page: (page as number) ?? 1,
        per_page: (perPage as number) ?? 20
      })
    )
  }))

  handle('rose-wordpress:comments.update', (input) => asJson(async () => {
    const { site, id, status, content } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.post(`/wp/v2/comments/${id}`, status ? { status } : { content })
    )
  }))

  handle('rose-wordpress:comments.reply', (input) => asJson(async () => {
    const { site, postId, parent, content } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.post('/wp/v2/comments', { post: postId, parent, content })
    )
  }))

  handle('rose-wordpress:comments.delete', (input) => asJson(async () => {
    const { site, id, force } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.del(`/wp/v2/comments/${id}`, force ? { force: 'true' } : undefined)
    )
  }))

  // ---- Users ----------------------------------------------------------------
  handle('rose-wordpress:users.list', (input) => asJson(async () => {
    const { site, role, search, page, perPage } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.get('/wp/v2/users', {
        context: 'edit',
        roles: role as string | undefined,
        search: search as string | undefined,
        page: (page as number) ?? 1,
        per_page: (perPage as number) ?? 50
      })
    )
  }))

  handle('rose-wordpress:users.get', (input) => asJson(async () => {
    const { site, id } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.get(`/wp/v2/users/${id}`, { context: 'edit' })
    )
  }))

  handle('rose-wordpress:users.create', (input) => asJson(async () => {
    const { site, payload } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.post('/wp/v2/users', payload)
    )
  }))

  handle('rose-wordpress:users.update', (input) => asJson(async () => {
    const { site, id, payload } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.post(`/wp/v2/users/${id}`, payload)
    )
  }))

  handle('rose-wordpress:users.delete', (input) => asJson(async () => {
    const { site, id, reassign } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) =>
      api.del(`/wp/v2/users/${id}`, { force: 'true', reassign: String(reassign) })
    )
  }))

  // ---- Plugins / Themes -----------------------------------------------------
  handle('rose-wordpress:plugins.list', (input) => asJson(async () => {
    const { site } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) => api.get('/wp/v2/plugins', { context: 'edit' }))
  }))

  handle('rose-wordpress:plugins.action', (input) => asJson(async () => {
    const { site, action, plugin, slug, activate } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) => {
      switch (action) {
        case 'activate':   return api.post(`/wp/v2/plugins/${encodeURIComponent(String(plugin))}`, { status: 'active' })
        case 'deactivate': return api.post(`/wp/v2/plugins/${encodeURIComponent(String(plugin))}`, { status: 'inactive' })
        case 'install':    return api.post('/wp/v2/plugins', { slug, status: activate ? 'active' : 'inactive' })
        case 'delete':     return api.del(`/wp/v2/plugins/${encodeURIComponent(String(plugin))}`)
        default: throw new Error(`Unknown plugins action: ${action}`)
      }
    })
  }))

  handle('rose-wordpress:themes.list', (input) => asJson(async () => {
    const { site } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) => api.get('/wp/v2/themes', { context: 'edit' }))
  }))

  handle('rose-wordpress:themes.action', (input) => asJson(async () => {
    const { site, action, stylesheet, slug } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) => {
      switch (action) {
        case 'activate': return api.post(`/wp/v2/themes/${encodeURIComponent(String(stylesheet))}`, { status: 'active' })
        case 'install':  return api.post('/wp/v2/themes', { slug })
        case 'delete':   return api.del(`/wp/v2/themes/${encodeURIComponent(String(stylesheet))}`)
        default: throw new Error(`Unknown themes action: ${action}`)
      }
    })
  }))

  // ---- Site settings --------------------------------------------------------
  handle('rose-wordpress:settings.get', (input) => asJson(async () => {
    const { site } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) => api.get('/wp/v2/settings'))
  }))

  handle('rose-wordpress:settings.update', (input) => asJson(async () => {
    const { site, payload } = (input ?? {}) as Record<string, unknown>
    return withSite(site as string | undefined, async (api) => api.post('/wp/v2/settings', payload))
  }))

  // ---- Taxonomies -----------------------------------------------------------
  handle('rose-wordpress:taxonomies.list', (input) => asJson(async () => {
    const { site, taxonomy, search, page, perPage } = (input ?? {}) as Record<string, unknown>
    const taxBase = String(taxonomy ?? 'categories')
    return withSite(site as string | undefined, async (api) =>
      api.get(`/wp/v2/${taxBase}`, {
        context: 'edit',
        search: search as string | undefined,
        page: (page as number) ?? 1,
        per_page: (perPage as number) ?? 50
      })
    )
  }))

  return () => {
    for (const ch of channels) ipcMain.removeHandler(ch)
  }
}
