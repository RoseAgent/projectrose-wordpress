import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { mdToHtml } from '../markdownConvert'
import {
  SITE_PARAM, POSTTYPE_PARAM,
  s, n, sRequired, nRequired, parseJsonArray, ackGuard, resolvePostTypeRestBase, runTool
} from './shared'

interface WpPost {
  id: number
  title: { rendered?: string; raw?: string }
  status: string
  date?: string
  modified?: string
  link?: string
  slug?: string
  excerpt?: { rendered?: string; raw?: string }
  content?: { rendered?: string; raw?: string }
  author?: number
}

function summarizePost(p: WpPost, postType: string): string {
  const title = p.title?.raw || p.title?.rendered || '(untitled)'
  return `[id:${p.id}] [${postType}] [${p.status}] ${title}${p.date ? `  (${p.date})` : ''}${p.slug ? `  slug:${p.slug}` : ''}`
}

function fullPostText(p: WpPost): string {
  const title = p.title?.raw || p.title?.rendered || '(untitled)'
  const excerpt = p.excerpt?.raw || p.excerpt?.rendered || ''
  const content = p.content?.raw || p.content?.rendered || ''
  return [
    `id: ${p.id}`,
    `status: ${p.status}`,
    `slug: ${p.slug ?? ''}`,
    `date: ${p.date ?? ''}`,
    `modified: ${p.modified ?? ''}`,
    `link: ${p.link ?? ''}`,
    `author: ${p.author ?? ''}`,
    `title: ${title}`,
    excerpt ? `excerpt:\n${excerpt}\n` : '',
    `content:\n${content}`
  ].filter(Boolean).join('\n')
}

function buildBody(input: Record<string, unknown>): string | undefined {
  const body = s(input, 'body')
  if (body === undefined) return undefined
  const fmt = s(input, 'bodyFormat') ?? 'markdown'
  return fmt === 'html' ? body : mdToHtml(body)
}

function applyContentFields(input: Record<string, unknown>, payload: Record<string, unknown>): void {
  const title = s(input, 'title'); if (title !== undefined) payload.title = title
  const slug = s(input, 'slug'); if (slug !== undefined) payload.slug = slug
  const excerpt = s(input, 'excerpt'); if (excerpt !== undefined) payload.excerpt = excerpt
  const featured = n(input, 'featuredMediaId'); if (featured !== undefined) payload.featured_media = featured
  const cats = parseJsonArray<number>(input, 'categoriesJson'); if (cats) payload.categories = cats
  const tags = parseJsonArray<unknown>(input, 'tagsJson'); if (tags) payload.tags = tags
  const parent = n(input, 'parent'); if (parent !== undefined) payload.parent = parent
  const body = buildBody(input); if (body !== undefined) payload.content = body
}

export const POST_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_posts',
    description: 'List posts of any post type with filters. Use postType to target CPTs (default "post"). Returns id, status, title, date, slug.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        postType: POSTTYPE_PARAM,
        status: { type: 'string', enum: ['publish', 'draft', 'pending', 'private', 'future', 'trash', 'any'], description: 'Filter by status. "any" excludes trash.' },
        search: { type: 'string', description: 'Search term' },
        page: { type: 'number', description: 'Page number (1-based)' },
        perPage: { type: 'number', description: 'Items per page (default 20, max 100)' },
        author: { type: 'number', description: 'Filter by author user id' }
      }
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const { postType, restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const posts = await api.get<WpPost[]>(`/wp/v2/${restBase}`, {
        context: 'edit',
        status: s(input, 'status') ?? 'any',
        search: s(input, 'search'),
        page: n(input, 'page') ?? 1,
        per_page: n(input, 'perPage') ?? 20,
        author: n(input, 'author')
      })
      if (!Array.isArray(posts) || posts.length === 0) return `No ${postType} found.`
      return posts.map(p => summarizePost(p, postType)).join('\n')
    })
  },
  {
    name: 'wp_get_post',
    description: 'Get a single post by ID with full content and metadata.',
    schema: {
      type: 'object',
      properties: { site: SITE_PARAM, postType: POSTTYPE_PARAM, id: { type: 'number', description: 'Post ID' } },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const post = await api.get<WpPost>(`/wp/v2/${restBase}/${id}`, { context: 'edit' })
      return fullPostText(post)
    })
  },
  {
    name: 'wp_create_draft',
    description: 'Create a new post, page, or CPT entry as a DRAFT. The result is never visible publicly until you call wp_publish_draft on it. Body is Markdown by default; pass bodyFormat="html" for raw HTML/Gutenberg. Use postType to target pages or CPTs.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        postType: POSTTYPE_PARAM,
        title: { type: 'string', description: 'Title' },
        body: { type: 'string', description: 'Body (Markdown by default)' },
        bodyFormat: { type: 'string', enum: ['markdown', 'html'], description: 'Format of body. Use "html" for Gutenberg block markup.' },
        excerpt: { type: 'string', description: 'Optional excerpt' },
        slug: { type: 'string', description: 'Optional URL slug' },
        categoriesJson: { type: 'string', description: 'JSON array of category IDs, e.g. [1,4,9]' },
        tagsJson: { type: 'string', description: 'JSON array of tag IDs, e.g. [10,11]' },
        featuredMediaId: { type: 'number', description: 'Featured image media ID' },
        parent: { type: 'number', description: 'Parent ID (for pages and other hierarchical post types)' }
      },
      required: ['title', 'body']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      sRequired(input, 'title'); sRequired(input, 'body')
      const { postType, restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const payload: Record<string, unknown> = { status: 'draft' }
      applyContentFields(input, payload)
      const created = await api.post<WpPost>(`/wp/v2/${restBase}`, payload)
      return `Created ${postType} draft id=${created.id}. ${created.link ?? ''}`
    })
  },
  {
    name: 'wp_publish_draft',
    description: 'Publish an existing draft (or any non-published post) by setting its status to "publish". Use this only when the user has explicitly asked to publish.',
    schema: {
      type: 'object',
      properties: { site: SITE_PARAM, postType: POSTTYPE_PARAM, id: { type: 'number', description: 'Post ID' } },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const r = await api.post<WpPost>(`/wp/v2/${restBase}/${id}`, { status: 'publish' })
      return `Published post id=${r.id}. ${r.link ?? ''}`
    })
  },
  {
    name: 'wp_update_post',
    description: 'Update content fields (title, body, slug, excerpt, taxonomies, featured image, parent) of an existing post/page/CPT entry. Does NOT change status — to publish a draft use wp_publish_draft, to unpublish use wp_unpublish_post.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM, postType: POSTTYPE_PARAM,
        id: { type: 'number', description: 'Post ID' },
        title: { type: 'string', description: 'New title' },
        body: { type: 'string', description: 'New body (Markdown by default)' },
        bodyFormat: { type: 'string', enum: ['markdown', 'html'], description: 'Format of body' },
        slug: { type: 'string', description: 'New slug' },
        excerpt: { type: 'string', description: 'New excerpt' },
        categoriesJson: { type: 'string', description: 'JSON array of category IDs' },
        tagsJson: { type: 'string', description: 'JSON array of tag IDs' },
        featuredMediaId: { type: 'number', description: 'Featured image media ID' },
        parent: { type: 'number', description: 'Parent ID (hierarchical types)' }
      },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const payload: Record<string, unknown> = {}
      applyContentFields(input, payload)
      if (Object.keys(payload).length === 0) return 'No fields supplied to update.'
      const updated = await api.post<WpPost>(`/wp/v2/${restBase}/${id}`, payload)
      return `Updated post id=${updated.id} (status=${updated.status}).`
    })
  },
  {
    name: 'wp_unpublish_post',
    description: 'Set a published post\'s status back to draft (removes it from the public site).',
    schema: { type: 'object', properties: { site: SITE_PARAM, postType: POSTTYPE_PARAM, id: { type: 'number', description: 'Post ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const r = await api.post<WpPost>(`/wp/v2/${restBase}/${id}`, { status: 'draft' })
      return `Unpublished post id=${r.id} (status=${r.status}).`
    })
  },
  {
    name: 'wp_trash_post',
    description: 'Move a post to trash. Recoverable via wp_restore_post.',
    schema: { type: 'object', properties: { site: SITE_PARAM, postType: POSTTYPE_PARAM, id: { type: 'number', description: 'Post ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      await api.del(`/wp/v2/${restBase}/${id}`)
      return `Trashed post id=${id}.`
    })
  },
  {
    name: 'wp_restore_post',
    description: 'Restore a trashed post (sets status back to draft).',
    schema: { type: 'object', properties: { site: SITE_PARAM, postType: POSTTYPE_PARAM, id: { type: 'number', description: 'Post ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const r = await api.post<WpPost>(`/wp/v2/${restBase}/${id}`, { status: 'draft' })
      return `Restored post id=${r.id} (status=${r.status}).`
    })
  },
  {
    name: 'wp_force_delete_post',
    description: 'Permanently delete a post (bypasses trash). REQUIRES acknowledged="true" — call ask_user first to confirm.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM, postType: POSTTYPE_PARAM,
        id: { type: 'number', description: 'Post ID' },
        acknowledged: { type: 'string', enum: ['true', 'false'], description: 'Set "true" only after ask_user confirmation.' }
      },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const { restBase } = await resolvePostTypeRestBase(api, api.site, s(input, 'postType'))
      const guard = ackGuard(input, `This will permanently delete post id=${id} on site ${api.site.name}.`)
      if (!guard.ok) return guard.refusal!
      await api.del(`/wp/v2/${restBase}/${id}`, { force: 'true' })
      return `Permanently deleted post id=${id}.`
    })
  },

  // Pages convenience wrappers (read-only — writes go through wp_create_draft / wp_update_post with postType=page)
  {
    name: 'wp_list_pages',
    description: 'List pages. Convenience wrapper for wp_list_posts with postType=page.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        status: { type: 'string', enum: ['publish', 'draft', 'pending', 'private', 'future', 'trash', 'any'], description: 'Filter by status' },
        search: { type: 'string', description: 'Search term' },
        page: { type: 'number', description: 'Page number' },
        perPage: { type: 'number', description: 'Items per page' }
      }
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const pages = await api.get<WpPost[]>('/wp/v2/pages', {
        context: 'edit',
        status: s(input, 'status') ?? 'any',
        search: s(input, 'search'),
        page: n(input, 'page') ?? 1,
        per_page: n(input, 'perPage') ?? 20
      })
      if (!Array.isArray(pages) || pages.length === 0) return 'No pages found.'
      return pages.map(p => summarizePost(p, 'page')).join('\n')
    })
  },
  {
    name: 'wp_get_page',
    description: 'Get a page by ID with full content.',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Page ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const page = await api.get<WpPost>(`/wp/v2/pages/${id}`, { context: 'edit' })
      return fullPostText(page)
    })
  }
]
