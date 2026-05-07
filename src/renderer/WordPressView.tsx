import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { useWpStore, ResourceKind, PostDetail } from './store'
import { wp, SiteWithFlag } from './api'
import styles from './WordPressView.module.css'

const BUILTIN_RESOURCE_ITEMS: Array<{ key: string; label: string; resource: ResourceKind }> = [
  { key: 'posts',    label: 'Posts',    resource: { kind: 'posts', postType: 'post' } },
  { key: 'pages',    label: 'Pages',    resource: { kind: 'posts', postType: 'page' } },
  { key: 'media',    label: 'Media',    resource: { kind: 'media' } },
  { key: 'comments', label: 'Comments', resource: { kind: 'comments' } },
  { key: 'users',    label: 'Users',    resource: { kind: 'users' } },
  { key: 'plugins',  label: 'Plugins',  resource: { kind: 'plugins' } },
  { key: 'themes',   label: 'Themes',   resource: { kind: 'themes' } },
  { key: 'settings', label: 'Site Settings', resource: { kind: 'settings' } }
]

const HIDDEN_CPTS = new Set(['post', 'page', 'attachment', 'nav_menu_item', 'wp_block', 'wp_template', 'wp_template_part', 'wp_navigation', 'wp_global_styles', 'wp_font_family', 'wp_font_face'])

function activeSiteOf(sites: SiteWithFlag[], id: string | null): SiteWithFlag | null {
  return sites.find(s => s.id === id) ?? null
}

export function WordPressView(): JSX.Element {
  const { sites, activeSiteId, resource, list, selectedPost,
    loadSites, setActiveSite, setResource, setSearch, setStatusFilter,
    refreshList, selectPost, setPostBody, setPostTitle, setEditorMode,
    savePost, publishPost, trashPost, forceDeletePost, newPost
  } = useWpStore()

  const [saveStatus, setSaveStatus] = useState<string>('')

  useEffect(() => { void loadSites() }, [loadSites])
  useEffect(() => { if (activeSiteId) void refreshList() }, [activeSiteId, resource, list.search, list.statusFilter, list.page, refreshList])

  const site = activeSiteOf(sites, activeSiteId)
  const customPostTypes = useMemo(() => (
    site?.discovery?.postTypes.filter(t => !HIDDEN_CPTS.has(t.slug)) ?? []
  ), [site])

  if (sites.length === 0) {
    return (
      <div className={styles.root}>
        <div className={styles.empty}>
          <div style={{ textAlign: 'center' }}>
            <p>No WordPress sites configured.</p>
            <p style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              Open the WordPress Settings page to add one.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <select value={activeSiteId ?? ''} onChange={(e) => setActiveSite(e.target.value || null)}>
          {sites.map(s => (
            <option key={s.id} value={s.id}>{s.name}{!s.hasAppPassword ? ' (no password)' : ''}</option>
          ))}
        </select>
        <button onClick={() => void refreshList()}>Refresh</button>
        {(resource.kind === 'posts') && (
          <button onClick={() => newPost(resource.postType)}>+ New {resource.postType}</button>
        )}
        <span className={styles.spacer} />
        <button
          onClick={async () => {
            if (!site) return
            const r = await wp.refreshDiscovery(site.id)
            if (r.ok) {
              setSaveStatus('Discovery refreshed.')
              await loadSites()
            } else {
              setSaveStatus(r.error ?? 'Discovery failed.')
            }
            setTimeout(() => setSaveStatus(''), 3000)
          }}
          title="Re-fetch post types and taxonomies for this site"
        >
          Refresh discovery
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.sidebar}>
          <div className={styles.sidebarSection}>Content</div>
          {BUILTIN_RESOURCE_ITEMS.filter(i => ['posts','pages'].includes(i.key)).map(item => (
            <button key={item.key}
              className={clsx(styles.sidebarItem, isResourceActive(resource, item.resource) && styles.sidebarItemActive)}
              onClick={() => setResource(item.resource)}>
              {item.label}
            </button>
          ))}
          {customPostTypes.length > 0 && <div className={styles.sidebarSection}>Custom Types</div>}
          {customPostTypes.map(t => (
            <button key={t.slug}
              className={clsx(styles.sidebarItem, resource.kind === 'posts' && resource.postType === t.slug && styles.sidebarItemActive)}
              onClick={() => setResource({ kind: 'posts', postType: t.slug })}>
              {t.name}
            </button>
          ))}
          <div className={styles.sidebarSection}>Library</div>
          <button className={clsx(styles.sidebarItem, resource.kind === 'media' && styles.sidebarItemActive)}
            onClick={() => setResource({ kind: 'media' })}>Media</button>
          <button className={clsx(styles.sidebarItem, resource.kind === 'comments' && styles.sidebarItemActive)}
            onClick={() => setResource({ kind: 'comments' })}>Comments</button>
          <div className={styles.sidebarSection}>Admin</div>
          <button className={clsx(styles.sidebarItem, resource.kind === 'users' && styles.sidebarItemActive)}
            onClick={() => setResource({ kind: 'users' })}>Users</button>
          <button className={clsx(styles.sidebarItem, resource.kind === 'plugins' && styles.sidebarItemActive)}
            onClick={() => setResource({ kind: 'plugins' })}>Plugins</button>
          <button className={clsx(styles.sidebarItem, resource.kind === 'themes' && styles.sidebarItemActive)}
            onClick={() => setResource({ kind: 'themes' })}>Themes</button>
          <button className={clsx(styles.sidebarItem, resource.kind === 'settings' && styles.sidebarItemActive)}
            onClick={() => setResource({ kind: 'settings' })}>Site Settings</button>
        </div>

        <div className={styles.list}>
          {(resource.kind === 'posts' || resource.kind === 'comments') && (
            <div className={styles.listFilters}>
              <input
                placeholder="Search…"
                value={list.search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {resource.kind === 'posts' && (
                <select value={list.statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="any">Any status</option>
                  <option value="publish">Published</option>
                  <option value="draft">Drafts</option>
                  <option value="pending">Pending</option>
                  <option value="private">Private</option>
                  <option value="future">Scheduled</option>
                  <option value="trash">Trashed</option>
                </select>
              )}
              {resource.kind === 'comments' && (
                <select value={list.statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="">All</option>
                  <option value="approve">Approved</option>
                  <option value="hold">Pending</option>
                  <option value="spam">Spam</option>
                  <option value="trash">Trash</option>
                </select>
              )}
            </div>
          )}
          {(resource.kind === 'media' || resource.kind === 'users') && (
            <div className={styles.listFilters}>
              <input placeholder="Search…" value={list.search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          )}
          {list.error && <div className={styles.errorBanner}>{list.error}</div>}
          <div className={styles.listScroll}>
            {list.loading && list.items.length === 0 && <div style={{ padding: 16, fontSize: 12, color: 'var(--color-text-muted)' }}>Loading…</div>}
            {!list.loading && list.items.length === 0 && !list.error && <div style={{ padding: 16, fontSize: 12, color: 'var(--color-text-muted)' }}>No items.</div>}
            {renderListItems(resource, list.items, selectedPost?.id ?? null, (id) => {
              if (resource.kind === 'posts') void selectPost(id, resource.postType)
            })}
          </div>
        </div>

        <div className={styles.detail}>
          {resource.kind === 'posts' && selectedPost && (
            <PostDetailPane
              detail={selectedPost}
              onTitle={setPostTitle}
              onBody={setPostBody}
              onMode={setEditorMode}
              onSave={async () => { setSaveStatus('Saving…'); const r = await savePost(); setSaveStatus(r.ok ? 'Saved.' : (r.error ?? 'Save failed.')); setTimeout(() => setSaveStatus(''), 3000) }}
              onPublish={async () => { setSaveStatus('Publishing…'); const r = await publishPost(); setSaveStatus(r.ok ? 'Published.' : (r.error ?? 'Publish failed.')); setTimeout(() => setSaveStatus(''), 3000) }}
              onTrash={async () => { if (!confirm('Move to trash?')) return; const r = await trashPost(); if (!r.ok) setSaveStatus(r.error ?? 'Trash failed.') }}
              onForceDelete={async () => { if (!confirm('Permanently delete? This cannot be undone.')) return; const r = await forceDeletePost(); if (!r.ok) setSaveStatus(r.error ?? 'Delete failed.') }}
              statusText={saveStatus}
            />
          )}
          {resource.kind === 'posts' && !selectedPost && (
            <div className={styles.empty}>Select a {resource.postType} to view, or click "+ New".</div>
          )}
          {resource.kind === 'media' && (
            <MediaPane items={list.items} site={site} onChanged={() => void refreshList()} />
          )}
          {resource.kind === 'comments' && (
            <CommentsPane items={list.items} site={site} onChanged={() => void refreshList()} />
          )}
          {resource.kind === 'users' && (
            <UsersPane items={list.items} site={site} onChanged={() => void refreshList()} />
          )}
          {resource.kind === 'plugins' && (
            <PluginsPane items={list.items} site={site} onChanged={() => void refreshList()} />
          )}
          {resource.kind === 'themes' && (
            <ThemesPane items={list.items} site={site} onChanged={() => void refreshList()} />
          )}
          {resource.kind === 'settings' && (
            <SettingsPane raw={list.items[0]?.raw} site={site} onChanged={() => void refreshList()} />
          )}
        </div>
      </div>
    </div>
  )
}

function isResourceActive(a: ResourceKind, b: ResourceKind): boolean {
  if (a.kind === 'posts' && b.kind === 'posts') return a.postType === b.postType
  return a.kind === b.kind
}

function renderListItems(
  resource: ResourceKind,
  items: Array<{ id: number; raw: unknown }>,
  selectedId: number | null,
  onSelect: (id: number) => void
): JSX.Element[] | null {
  if (resource.kind === 'posts') {
    return items.map(({ id, raw }) => {
      const r = raw as { id: number; title?: { rendered?: string; raw?: string }; status?: string; date?: string }
      const title = r.title?.raw || r.title?.rendered || '(untitled)'
      return (
        <div key={id} className={clsx(styles.row, selectedId === id && styles.rowActive)} onClick={() => onSelect(id)}>
          <div className={styles.rowTitle}>{title}</div>
          <div className={styles.rowMeta}>
            <span className={styles.statusBadge}>{r.status}</span>
            {r.date && <span>{r.date.slice(0, 10)}</span>}
            <span>id:{id}</span>
          </div>
        </div>
      )
    })
  }
  if (resource.kind === 'media') {
    return items.map(({ id, raw }) => {
      const r = raw as { id: number; title?: { rendered?: string }; mime_type?: string; source_url?: string }
      const title = r.title?.rendered || r.source_url || '(untitled)'
      return (
        <div key={id} className={styles.row}>
          <div className={styles.rowTitle}>{title}</div>
          <div className={styles.rowMeta}><span className={styles.statusBadge}>{r.mime_type}</span></div>
        </div>
      )
    })
  }
  if (resource.kind === 'comments') {
    return items.map(({ id, raw }) => {
      const r = raw as { id: number; status?: string; author_name?: string; date?: string; content?: { rendered?: string } }
      const snippet = (r.content?.rendered ?? '').replace(/<[^>]+>/g, '').slice(0, 80)
      return (
        <div key={id} className={styles.row}>
          <div className={styles.rowTitle}>{r.author_name ?? '(anon)'}</div>
          <div className={styles.rowMeta}><span className={styles.statusBadge}>{r.status}</span> {r.date?.slice(0, 10)}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>{snippet}</div>
        </div>
      )
    })
  }
  if (resource.kind === 'users') {
    return items.map(({ id, raw }) => {
      const r = raw as { id: number; name?: string; username?: string; email?: string; roles?: string[] }
      return (
        <div key={id} className={styles.row}>
          <div className={styles.rowTitle}>{r.name ?? '(no name)'}</div>
          <div className={styles.rowMeta}><span>{r.email}</span><span className={styles.statusBadge}>{(r.roles ?? []).join(', ')}</span></div>
        </div>
      )
    })
  }
  if (resource.kind === 'plugins') {
    return items.map(({ id, raw }) => {
      const r = raw as { plugin?: string; status?: string; name?: string; version?: string }
      return (
        <div key={id} className={styles.row}>
          <div className={styles.rowTitle}>{r.name ?? r.plugin}</div>
          <div className={styles.rowMeta}><span className={styles.statusBadge}>{r.status}</span><span>v{r.version}</span></div>
        </div>
      )
    })
  }
  if (resource.kind === 'themes') {
    return items.map(({ id, raw }) => {
      const r = raw as { stylesheet?: string; status?: string; name?: { rendered?: string }; version?: string }
      return (
        <div key={id} className={styles.row}>
          <div className={styles.rowTitle}>{r.name?.rendered ?? r.stylesheet}</div>
          <div className={styles.rowMeta}><span className={styles.statusBadge}>{r.status}</span><span>v{r.version}</span></div>
        </div>
      )
    })
  }
  return null
}

interface PostDetailPaneProps {
  detail: PostDetail
  onTitle: (s: string) => void
  onBody: (s: string) => void
  onMode: (m: 'markdown' | 'html' | 'preview') => void
  onSave: () => void | Promise<void>
  onPublish: () => void | Promise<void>
  onTrash: () => void | Promise<void>
  onForceDelete: () => void | Promise<void>
  statusText: string
}

function PostDetailPane({ detail, onTitle, onBody, onMode, onSave, onPublish, onTrash, onForceDelete, statusText }: PostDetailPaneProps): JSX.Element {
  const [previewHtml, setPreviewHtml] = useState('')
  useEffect(() => {
    if (detail.bodyFormat === 'preview') {
      void wp.mdToHtml(detail.body).then(setPreviewHtml)
    }
  }, [detail.body, detail.bodyFormat])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className={styles.detailHeader}>
        <input className={styles.titleInput}
          placeholder="Post title…"
          value={detail.title}
          onChange={(e) => onTitle(e.target.value)} />
        <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>id:{detail.id || 'new'} · {detail.status}</span>
      </div>
      <div className={styles.tabs}>
        <button className={clsx(styles.tab, detail.bodyFormat === 'markdown' && styles.tabActive)} onClick={() => onMode('markdown')}>Markdown</button>
        <button className={clsx(styles.tab, detail.bodyFormat === 'html' && styles.tabActive)} onClick={() => onMode('html')}>HTML</button>
        <button className={clsx(styles.tab, detail.bodyFormat === 'preview' && styles.tabActive)} onClick={() => onMode('preview')}>Preview</button>
      </div>
      {detail.gutenbergDetected && detail.bodyFormat === 'markdown' && (
        <div className={styles.banner}>
          This post uses Gutenberg blocks (<code>&lt;!-- wp: --&gt;</code>). Editing in Markdown will lose block structure — switch to <strong>HTML</strong> to preserve them.
        </div>
      )}
      {detail.bodyFormat === 'preview'
        ? <div className={styles.preview} dangerouslySetInnerHTML={{ __html: previewHtml }} />
        : <textarea className={styles.textarea} value={detail.body} onChange={(e) => onBody(e.target.value)} spellCheck={false} />
      }
      <div className={styles.actions}>
        <button className={clsx(styles.btn, styles.btnPrimary)} onClick={() => void onSave()}>Save{detail.dirty ? ' *' : ''}</button>
        <button className={styles.btn} onClick={() => void onPublish()}>{detail.status === 'publish' ? 'Re-publish' : 'Publish'}</button>
        {detail.id !== 0 && (
          <>
            <button className={styles.btn} onClick={() => void onTrash()}>Trash</button>
            <button className={clsx(styles.btn, styles.btnDanger)} onClick={() => void onForceDelete()}>Force delete</button>
          </>
        )}
        <span className={styles.spacer} />
        <span className={styles.statusText}>{statusText}</span>
      </div>
    </div>
  )
}

// ----- Resource panes (lightweight v1) ---------------------------------------

interface PaneProps {
  items: Array<{ id: number; raw: unknown }>
  site: SiteWithFlag | null
  onChanged: () => void
}

function MediaPane({ items, site, onChanged }: PaneProps): JSX.Element {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className={styles.actions}>
        <button className={styles.btn} onClick={async () => {
          const path = prompt('Absolute file path to upload:')
          if (!path || !site) return
          const r = await wp.uploadMedia({ site: site.name, filePath: path })
          if (!r.ok) alert(r.error)
          onChanged()
        }}>Upload by path</button>
      </div>
      <div className={styles.mediaGrid}>
        {items.map(({ id, raw }) => {
          const r = raw as { source_url?: string; title?: { rendered?: string }; mime_type?: string }
          return (
            <div key={id} className={styles.mediaThumb} title={r.title?.rendered}>
              {r.mime_type?.startsWith('image/') && r.source_url
                ? <img src={r.source_url} alt={r.title?.rendered ?? ''} />
                : <div className={styles.mediaThumbLabel}>{r.mime_type ?? 'file'}</div>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function CommentsPane({ items, site, onChanged }: PaneProps): JSX.Element {
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      {items.map(({ id, raw }) => {
        const r = raw as { id: number; status?: string; post: number; author_name?: string; date?: string; content?: { rendered?: string } }
        return (
          <div key={id} className={styles.commentBubble}>
            <div className={styles.commentMeta}>
              <strong>{r.author_name ?? '(anon)'}</strong>
              <span>·</span>
              <span>post {r.post}</span>
              <span>·</span>
              <span>{r.status}</span>
              <span>·</span>
              <span>{r.date?.slice(0, 10)}</span>
            </div>
            <div className={styles.commentBody} dangerouslySetInnerHTML={{ __html: r.content?.rendered ?? '' }} />
            <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
              {r.status !== 'approve' && <button className={styles.btn} onClick={async () => { if (!site) return; await wp.updateComment({ site: site.name, id: r.id, status: 'approve' }); onChanged() }}>Approve</button>}
              {r.status === 'approve' && <button className={styles.btn} onClick={async () => { if (!site) return; await wp.updateComment({ site: site.name, id: r.id, status: 'hold' }); onChanged() }}>Unapprove</button>}
              {r.status !== 'spam' && <button className={styles.btn} onClick={async () => { if (!site) return; await wp.updateComment({ site: site.name, id: r.id, status: 'spam' }); onChanged() }}>Spam</button>}
              <button className={styles.btn} onClick={async () => { if (!site) return; if (!confirm('Trash this comment?')) return; await wp.deleteComment({ site: site.name, id: r.id }); onChanged() }}>Trash</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function UsersPane({ items, site, onChanged }: PaneProps): JSX.Element {
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      {items.map(({ id, raw }) => {
        const r = raw as { id: number; name?: string; username?: string; email?: string; roles?: string[] }
        return (
          <div key={id} className={styles.userRow}>
            <div className={styles.userMeta}>
              <div className={styles.userName}>{r.name ?? '(no name)'} <span style={{ color: 'var(--color-text-muted)', fontSize: 11 }}>@{r.username}</span></div>
              <div className={styles.userEmail}>{r.email} · {(r.roles ?? []).join(', ')}</div>
            </div>
            <button className={styles.btn} onClick={async () => {
              const role = prompt(`Change role for ${r.name}:`, (r.roles ?? [])[0] ?? '')
              if (!role || !site) return
              const res = await wp.updateUser({ site: site.name, id: r.id, payload: { roles: [role] } })
              if (!res.ok) alert(res.error)
              onChanged()
            }}>Change role</button>
          </div>
        )
      })}
    </div>
  )
}

function PluginsPane({ items, site, onChanged }: PaneProps): JSX.Element {
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      {items.map(({ id, raw }) => {
        const r = raw as { plugin?: string; status?: string; name?: string; version?: string }
        return (
          <div key={id} className={styles.pluginRow}>
            <div className={styles.pluginInfo}>
              <div className={styles.pluginName}>{r.name ?? r.plugin}</div>
              <div className={styles.pluginMeta}>{r.plugin} · v{r.version} · {r.status}</div>
            </div>
            {r.status === 'inactive'
              ? <button className={styles.btn} onClick={async () => { if (!site || !r.plugin) return; const res = await wp.pluginAction({ site: site.name, action: 'activate', plugin: r.plugin }); if (!res.ok) alert(res.error); onChanged() }}>Activate</button>
              : <button className={styles.btn} onClick={async () => { if (!site || !r.plugin) return; const res = await wp.pluginAction({ site: site.name, action: 'deactivate', plugin: r.plugin }); if (!res.ok) alert(res.error); onChanged() }}>Deactivate</button>
            }
          </div>
        )
      })}
    </div>
  )
}

function ThemesPane({ items, site, onChanged }: PaneProps): JSX.Element {
  return (
    <div style={{ flex: 1, overflowY: 'auto' }}>
      {items.map(({ id, raw }) => {
        const r = raw as { stylesheet?: string; status?: string; name?: { rendered?: string }; version?: string }
        return (
          <div key={id} className={styles.pluginRow}>
            <div className={styles.pluginInfo}>
              <div className={styles.pluginName}>{r.name?.rendered ?? r.stylesheet}</div>
              <div className={styles.pluginMeta}>{r.stylesheet} · v{r.version} · {r.status}</div>
            </div>
            {r.status !== 'active' && r.stylesheet && (
              <button className={styles.btn} onClick={async () => {
                if (!site) return
                const res = await wp.themeAction({ site: site.name, action: 'activate', stylesheet: r.stylesheet })
                if (!res.ok) alert(res.error)
                onChanged()
              }}>Activate</button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function SettingsPane({ raw, site, onChanged }: { raw: unknown; site: SiteWithFlag | null; onChanged: () => void }): JSX.Element {
  const cfg = (raw ?? {}) as Record<string, unknown>
  const [edited, setEdited] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<string>('')
  const fields: Array<[string, string]> = [
    ['title', 'Site title'],
    ['description', 'Tagline'],
    ['timezone', 'Timezone'],
    ['date_format', 'Date format'],
    ['time_format', 'Time format'],
    ['language', 'Language'],
    ['posts_per_page', 'Posts per page']
  ]
  const valueOf = (k: string): string => edited[k] ?? String(cfg[k] ?? '')
  return (
    <div className={styles.settingsForm}>
      {fields.map(([k, label]) => (
        <div key={k}>
          <label>{label}</label>
          <input value={valueOf(k)} onChange={(e) => setEdited(prev => ({ ...prev, [k]: e.target.value }))} />
        </div>
      ))}
      <div style={{ marginTop: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
        <button className={clsx(styles.btn, styles.btnPrimary)} onClick={async () => {
          if (!site) return
          const payload: Record<string, unknown> = {}
          for (const [k] of fields) {
            if (edited[k] === undefined) continue
            const v = edited[k]
            payload[k] = (k === 'posts_per_page' ? Number(v) : v)
          }
          if (Object.keys(payload).length === 0) { setStatus('Nothing to save.'); return }
          setStatus('Saving…')
          const r = await wp.updateSettings({ site: site.name, payload })
          if (!r.ok) { setStatus(r.error ?? 'Save failed.'); return }
          setStatus('Saved.')
          setEdited({})
          onChanged()
          setTimeout(() => setStatus(''), 3000)
        }}>Save</button>
        <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>{status}</span>
      </div>
    </div>
  )
}
