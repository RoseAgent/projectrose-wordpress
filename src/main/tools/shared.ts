import { withWpClient, WpApi } from '../wpClient'
import { readSitesAndCreds } from '../credentials'
import { WpRestError } from '../../shared/types'
import type { WpSite, WpDiscoveredPostType } from '../../shared/types'

export const SITE_PARAM = {
  type: 'string',
  description: 'WordPress site name (from settings). Omit if only one site is configured.'
} as const

export const POSTTYPE_PARAM = {
  type: 'string',
  description: 'Post type slug (default: "post"). Use wp_list_post_types to discover CPTs.'
} as const

export function s(input: Record<string, unknown>, key: string): string | undefined {
  const v = input[key]
  return typeof v === 'string' && v.length > 0 ? v : undefined
}

export function n(input: Record<string, unknown>, key: string): number | undefined {
  const v = input[key]
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v !== '') {
    const num = Number(v)
    return Number.isFinite(num) ? num : undefined
  }
  return undefined
}

export function nRequired(input: Record<string, unknown>, key: string): number | string {
  const v = n(input, key)
  if (v === undefined) return `Missing required parameter "${key}".`
  return v
}

export function sRequired(input: Record<string, unknown>, key: string): string {
  const v = s(input, key)
  if (v === undefined) throw new Error(`Missing required parameter "${key}".`)
  return v
}

export function boolEnum(input: Record<string, unknown>, key: string, defaultValue = false): boolean {
  const v = input[key]
  if (v === 'true' || v === true) return true
  if (v === 'false' || v === false) return false
  return defaultValue
}

export function parseJsonArray<T = unknown>(input: Record<string, unknown>, key: string): T[] | undefined {
  const raw = input[key]
  if (raw === undefined || raw === null || raw === '') return undefined
  if (Array.isArray(raw)) return raw as T[]
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as T[]
    } catch {
      throw new Error(`Parameter "${key}" must be a JSON array (got: ${raw.slice(0, 80)}).`)
    }
  }
  throw new Error(`Parameter "${key}" must be a JSON array.`)
}

export function ackGuard(input: Record<string, unknown>, description: string): { ok: boolean; refusal?: string } {
  if (boolEnum(input, 'acknowledged')) return { ok: true }
  return {
    ok: false,
    refusal: `PENDING_CONFIRMATION: ${description} Re-call this tool with acknowledged='true' AFTER asking the user for confirmation via the ask_user tool.`
  }
}

export async function resolvePostTypeRestBase(
  api: WpApi,
  site: WpSite,
  postTypeSlug: string | undefined
): Promise<{ postType: string; restBase: string; hierarchical: boolean }> {
  const slug = postTypeSlug ?? 'post'
  const cached = site.discovery?.postTypes.find(t => t.slug === slug)
  if (cached) return { postType: slug, restBase: cached.rest_base, hierarchical: cached.hierarchical }

  const types = await api.get<Record<string, WpDiscoveredPostType>>('/wp/v2/types', { context: 'edit' })
  const live = Object.values(types).find(t => t.slug === slug)
  if (!live) throw new Error(`Post type "${slug}" not found on site ${site.name}. Run wp_list_post_types to see available types.`)
  return { postType: slug, restBase: live.rest_base, hierarchical: live.hierarchical }
}

// Wrap a tool handler with consistent WpRestError -> agent-text formatting.
export async function runTool(
  rootPath: string,
  input: Record<string, unknown>,
  body: (api: WpApi) => Promise<string>
): Promise<string> {
  try {
    return await withWpClient(rootPath, s(input, 'site'), body)
  } catch (err) {
    if (err instanceof WpRestError) return err.formatForAgent()
    return `WordPress error: ${(err as Error).message}`
  }
}

export async function listConfiguredSites(rootPath: string): Promise<string> {
  const { sites } = await readSitesAndCreds(rootPath)
  if (sites.length === 0) return 'No WordPress sites are configured. Add one in the WordPress Settings page.'
  return sites.map(site => {
    const cpts = site.discovery?.postTypes
      .filter(t => !['post', 'page', 'attachment'].includes(t.slug))
      .map(t => t.slug)
      .join(', ')
    const cptText = cpts ? `, CPTs: ${cpts}` : ''
    const userText = site.discovery?.user
      ? `, user: ${site.discovery.user.name} [${site.discovery.user.roles.join(', ')}]`
      : ''
    return `- ${site.name} (${site.baseUrl}, username: ${site.username}${userText}${cptText})`
  }).join('\n')
}
