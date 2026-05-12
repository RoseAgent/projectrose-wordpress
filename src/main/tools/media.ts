import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, s, n, sRequired, nRequired, ackGuard, boolEnum, runTool } from './shared'

interface WpMedia {
  id: number
  date?: string
  slug?: string
  title?: { rendered?: string; raw?: string }
  alt_text?: string
  caption?: { rendered?: string; raw?: string }
  description?: { rendered?: string; raw?: string }
  source_url?: string
  mime_type?: string
  media_type?: string
  media_details?: { width?: number; height?: number; filesize?: number }
}

function summarizeMedia(m: WpMedia): string {
  const title = m.title?.raw || m.title?.rendered || '(untitled)'
  const dims = m.media_details ? `${m.media_details.width ?? '?'}x${m.media_details.height ?? '?'}` : ''
  return `[id:${m.id}] [${m.media_type ?? 'file'}] ${title}  ${m.mime_type ?? ''}  ${dims}  ${m.source_url ?? ''}`
}

export const MEDIA_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_media',
    description: 'List media library items.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        search: { type: 'string', description: 'Search term' },
        mediaType: { type: 'string', enum: ['image', 'video', 'audio', 'application'], description: 'Filter by media type' },
        page: { type: 'number', description: 'Page number' },
        perPage: { type: 'number', description: 'Items per page (default 20)' }
      }
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const items = await api.get<WpMedia[]>('/wp/v2/media', {
        context: 'edit',
        search: s(input, 'search'),
        media_type: s(input, 'mediaType'),
        page: n(input, 'page') ?? 1,
        per_page: n(input, 'perPage') ?? 20
      })
      if (!Array.isArray(items) || items.length === 0) return 'No media items found.'
      return items.map(summarizeMedia).join('\n')
    })
  },
  {
    name: 'wp_get_media',
    description: 'Get media item details by ID.',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Media ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const m = await api.get<WpMedia>(`/wp/v2/media/${id}`, { context: 'edit' })
      return [
        `id: ${m.id}`,
        `title: ${m.title?.raw || m.title?.rendered || ''}`,
        `mime: ${m.mime_type ?? ''}`,
        `media_type: ${m.media_type ?? ''}`,
        `source_url: ${m.source_url ?? ''}`,
        `alt_text: ${m.alt_text ?? ''}`,
        `caption: ${m.caption?.raw || m.caption?.rendered || ''}`,
        `dimensions: ${m.media_details?.width ?? '?'}x${m.media_details?.height ?? '?'}`,
        `filesize_bytes: ${m.media_details?.filesize ?? ''}`
      ].join('\n')
    })
  },
  {
    name: 'wp_upload_media',
    description: 'Upload a local file to the media library. filePath must be an absolute path on the user\'s machine. Files larger than the server\'s upload_max_filesize will be rejected.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        filePath: { type: 'string', description: 'Absolute path to the file on the user\'s machine' },
        title: { type: 'string', description: 'Optional title' },
        altText: { type: 'string', description: 'Optional alt text (recommended for images)' },
        caption: { type: 'string', description: 'Optional caption' }
      },
      required: ['filePath']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const filePath = sRequired(input, 'filePath')
      const fields: Record<string, unknown> = {}
      const title = s(input, 'title'); if (title) fields.title = title
      const alt = s(input, 'altText'); if (alt) fields.alt_text = alt
      const cap = s(input, 'caption'); if (cap) fields.caption = cap
      const created = await api.upload<WpMedia>('/wp/v2/media', filePath, Object.keys(fields).length ? fields : undefined)
      return `Uploaded media id=${created.id}. ${created.source_url ?? ''}`
    })
  },
  {
    name: 'wp_update_media',
    description: 'Update media metadata (title, alt text, caption, description).',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        id: { type: 'number', description: 'Media ID' },
        title: { type: 'string', description: 'New title' },
        altText: { type: 'string', description: 'New alt text' },
        caption: { type: 'string', description: 'New caption' },
        description: { type: 'string', description: 'New description' }
      },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const payload: Record<string, unknown> = {}
      const title = s(input, 'title'); if (title !== undefined) payload.title = title
      const alt = s(input, 'altText'); if (alt !== undefined) payload.alt_text = alt
      const cap = s(input, 'caption'); if (cap !== undefined) payload.caption = cap
      const desc = s(input, 'description'); if (desc !== undefined) payload.description = desc
      if (Object.keys(payload).length === 0) return 'No fields supplied to update.'
      const updated = await api.post<WpMedia>(`/wp/v2/media/${id}`, payload)
      return `Updated media id=${updated.id}.`
    })
  },
  {
    name: 'wp_delete_media',
    description: 'Delete a media item. Without force=true, this trashes (recoverable). With force=true, REQUIRES acknowledged="true" — call ask_user first to confirm.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        id: { type: 'number', description: 'Media ID' },
        force: { type: 'string', enum: ['true', 'false'], description: 'true = permanently delete (irreversible). false = trash.' },
        acknowledged: { type: 'string', enum: ['true', 'false'], description: 'Required when force=true. Set "true" only after ask_user confirmation.' }
      },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const force = boolEnum(input, 'force')
      if (force) {
        const guard = ackGuard(input, `This will permanently delete media id=${id} on site ${api.site.name}.`)
        if (!guard.ok) return guard.refusal!
        await api.del(`/wp/v2/media/${id}`, { force: 'true' })
        return `Permanently deleted media id=${id}.`
      }
      await api.del(`/wp/v2/media/${id}`)
      return `Trashed media id=${id}.`
    })
  }
]
