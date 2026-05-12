import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, s, sRequired, ackGuard, runTool } from './shared'

interface WpPlugin {
  plugin: string
  status: 'active' | 'inactive' | 'network-active'
  name?: string
  version?: string
  description?: { raw?: string; rendered?: string }
  author?: string
  textdomain?: string
}

function summarizePlugin(p: WpPlugin): string {
  return `[${p.status}] ${p.plugin}  ${p.name ?? ''}  v${p.version ?? '?'}  by ${p.author ?? ''}`
}

export const PLUGIN_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_plugins',
    description: 'List installed plugins with status. Plugin slugs look like "akismet/akismet".',
    schema: { type: 'object', properties: { site: SITE_PARAM } },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const list = await api.get<WpPlugin[]>('/wp/v2/plugins', { context: 'edit' })
      if (!Array.isArray(list) || list.length === 0) return 'No plugins found.'
      return list.map(summarizePlugin).join('\n')
    })
  },
  {
    name: 'wp_activate_plugin',
    description: 'Activate an installed plugin. Plugin slug is "<dir>/<file>" (e.g. "akismet/akismet").',
    schema: { type: 'object', properties: { site: SITE_PARAM, plugin: { type: 'string', description: 'Plugin slug, e.g. "akismet/akismet"' } }, required: ['plugin'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'plugin')
      const r = await api.post<WpPlugin>(`/wp/v2/plugins/${encodeURIComponent(slug)}`, { status: 'active' })
      return `Activated plugin ${r.plugin} (status=${r.status}).`
    })
  },
  {
    name: 'wp_deactivate_plugin',
    description: 'Deactivate an installed plugin.',
    schema: { type: 'object', properties: { site: SITE_PARAM, plugin: { type: 'string', description: 'Plugin slug' } }, required: ['plugin'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'plugin')
      const r = await api.post<WpPlugin>(`/wp/v2/plugins/${encodeURIComponent(slug)}`, { status: 'inactive' })
      return `Deactivated plugin ${r.plugin} (status=${r.status}).`
    })
  },
  {
    name: 'wp_install_plugin',
    description: 'Install a plugin from the wp.org directory by its slug (the slug used in the plugin URL on wp.org). Optionally activate after install.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        slug: { type: 'string', description: 'wp.org plugin slug, e.g. "wordpress-seo"' },
        activate: { type: 'string', enum: ['true', 'false'], description: 'Activate immediately (default false)' }
      },
      required: ['slug']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'slug')
      const activate = s(input, 'activate') === 'true'
      const r = await api.post<WpPlugin>('/wp/v2/plugins', { slug, status: activate ? 'active' : 'inactive' })
      return `Installed plugin ${r.plugin} (status=${r.status}).`
    })
  },
  {
    name: 'wp_update_plugin',
    description: 'Update an installed plugin. NOTE: WordPress core REST does not consistently expose plugin updates. If this fails with "rest_no_route" or similar, tell the user to update from the admin Updates page.',
    schema: { type: 'object', properties: { site: SITE_PARAM, plugin: { type: 'string', description: 'Plugin slug' } }, required: ['plugin'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'plugin')
      try {
        const r = await api.post<WpPlugin>(`/wp/v2/plugins/${encodeURIComponent(slug)}`, { status: 'active' })
        return `Triggered plugin reactivation for ${r.plugin}. Note: WP REST does not expose explicit plugin updates; if you needed to update the plugin code itself, run updates from the admin Updates page.`
      } catch (err) {
        return `WP REST does not expose plugin update endpoints in core. Update plugins from the admin Updates page or install a helper plugin that exposes /wp-json/<ns>/v1/upgrade-plugin. (Underlying error: ${(err as Error).message})`
      }
    })
  },
  {
    name: 'wp_delete_plugin',
    description: 'Delete a plugin\'s files. The plugin must be inactive first. REQUIRES acknowledged="true" — call ask_user first.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        plugin: { type: 'string', description: 'Plugin slug' },
        acknowledged: { type: 'string', enum: ['true', 'false'], description: 'Set "true" only after ask_user confirmation.' }
      },
      required: ['plugin']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const slug = sRequired(input, 'plugin')
      const guard = ackGuard(input, `This will delete the plugin "${slug}" on site ${api.site.name}, removing its files.`)
      if (!guard.ok) return guard.refusal!
      await api.del(`/wp/v2/plugins/${encodeURIComponent(slug)}`)
      return `Deleted plugin ${slug}.`
    })
  }
]
