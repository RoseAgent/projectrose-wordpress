import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, sRequired, ackGuard, runTool } from './shared'

interface WpTheme {
  stylesheet?: string
  status?: 'active' | 'inactive'
  name?: { rendered?: string }
  version?: string
  author?: { rendered?: string }
}

function summarizeTheme(t: WpTheme): string {
  return `[${t.status ?? '?'}] ${t.stylesheet ?? '?'}  ${t.name?.rendered ?? ''}  v${t.version ?? '?'}`
}

export const THEME_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_themes',
    description: 'List installed themes.',
    schema: { type: 'object', properties: { site: SITE_PARAM } },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const list = await api.get<WpTheme[]>('/wp/v2/themes', { context: 'edit' })
      if (!Array.isArray(list) || list.length === 0) return 'No themes found.'
      return list.map(summarizeTheme).join('\n')
    })
  },
  {
    name: 'wp_activate_theme',
    description: 'Activate a theme by stylesheet slug (WP 5.7+). Stylesheet slug is the directory name, e.g. "twentytwentyfour".',
    schema: { type: 'object', properties: { site: SITE_PARAM, stylesheet: { type: 'string', description: 'Theme stylesheet slug' } }, required: ['stylesheet'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'stylesheet')
      const r = await api.post<WpTheme>(`/wp/v2/themes/${encodeURIComponent(slug)}`, { status: 'active' })
      return `Activated theme ${r.stylesheet ?? slug} (status=${r.status ?? 'active'}).`
    })
  },
  {
    name: 'wp_install_theme',
    description: 'Install a theme from wp.org. NOTE: core WordPress REST does not always expose theme installs. If this fails with "rest_no_route" or similar, tell the user to install from the admin Themes page.',
    schema: { type: 'object', properties: { site: SITE_PARAM, slug: { type: 'string', description: 'wp.org theme slug' } }, required: ['slug'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'slug')
      try {
        const r = await api.post<WpTheme>('/wp/v2/themes', { slug })
        return `Installed theme ${r.stylesheet ?? slug}.`
      } catch (err) {
        return `WP REST does not expose theme installation in core. Install the theme from the admin Themes → Add New page. (Underlying error: ${(err as Error).message})`
      }
    })
  },
  {
    name: 'wp_update_theme',
    description: 'Update an installed theme. NOTE: core WordPress REST does not consistently expose theme updates. If this fails, update from the admin Updates page.',
    schema: { type: 'object', properties: { site: SITE_PARAM, stylesheet: { type: 'string', description: 'Theme stylesheet slug' } }, required: ['stylesheet'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'stylesheet')
      try {
        await api.post<WpTheme>(`/wp/v2/themes/${encodeURIComponent(slug)}`, {})
        return `Reactivated theme ${slug}. Note: WP REST does not expose explicit theme updates; run them from the admin Updates page.`
      } catch (err) {
        return `WP REST does not expose theme update endpoints in core. Update from the admin Updates page or install a helper plugin. (Underlying error: ${(err as Error).message})`
      }
    })
  },
  {
    name: 'wp_delete_theme',
    description: 'Delete a theme\'s files (WP 5.7+). Theme must not be active. REQUIRES acknowledged="true" — call ask_user first.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        stylesheet: { type: 'string', description: 'Theme stylesheet slug' },
        acknowledged: { type: 'string', enum: ['true', 'false'], description: 'Set "true" only after ask_user confirmation.' }
      },
      required: ['stylesheet']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'stylesheet')
      const guard = ackGuard(input, `This will delete theme "${slug}" on site ${api.site.name}, removing its files.`)
      if (!guard.ok) return guard.refusal!
      await api.del(`/wp/v2/themes/${encodeURIComponent(slug)}`)
      return `Deleted theme ${slug}.`
    })
  }
]
