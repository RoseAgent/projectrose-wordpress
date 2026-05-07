// Thin wrappers around window.api.invoke('rose-wordpress:*'). All renderer
// state goes through these — components do not call window.api directly.

import type {
  WpSite, TestConnectionResult, WpDiscovery
} from '../shared/types'

interface SiteWithFlag extends WpSite {
  hasAppPassword: boolean
}

interface MaybeOk<T> { ok: true; data: T }
interface MaybeErr { ok: false; error: string }
type MaybeResult<T> = MaybeOk<T> | MaybeErr

const invoke = <T = unknown>(channel: string, ...args: unknown[]): Promise<T> =>
  (window as unknown as { api: { invoke: (c: string, ...a: unknown[]) => Promise<T> } }).api.invoke(channel, ...args)

export const wp = {
  // Sites
  listSites: () => invoke<SiteWithFlag[]>('rose-wordpress:sites.list'),
  upsertSite: (input: { id?: string; name: string; baseUrl: string; username: string; appPassword?: string }) =>
    invoke<{ ok: boolean; site?: SiteWithFlag; error?: string }>('rose-wordpress:sites.upsert', input),
  removeSite: (id: string) => invoke<{ ok: boolean }>('rose-wordpress:sites.remove', id),
  testConnection: (input: { baseUrl: string; username: string; appPassword: string }) =>
    invoke<TestConnectionResult>('rose-wordpress:sites.testConnection', input),
  refreshDiscovery: (id: string) =>
    invoke<TestConnectionResult & { discovery?: WpDiscovery }>('rose-wordpress:sites.refreshDiscovery', id),

  // Posts / pages / CPTs
  listPosts: (input: { site?: string; postType?: string; status?: string; search?: string; page?: number; perPage?: number }) =>
    invoke<MaybeResult<unknown[]>>('rose-wordpress:posts.list', input),
  getPost: (input: { site?: string; postType?: string; id: number }) =>
    invoke<MaybeResult<{ id: number; title?: { raw?: string; rendered?: string }; content?: { raw?: string; rendered?: string }; status?: string; slug?: string; link?: string; _gutenberg?: boolean }>>('rose-wordpress:posts.get', input),
  createPost: (input: { site?: string; postType?: string; payload: Record<string, unknown>; bodyFormat?: 'markdown' | 'html' }) =>
    invoke<MaybeResult<{ id: number; status: string }>>('rose-wordpress:posts.create', input),
  updatePost: (input: { site?: string; postType?: string; id: number; payload: Record<string, unknown>; bodyFormat?: 'markdown' | 'html' }) =>
    invoke<MaybeResult<{ id: number; status: string }>>('rose-wordpress:posts.update', input),
  deletePost: (input: { site?: string; postType?: string; id: number; force?: boolean }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:posts.delete', input),

  // Editor conversion
  htmlToMd: (html: string) => invoke<string>('rose-wordpress:editor.htmlToMd', html),
  mdToHtml: (md: string) => invoke<string>('rose-wordpress:editor.mdToHtml', md),
  detectGutenberg: (html: string) => invoke<boolean>('rose-wordpress:editor.detectGutenberg', html),

  // Media
  listMedia: (input: { site?: string; mediaType?: string; search?: string; page?: number; perPage?: number }) =>
    invoke<MaybeResult<unknown[]>>('rose-wordpress:media.list', input),
  uploadMedia: (input: { site?: string; filePath: string; fields?: Record<string, unknown> }) =>
    invoke<MaybeResult<{ id: number }>>('rose-wordpress:media.upload', input),
  updateMedia: (input: { site?: string; id: number; payload: Record<string, unknown> }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:media.update', input),
  deleteMedia: (input: { site?: string; id: number; force?: boolean }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:media.delete', input),

  // Comments
  listComments: (input: { site?: string; status?: string; postId?: number; page?: number; perPage?: number }) =>
    invoke<MaybeResult<unknown[]>>('rose-wordpress:comments.list', input),
  updateComment: (input: { site?: string; id: number; status?: string; content?: string }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:comments.update', input),
  replyComment: (input: { site?: string; postId: number; parent: number; content: string }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:comments.reply', input),
  deleteComment: (input: { site?: string; id: number; force?: boolean }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:comments.delete', input),

  // Users
  listUsers: (input: { site?: string; role?: string; search?: string; page?: number; perPage?: number }) =>
    invoke<MaybeResult<unknown[]>>('rose-wordpress:users.list', input),
  getUser: (input: { site?: string; id: number }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:users.get', input),
  createUser: (input: { site?: string; payload: Record<string, unknown> }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:users.create', input),
  updateUser: (input: { site?: string; id: number; payload: Record<string, unknown> }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:users.update', input),
  deleteUser: (input: { site?: string; id: number; reassign: number }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:users.delete', input),

  // Plugins / Themes
  listPlugins: (site?: string) =>
    invoke<MaybeResult<unknown[]>>('rose-wordpress:plugins.list', { site }),
  pluginAction: (input: { site?: string; action: 'activate' | 'deactivate' | 'install' | 'delete'; plugin?: string; slug?: string; activate?: boolean }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:plugins.action', input),
  listThemes: (site?: string) =>
    invoke<MaybeResult<unknown[]>>('rose-wordpress:themes.list', { site }),
  themeAction: (input: { site?: string; action: 'activate' | 'install' | 'delete'; stylesheet?: string; slug?: string }) =>
    invoke<MaybeResult<unknown>>('rose-wordpress:themes.action', input),

  // Site settings
  getSettings: (site?: string) =>
    invoke<MaybeResult<Record<string, unknown>>>('rose-wordpress:settings.get', { site }),
  updateSettings: (input: { site?: string; payload: Record<string, unknown> }) =>
    invoke<MaybeResult<Record<string, unknown>>>('rose-wordpress:settings.update', input)
}

export type { SiteWithFlag, MaybeResult }
