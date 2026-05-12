import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, s, n, sRequired, nRequired, ackGuard, runTool } from './shared'

interface WpComment {
  id: number
  post: number
  parent: number
  author_name?: string
  author_email?: string
  author_url?: string
  date?: string
  content?: { rendered?: string; raw?: string }
  status?: string
  link?: string
}

function summarizeComment(c: WpComment): string {
  const body = c.content?.raw || c.content?.rendered || ''
  const snippet = body.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').slice(0, 80)
  return `[id:${c.id}] [${c.status ?? '?'}] post:${c.post} parent:${c.parent} by ${c.author_name ?? '(anon)'} ${c.date ?? ''}\n  ${snippet}`
}

export const COMMENT_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_comments',
    description: 'List comments with optional status and post filters.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        status: { type: 'string', enum: ['approve', 'hold', 'spam', 'trash'], description: 'Filter by moderation status' },
        postId: { type: 'number', description: 'Filter by post ID' },
        page: { type: 'number', description: 'Page number' },
        perPage: { type: 'number', description: 'Items per page' }
      }
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const list = await api.get<WpComment[]>('/wp/v2/comments', {
        context: 'edit',
        status: s(input, 'status') ?? 'approve,hold,spam',
        post: n(input, 'postId'),
        page: n(input, 'page') ?? 1,
        per_page: n(input, 'perPage') ?? 20
      })
      if (!Array.isArray(list) || list.length === 0) return 'No comments found.'
      return list.map(summarizeComment).join('\n\n')
    })
  },
  {
    name: 'wp_get_comment',
    description: 'Get a single comment by ID with full content.',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Comment ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const c = await api.get<WpComment>(`/wp/v2/comments/${id}`, { context: 'edit' })
      const body = c.content?.raw || c.content?.rendered || ''
      return [
        `id: ${c.id}`,
        `status: ${c.status ?? ''}`,
        `post: ${c.post}`,
        `parent: ${c.parent}`,
        `author: ${c.author_name ?? ''} <${c.author_email ?? ''}>`,
        `date: ${c.date ?? ''}`,
        `link: ${c.link ?? ''}`,
        `content:\n${body}`
      ].join('\n')
    })
  },
  {
    name: 'wp_approve_comment',
    description: 'Approve a pending comment (status=approve).',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Comment ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      await api.post<WpComment>(`/wp/v2/comments/${id}`, { status: 'approve' })
      return `Approved comment id=${id}.`
    })
  },
  {
    name: 'wp_unapprove_comment',
    description: 'Move a comment to pending/hold (status=hold).',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Comment ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      await api.post<WpComment>(`/wp/v2/comments/${id}`, { status: 'hold' })
      return `Moved comment id=${id} to hold.`
    })
  },
  {
    name: 'wp_spam_comment',
    description: 'Mark a comment as spam (status=spam).',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Comment ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      await api.post<WpComment>(`/wp/v2/comments/${id}`, { status: 'spam' })
      return `Marked comment id=${id} as spam.`
    })
  },
  {
    name: 'wp_trash_comment',
    description: 'Move a comment to trash (recoverable).',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'Comment ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      await api.del(`/wp/v2/comments/${id}`)
      return `Trashed comment id=${id}.`
    })
  },
  {
    name: 'wp_reply_comment',
    description: 'Post a reply to an existing comment as the authenticated user.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        postId: { type: 'number', description: 'The post the comment belongs to' },
        parent: { type: 'number', description: 'The parent comment ID' },
        content: { type: 'string', description: 'Reply body (HTML allowed)' },
        authorName: { type: 'string', description: 'Override author name (optional)' },
        authorEmail: { type: 'string', description: 'Override author email (optional)' }
      },
      required: ['postId', 'parent', 'content']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const postId = nRequired(input, 'postId'); if (typeof postId === 'string') return postId
      const parent = nRequired(input, 'parent'); if (typeof parent === 'string') return parent
      const content = sRequired(input, 'content')
      const payload: Record<string, unknown> = { post: postId, parent, content }
      const an = s(input, 'authorName'); if (an) payload.author_name = an
      const ae = s(input, 'authorEmail'); if (ae) payload.author_email = ae
      const created = await api.post<WpComment>('/wp/v2/comments', payload)
      return `Posted reply id=${created.id} (status=${created.status ?? '?'}).`
    })
  },
  {
    name: 'wp_delete_comment',
    description: 'Force-delete a comment (bypasses trash). REQUIRES acknowledged="true" — call ask_user first.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        id: { type: 'number', description: 'Comment ID' },
        acknowledged: { type: 'string', enum: ['true', 'false'], description: 'Set "true" only after ask_user confirmation.' }
      },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const guard = ackGuard(input, `This will permanently delete comment id=${id} on site ${api.site.name}.`)
      if (!guard.ok) return guard.refusal!
      await api.del(`/wp/v2/comments/${id}`, { force: 'true' })
      return `Permanently deleted comment id=${id}.`
    })
  }
]
