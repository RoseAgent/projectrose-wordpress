import { buildApi } from './wpClient'
import { readSitesAndCreds, writeSites } from './credentials'
import type {
  WpSite, WpDiscovery, WpDiscoveredPostType, WpDiscoveredTaxonomy, WpDiscoveredUser, TestConnectionResult
} from '../shared/types'
import { WpRestError } from '../shared/types'

const INTERNAL_TYPE_SLUGS = new Set([
  'nav_menu_item', 'wp_block', 'wp_template', 'wp_template_part',
  'wp_navigation', 'wp_global_styles', 'wp_font_family', 'wp_font_face'
])

export interface SiteCandidate {
  baseUrl: string
  username: string
  appPassword: string
}

export async function probeAndDiscover(candidate: SiteCandidate): Promise<TestConnectionResult & { discovery?: WpDiscovery }> {
  const baseUrl = candidate.baseUrl.replace(/\/+$/, '')

  if (!/^https?:\/\//.test(baseUrl)) {
    return { ok: false, error: 'Base URL must start with http:// or https://.' }
  }
  try {
    const url = new URL(baseUrl)
    if (url.protocol === 'http:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      return { ok: false, error: 'HTTP is only allowed for localhost. Use HTTPS for remote sites.' }
    }
  } catch {
    return { ok: false, error: 'Base URL is not a valid URL.' }
  }

  // 1) REST root probe (unauthenticated).
  try {
    const root = await fetch(`${baseUrl}/wp-json/`, { headers: { Accept: 'application/json' } })
    if (!root.ok) {
      return { ok: false, error: `WordPress REST API not reachable (${root.status} ${root.statusText}). Ensure the site is a self-hosted WordPress installation with REST enabled.` }
    }
    const ct = root.headers.get('content-type') ?? ''
    if (!ct.includes('json')) {
      return { ok: false, error: 'The base URL did not return JSON. This may not be a WordPress site.' }
    }
  } catch (err) {
    return { ok: false, error: `Could not reach the site: ${(err as Error).message}` }
  }

  const fakeSite: WpSite = { id: '_probe_', name: '_probe_', baseUrl, username: candidate.username }
  const api = buildApi(fakeSite, candidate.appPassword)

  // 2) Authenticated user probe.
  let user: WpDiscoveredUser | null = null
  try {
    const me = await api.get<{ id: number; name: string; roles?: string[] }>('/wp/v2/users/me', { context: 'edit' })
    user = { id: me.id, name: me.name, roles: me.roles ?? [] }
  } catch (err) {
    if (err instanceof WpRestError) {
      if (err.status === 401) return { ok: false, error: 'Invalid username or Application Password.' }
      if (err.status === 403) return { ok: false, error: 'Authenticated, but user lacks edit context. Use a higher-permission account.' }
      return { ok: false, error: err.formatForAgent() }
    }
    return { ok: false, error: (err as Error).message }
  }

  // 3) Post types.
  let postTypes: WpDiscoveredPostType[] = []
  try {
    const typesObj = await api.get<Record<string, WpDiscoveredPostType>>('/wp/v2/types', { context: 'edit' })
    postTypes = Object.values(typesObj).map(t => ({
      slug: t.slug, name: t.name, rest_base: t.rest_base, hierarchical: t.hierarchical, viewable: t.viewable
    }))
  } catch (err) {
    return { ok: false, error: `Failed to fetch post types: ${err instanceof WpRestError ? err.formatForAgent() : (err as Error).message}` }
  }

  // 4) Taxonomies.
  let taxonomies: WpDiscoveredTaxonomy[] = []
  try {
    const taxObj = await api.get<Record<string, WpDiscoveredTaxonomy>>('/wp/v2/taxonomies', { context: 'edit' })
    taxonomies = Object.values(taxObj).map(t => ({
      slug: t.slug, name: t.name, rest_base: t.rest_base, hierarchical: t.hierarchical
    }))
  } catch (err) {
    return { ok: false, error: `Failed to fetch taxonomies: ${err instanceof WpRestError ? err.formatForAgent() : (err as Error).message}` }
  }

  return {
    ok: true,
    user,
    postTypeCount: postTypes.length,
    taxonomyCount: taxonomies.length,
    discovery: { fetchedAt: Date.now(), postTypes, taxonomies, user }
  }
}

export function isInternalPostType(slug: string): boolean {
  return INTERNAL_TYPE_SLUGS.has(slug)
}

export async function refreshSiteDiscovery(rootPath: string, siteId: string): Promise<TestConnectionResult & { discovery?: WpDiscovery }> {
  const { sites, creds } = await readSitesAndCreds(rootPath)
  const site = sites.find(s => s.id === siteId)
  if (!site) return { ok: false, error: `Site ${siteId} not found.` }
  const appPassword = creds[site.id]?.appPassword
  if (!appPassword) return { ok: false, error: `No Application Password stored for ${site.name}.` }

  const result = await probeAndDiscover({ baseUrl: site.baseUrl, username: site.username, appPassword })
  if (!result.ok || !result.discovery) return result

  const updated = sites.map(s => s.id === site.id ? { ...s, discovery: result.discovery } : s)
  await writeSites(rootPath, updated)
  return result
}
