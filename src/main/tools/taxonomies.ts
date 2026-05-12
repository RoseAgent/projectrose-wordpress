import type { ExtensionToolEntry } from '../../../../../ProjectRose/src/shared/extension-contract'
import { SITE_PARAM, s, n, sRequired, nRequired, runTool } from './shared'

interface WpTerm { id: number; name: string; slug: string; parent?: number; count?: number; description?: string }

function summarizeTerm(t: WpTerm): string {
  return `[id:${t.id}] ${t.name} (slug:${t.slug}${typeof t.parent === 'number' ? `, parent:${t.parent}` : ''}${typeof t.count === 'number' ? `, count:${t.count}` : ''})`
}

function makeTermTools(kind: 'category' | 'tag', restBase: 'categories' | 'tags', supportsParent: boolean): ExtensionToolEntry[] {
  const Capital = kind[0].toUpperCase() + kind.slice(1)
  return [
    {
      name: `wp_list_${restBase}`,
      description: `List ${kind === 'category' ? 'post categories' : 'tags'}.`,
      schema: {
        type: 'object',
        properties: {
          site: SITE_PARAM,
          search: { type: 'string', description: 'Search term' },
          page: { type: 'number', description: 'Page number' },
          perPage: { type: 'number', description: 'Items per page' }
        }
      },
      execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
        const terms = await api.get<WpTerm[]>(`/wp/v2/${restBase}`, {
          context: 'edit',
          search: s(input, 'search'),
          page: n(input, 'page') ?? 1,
          per_page: n(input, 'perPage') ?? 50
        })
        if (!Array.isArray(terms) || terms.length === 0) return `No ${restBase} found.`
        return terms.map(summarizeTerm).join('\n')
      })
    },
    {
      name: `wp_create_${kind}`,
      description: `Create a ${kind}.`,
      schema: {
        type: 'object',
        properties: {
          site: SITE_PARAM,
          name: { type: 'string', description: 'Display name' },
          slug: { type: 'string', description: 'URL slug (optional)' },
          description: { type: 'string', description: 'Description' },
          ...(supportsParent ? { parent: { type: 'number', description: 'Parent term ID for hierarchy' } } : {})
        },
        required: ['name']
      },
      execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
        const name = sRequired(input, 'name')
        const payload: Record<string, unknown> = { name }
        const slug = s(input, 'slug'); if (slug) payload.slug = slug
        const desc = s(input, 'description'); if (desc) payload.description = desc
        if (supportsParent) {
          const parent = n(input, 'parent'); if (parent !== undefined) payload.parent = parent
        }
        const created = await api.post<WpTerm>(`/wp/v2/${restBase}`, payload)
        return `Created ${kind} id=${created.id} (${created.name}, slug:${created.slug}).`
      })
    },
    {
      name: `wp_update_${kind}`,
      description: `Update a ${kind}.`,
      schema: {
        type: 'object',
        properties: {
          site: SITE_PARAM,
          id: { type: 'number', description: `${Capital} ID` },
          name: { type: 'string', description: 'New name' },
          slug: { type: 'string', description: 'New slug' },
          description: { type: 'string', description: 'New description' },
          ...(supportsParent ? { parent: { type: 'number', description: 'New parent term ID' } } : {})
        },
        required: ['id']
      },
      execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
        const id = nRequired(input, 'id'); if (typeof id === 'string') return id
        const payload: Record<string, unknown> = {}
        const name = s(input, 'name'); if (name) payload.name = name
        const slug = s(input, 'slug'); if (slug) payload.slug = slug
        const desc = s(input, 'description'); if (desc) payload.description = desc
        if (supportsParent) {
          const parent = n(input, 'parent'); if (parent !== undefined) payload.parent = parent
        }
        if (Object.keys(payload).length === 0) return 'No fields supplied to update.'
        const updated = await api.post<WpTerm>(`/wp/v2/${restBase}/${id}`, payload)
        return `Updated ${kind} id=${updated.id} (${updated.name}).`
      })
    },
    {
      name: `wp_delete_${kind}`,
      description: `Delete a ${kind} (force-deleted; taxonomies have no trash).`,
      schema: { type: 'object', properties: { site: SITE_PARAM, id: { type: 'number', description: `${Capital} ID` } }, required: ['id'] },
      execute: (input, projectRoot) => runTool(projectRoot, input, async (api) => {
        const id = nRequired(input, 'id'); if (typeof id === 'string') return id
        await api.del(`/wp/v2/${restBase}/${id}`, { force: 'true' })
        return `Deleted ${kind} id=${id}.`
      })
    }
  ]
}

export const TAXONOMY_TOOLS: ExtensionToolEntry[] = [
  ...makeTermTools('category', 'categories', true),
  ...makeTermTools('tag', 'tags', false)
]
