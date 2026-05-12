import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, s, n, sRequired, nRequired, ackGuard, runTool } from './shared'

interface WpUser {
  id: number
  username?: string
  name?: string
  first_name?: string
  last_name?: string
  email?: string
  url?: string
  description?: string
  roles?: string[]
  registered_date?: string
  link?: string
}

function summarizeUser(u: WpUser): string {
  return `[id:${u.id}] ${u.name ?? ''} (${u.username ?? '?'}) <${u.email ?? ''}> roles:${(u.roles ?? []).join(',')}`
}

export const USER_TOOLS: ExtensionToolEntry[] = [
  {
    name: 'wp_list_users',
    description: 'List WordPress users.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        role: { type: 'string', description: 'Filter by role slug (e.g. "editor", "subscriber")' },
        search: { type: 'string', description: 'Search term' },
        page: { type: 'number', description: 'Page number' },
        perPage: { type: 'number', description: 'Items per page' }
      }
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const list = await api.get<WpUser[]>('/wp/v2/users', {
        context: 'edit',
        roles: s(input, 'role'),
        search: s(input, 'search'),
        page: n(input, 'page') ?? 1,
        per_page: n(input, 'perPage') ?? 50
      })
      if (!Array.isArray(list) || list.length === 0) return 'No users found.'
      return list.map(summarizeUser).join('\n')
    })
  },
  {
    name: 'wp_get_user',
    description: 'Get a user by ID.',
    schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: 'User ID' } }, required: ['id'] },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const u = await api.get<WpUser>(`/wp/v2/users/${id}`, { context: 'edit' })
      return [
        `id: ${u.id}`,
        `username: ${u.username ?? ''}`,
        `name: ${u.name ?? ''}`,
        `first_name: ${u.first_name ?? ''}`,
        `last_name: ${u.last_name ?? ''}`,
        `email: ${u.email ?? ''}`,
        `roles: ${(u.roles ?? []).join(', ')}`,
        `url: ${u.url ?? ''}`,
        `registered: ${u.registered_date ?? ''}`,
        `description: ${u.description ?? ''}`
      ].join('\n')
    })
  },
  {
    name: 'wp_create_user',
    description: 'Create a new WordPress user. Requires create_users capability.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        username: { type: 'string', description: 'Login username' },
        email: { type: 'string', description: 'Email address' },
        password: { type: 'string', description: 'Initial password' },
        name: { type: 'string', description: 'Display name' },
        firstName: { type: 'string', description: 'First name' },
        lastName: { type: 'string', description: 'Last name' },
        role: { type: 'string', description: 'Role slug (default: subscriber)' }
      },
      required: ['username', 'email', 'password']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const username = sRequired(input, 'username')
      const email = sRequired(input, 'email')
      const password = sRequired(input, 'password')
      const payload: Record<string, unknown> = { username, email, password }
      const name = s(input, 'name'); if (name) payload.name = name
      const fn = s(input, 'firstName'); if (fn) payload.first_name = fn
      const ln = s(input, 'lastName'); if (ln) payload.last_name = ln
      const role = s(input, 'role'); if (role) payload.roles = [role]
      const u = await api.post<WpUser>('/wp/v2/users', payload)
      return `Created user id=${u.id} (${u.username}, roles:${(u.roles ?? []).join(',')}).`
    })
  },
  {
    name: 'wp_update_user',
    description: 'Update a user. Pass any fields to change. To change role, pass role.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        id: { type: 'number', description: 'User ID' },
        email: { type: 'string', description: 'New email' },
        name: { type: 'string', description: 'New display name' },
        firstName: { type: 'string', description: 'New first name' },
        lastName: { type: 'string', description: 'New last name' },
        password: { type: 'string', description: 'New password' },
        role: { type: 'string', description: 'New role slug' }
      },
      required: ['id']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const payload: Record<string, unknown> = {}
      const email = s(input, 'email'); if (email !== undefined) payload.email = email
      const name = s(input, 'name'); if (name !== undefined) payload.name = name
      const fn = s(input, 'firstName'); if (fn !== undefined) payload.first_name = fn
      const ln = s(input, 'lastName'); if (ln !== undefined) payload.last_name = ln
      const pw = s(input, 'password'); if (pw !== undefined) payload.password = pw
      const role = s(input, 'role'); if (role !== undefined) payload.roles = [role]
      if (Object.keys(payload).length === 0) return 'No fields supplied to update.'
      const u = await api.post<WpUser>(`/wp/v2/users/${id}`, payload)
      return `Updated user id=${u.id} (${u.username}).`
    })
  },
  {
    name: 'wp_delete_user',
    description: 'Delete a user. Posts owned by the user must be reassigned to another user. REQUIRES acknowledged="true" — call ask_user first.',
    schema: {
      type: 'object',
      properties: {
        site: SITE_PARAM,
        id: { type: 'number', description: 'User ID to delete' },
        reassignToUserId: { type: 'number', description: 'User ID to receive reassigned content' },
        acknowledged: { type: 'string', enum: ['true', 'false'], description: 'Set "true" only after ask_user confirmation.' }
      },
      required: ['id', 'reassignToUserId']
    },
    execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
      const id = nRequired(input, 'id'); if (typeof id === 'string') return id
      const reassign = nRequired(input, 'reassignToUserId'); if (typeof reassign === 'string') return reassign
      const guard = ackGuard(input, `This will delete user id=${id} on site ${api.site.name}, reassigning their content to user id=${reassign}.`)
      if (!guard.ok) return guard.refusal!
      await api.del(`/wp/v2/users/${id}`, { force: 'true', reassign: String(reassign) })
      return `Deleted user id=${id} (content reassigned to id=${reassign}).`
    })
  }
]
