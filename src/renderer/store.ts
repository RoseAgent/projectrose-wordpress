import { create } from 'zustand'
import { wp, SiteWithFlag } from './api'

export type ResourceKind =
  | { kind: 'posts'; postType: string }
  | { kind: 'media' }
  | { kind: 'comments' }
  | { kind: 'users' }
  | { kind: 'plugins' }
  | { kind: 'themes' }
  | { kind: 'settings' }

interface ListItem {
  id: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  raw: any
}

export interface PostDetail {
  id: number
  title: string
  body: string
  bodyFormat: 'markdown' | 'html' | 'preview'
  status: string
  slug: string
  link: string
  postType: string
  gutenbergDetected: boolean
  dirty: boolean
}

interface WpState {
  sites: SiteWithFlag[]
  activeSiteId: string | null
  resource: ResourceKind
  list: { items: ListItem[]; loading: boolean; error: string | null; page: number; search: string; statusFilter: string }
  selectedPost: PostDetail | null

  loadSites: () => Promise<void>
  setActiveSite: (id: string | null) => void
  setResource: (r: ResourceKind) => void
  setSearch: (q: string) => void
  setStatusFilter: (s: string) => void
  setPage: (n: number) => void
  refreshList: () => Promise<void>

  selectPost: (id: number, postType: string) => Promise<void>
  setPostBody: (body: string) => void
  setPostTitle: (title: string) => void
  setEditorMode: (m: 'markdown' | 'html' | 'preview') => void
  savePost: () => Promise<{ ok: boolean; error?: string }>
  publishPost: () => Promise<{ ok: boolean; error?: string }>
  trashPost: () => Promise<{ ok: boolean; error?: string }>
  forceDeletePost: () => Promise<{ ok: boolean; error?: string }>
  newPost: (postType: string) => void
}

function activeSite(get: () => WpState): SiteWithFlag | null {
  const { sites, activeSiteId } = get()
  return sites.find(s => s.id === activeSiteId) ?? null
}

export const useWpStore = create<WpState>((set, get) => ({
  sites: [],
  activeSiteId: null,
  resource: { kind: 'posts', postType: 'post' },
  list: { items: [], loading: false, error: null, page: 1, search: '', statusFilter: 'any' },
  selectedPost: null,

  loadSites: async () => {
    const sites = await wp.listSites()
    set({ sites })
    const { activeSiteId } = get()
    if (!activeSiteId && sites.length > 0) set({ activeSiteId: sites[0].id })
  },

  setActiveSite: (id) => {
    set({ activeSiteId: id, list: { items: [], loading: false, error: null, page: 1, search: '', statusFilter: 'any' }, selectedPost: null })
  },

  setResource: (resource) => {
    set({ resource, list: { items: [], loading: false, error: null, page: 1, search: '', statusFilter: 'any' }, selectedPost: null })
  },

  setSearch: (search) => set(state => ({ list: { ...state.list, search, page: 1 } })),
  setStatusFilter: (statusFilter) => set(state => ({ list: { ...state.list, statusFilter, page: 1 } })),
  setPage: (page) => set(state => ({ list: { ...state.list, page } })),

  refreshList: async () => {
    const site = activeSite(get)
    if (!site) return
    const { resource, list } = get()
    set({ list: { ...list, loading: true, error: null } })
    try {
      let items: ListItem[] = []
      if (resource.kind === 'posts') {
        const r = await wp.listPosts({
          site: site.name,
          postType: resource.postType,
          status: list.statusFilter || 'any',
          search: list.search || undefined,
          page: list.page,
          perPage: 25
        })
        if (r.ok) items = r.data.map(raw => ({ id: (raw as { id: number }).id, raw }))
        else throw new Error(r.error)
      } else if (resource.kind === 'media') {
        const r = await wp.listMedia({ site: site.name, search: list.search || undefined, page: list.page, perPage: 24 })
        if (r.ok) items = r.data.map(raw => ({ id: (raw as { id: number }).id, raw }))
        else throw new Error(r.error)
      } else if (resource.kind === 'comments') {
        const r = await wp.listComments({ site: site.name, status: list.statusFilter || undefined, page: list.page })
        if (r.ok) items = r.data.map(raw => ({ id: (raw as { id: number }).id, raw }))
        else throw new Error(r.error)
      } else if (resource.kind === 'users') {
        const r = await wp.listUsers({ site: site.name, search: list.search || undefined, page: list.page })
        if (r.ok) items = r.data.map(raw => ({ id: (raw as { id: number }).id, raw }))
        else throw new Error(r.error)
      } else if (resource.kind === 'plugins') {
        const r = await wp.listPlugins(site.name)
        if (r.ok) items = r.data.map((raw, i) => ({ id: i, raw }))
        else throw new Error(r.error)
      } else if (resource.kind === 'themes') {
        const r = await wp.listThemes(site.name)
        if (r.ok) items = r.data.map((raw, i) => ({ id: i, raw }))
        else throw new Error(r.error)
      } else if (resource.kind === 'settings') {
        const r = await wp.getSettings(site.name)
        if (r.ok) items = [{ id: 0, raw: r.data }]
        else throw new Error(r.error)
      }
      set(state => ({ list: { ...state.list, items, loading: false } }))
    } catch (err) {
      set(state => ({ list: { ...state.list, loading: false, error: (err as Error).message } }))
    }
  },

  selectPost: async (id, postType) => {
    const site = activeSite(get)
    if (!site) return
    const r = await wp.getPost({ site: site.name, postType, id })
    if (!r.ok) {
      set({ selectedPost: null })
      return
    }
    const raw = r.data
    const rawBody = raw.content?.raw ?? ''
    const gutenberg = Boolean(raw._gutenberg)
    const initialMode: PostDetail['bodyFormat'] = gutenberg ? 'html' : 'markdown'
    const display = initialMode === 'html' ? rawBody : await wp.htmlToMd(rawBody)
    set({
      selectedPost: {
        id: raw.id,
        title: raw.title?.raw ?? raw.title?.rendered ?? '',
        body: display,
        bodyFormat: initialMode,
        status: raw.status ?? 'draft',
        slug: raw.slug ?? '',
        link: raw.link ?? '',
        postType,
        gutenbergDetected: gutenberg,
        dirty: false
      }
    })
  },

  setPostBody: (body) => set(state => state.selectedPost ? { selectedPost: { ...state.selectedPost, body, dirty: true } } : {}),
  setPostTitle: (title) => set(state => state.selectedPost ? { selectedPost: { ...state.selectedPost, title, dirty: true } } : {}),
  setEditorMode: async (mode) => {
    const sp = get().selectedPost
    if (!sp) return
    if (mode === sp.bodyFormat) return
    // Convert when toggling between markdown and html
    let body = sp.body
    if (sp.bodyFormat === 'markdown' && mode === 'html') body = await wp.mdToHtml(sp.body)
    else if (sp.bodyFormat === 'html' && mode === 'markdown') body = await wp.htmlToMd(sp.body)
    set({ selectedPost: { ...sp, body, bodyFormat: mode } })
  },

  savePost: async () => {
    const site = activeSite(get); const sp = get().selectedPost
    if (!site || !sp) return { ok: false, error: 'No site or post selected.' }
    const payload: Record<string, unknown> = { title: sp.title, content: sp.body, status: sp.status }
    const fmt = sp.bodyFormat === 'html' ? 'html' : 'markdown'
    if (sp.id === 0) {
      const r = await wp.createPost({ site: site.name, postType: sp.postType, payload, bodyFormat: fmt })
      if (!r.ok) return { ok: false, error: r.error }
      set({ selectedPost: { ...sp, id: r.data.id, dirty: false, status: r.data.status ?? sp.status } })
      await get().refreshList()
      return { ok: true }
    }
    const r = await wp.updatePost({ site: site.name, postType: sp.postType, id: sp.id, payload, bodyFormat: fmt })
    if (!r.ok) return { ok: false, error: r.error }
    set({ selectedPost: { ...sp, dirty: false, status: r.data.status ?? sp.status } })
    return { ok: true }
  },

  publishPost: async () => {
    const site = activeSite(get); const sp = get().selectedPost
    if (!site || !sp) return { ok: false, error: 'No site or post selected.' }
    const r = await wp.updatePost({ site: site.name, postType: sp.postType, id: sp.id, payload: { status: 'publish' } })
    if (!r.ok) return { ok: false, error: r.error }
    set({ selectedPost: { ...sp, status: 'publish' } })
    await get().refreshList()
    return { ok: true }
  },

  trashPost: async () => {
    const site = activeSite(get); const sp = get().selectedPost
    if (!site || !sp) return { ok: false, error: 'No site or post selected.' }
    const r = await wp.deletePost({ site: site.name, postType: sp.postType, id: sp.id })
    if (!r.ok) return { ok: false, error: r.error }
    set({ selectedPost: null })
    await get().refreshList()
    return { ok: true }
  },

  forceDeletePost: async () => {
    const site = activeSite(get); const sp = get().selectedPost
    if (!site || !sp) return { ok: false, error: 'No site or post selected.' }
    const r = await wp.deletePost({ site: site.name, postType: sp.postType, id: sp.id, force: true })
    if (!r.ok) return { ok: false, error: r.error }
    set({ selectedPost: null })
    await get().refreshList()
    return { ok: true }
  },

  newPost: (postType) => {
    set({
      selectedPost: {
        id: 0,
        title: '',
        body: '',
        bodyFormat: 'markdown',
        status: 'draft',
        slug: '',
        link: '',
        postType,
        gutenbergDetected: false,
        dirty: true
      }
    })
  }
}))
