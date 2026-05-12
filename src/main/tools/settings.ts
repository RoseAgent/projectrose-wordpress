import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, s, n, runTool } from './shared'

interface WpSiteSettings {
  title?: string
  description?: string
  url?: string
  email?: string
  timezone?: string
  date_format?: string
  time_format?: string
  start_of_week?: number
  language?: string
  use_smilies?: boolean
  default_category?: number
  default_post_format?: string
  posts_per_page?: number
  default_ping_status?: string
  default_comment_status?: string
}

export const SITE_SETTINGS_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_get_site_settings',
    description: 'Get site-level settings: title, tagline, URL, timezone, date/time format, posts per page, etc.',
    schema: { type: 'object', properties: { site: SITE_PARAM } },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const cfg = await api.get<WpSiteSettings>('/wp/v2/settings')
      return Object.entries(cfg).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join('\n')
    })
  },
  {
    name: 'wp_update_site_settings',
    description: 'Update site-level settings.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        title: { type: 'string', description: 'Site title' },
        description: { type: 'string', description: 'Site tagline' },
        timezone: { type: 'string', description: 'Timezone string (e.g. "America/Los_Angeles")' },
        dateFormat: { type: 'string', description: 'Date format (e.g. "F j, Y")' },
        timeFormat: { type: 'string', description: 'Time format (e.g. "g:i a")' },
        startOfWeek: { type: 'number', description: '0=Sunday … 6=Saturday' },
        language: { type: 'string', description: 'Locale code (e.g. "en_US")' },
        defaultCategory: { type: 'number', description: 'Default category ID' },
        defaultPostFormat: { type: 'string', description: 'Default post format slug' },
        postsPerPage: { type: 'number', description: 'Posts per page on the blog index' }
      }
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const payload: Record<string, unknown> = {}
      const fields: Array<[string, string, 's' | 'n']> = [
        ['title', 'title', 's'],
        ['description', 'description', 's'],
        ['timezone', 'timezone', 's'],
        ['dateFormat', 'date_format', 's'],
        ['timeFormat', 'time_format', 's'],
        ['startOfWeek', 'start_of_week', 'n'],
        ['language', 'language', 's'],
        ['defaultCategory', 'default_category', 'n'],
        ['defaultPostFormat', 'default_post_format', 's'],
        ['postsPerPage', 'posts_per_page', 'n']
      ]
      for (const [src, dst, kind] of fields) {
        const v = kind === 's' ? s(input, src) : n(input, src)
        if (v !== undefined) payload[dst] = v
      }
      if (Object.keys(payload).length === 0) return 'No fields supplied to update.'
      const updated = await api.post<WpSiteSettings>('/wp/v2/settings', payload)
      return `Updated site settings. Title: ${updated.title ?? ''}, Tagline: ${updated.description ?? ''}.`
    })
  }
]
