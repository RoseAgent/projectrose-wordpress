import type { ExtensionToolEntry } from '../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, listConfiguredSites, runTool, s } from './tools/shared'
import type { WpDiscoveredPostType } from '../shared/types'
import { POST_TOOLS } from './tools/posts'
import { TAXONOMY_TOOLS } from './tools/taxonomies'
import { MEDIA_TOOLS } from './tools/media'
import { COMMENT_TOOLS } from './tools/comments'
import { USER_TOOLS } from './tools/users'
import { PLUGIN_TOOLS } from './tools/plugins'
import { THEME_TOOLS } from './tools/themes'
import { SITE_SETTINGS_TOOLS } from './tools/settings'

const SITE_DISCOVERY_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_sites',
    description: 'List all WordPress sites configured in this project. Shows each site\'s name (use this in the "site" parameter of other tools), base URL, username, configured user role, and discovered custom post types.',
    schema: { type: 'object', properties: {} },
    execute: (_input, projectRoot) => listConfiguredSites(projectRoot)
  },
  {
    name: 'wp_list_post_types',
    description: 'List built-in and custom post types on a site. Use the slug as postType in other tools (e.g. wp_list_posts).',
    schema: { type: 'object', properties: { site: SITE_PARAM } },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const types = await api.get<Record<string, WpDiscoveredPostType>>('/wp/v2/types', { context: 'edit' })
      const list = Object.values(types)
      if (list.length === 0) return 'No post types found.'
      return list.map(t => `${t.slug}  ("${t.name}", rest_base:${t.rest_base}, hierarchical:${t.hierarchical}${t.viewable === false ? ', internal' : ''})`).join('\n')
    })
  }
]

void s

export const WP_TOOLS: ExtensionToolEntry[] = [
  ...SITE_DISCOVERY_TOOLS,
  ...POST_TOOLS,
  ...TAXONOMY_TOOLS,
  ...MEDIA_TOOLS,
  ...COMMENT_TOOLS,
  ...USER_TOOLS,
  ...PLUGIN_TOOLS,
  ...THEME_TOOLS,
  ...SITE_SETTINGS_TOOLS
]
