// Settings access for rose-wordpress.
//
// All settings reads/writes go through the contract: `ctx.getSettings()` and
// `ctx.updateSettings()` instead of the host's internal settingsHandlers.
// `register(ctx)` stashes the active ctx so these functions can use it.

import type { WpSite, WpCreds } from '../shared/types'
import type { ExtensionMainContext } from '../../../../ProjectRose/src/shared/extension-contract'

let activeCtx: ExtensionMainContext | null = null

export function setRoseWpCtx(ctx: ExtensionMainContext): void {
  activeCtx = ctx
}

function requireCtx(): ExtensionMainContext {
  if (!activeCtx) {
    throw new Error('rose-wordpress: settings accessed before register(ctx) completed')
  }
  return activeCtx
}

async function readSettings(): Promise<Record<string, unknown>> {
  return (await requireCtx().getSettings()) as Record<string, unknown>
}

async function writeSettingsPatch(patch: Record<string, unknown>): Promise<void> {
  await requireCtx().updateSettings(patch)
}

export interface ResolvedSite {
  site: WpSite
  appPassword: string
}

// rootPath kept on these signatures so callers don't have to be rewritten;
// it's currently unused because ctx.getSettings()/updateSettings() resolve
// the project root themselves.

export async function readSitesAndCreds(_rootPath: string): Promise<{ sites: WpSite[]; creds: WpCreds }> {
  const settings = await readSettings()
  const sites = (settings.wpSites as WpSite[] | undefined) ?? []
  const creds = (settings.wpCreds as WpCreds | undefined) ?? {}
  return { sites, creds }
}

export async function loadSiteWithCreds(rootPath: string, siteRef?: string): Promise<ResolvedSite> {
  const { sites, creds } = await readSitesAndCreds(rootPath)
  if (sites.length === 0) {
    throw new Error('No WordPress sites configured. Open the WordPress Settings page to add one.')
  }
  let site: WpSite | undefined
  if (!siteRef) {
    if (sites.length > 1) {
      throw new Error(
        `Multiple WordPress sites configured (${sites.map(s => s.name).join(', ')}). Specify the "site" parameter.`
      )
    }
    site = sites[0]
  } else {
    site = sites.find(s => s.name === siteRef || s.id === siteRef)
    if (!site) {
      throw new Error(
        `Unknown WordPress site "${siteRef}". Configured: ${sites.map(s => s.name).join(', ') || '(none)'}.`
      )
    }
  }
  const appPassword = creds[site.id]?.appPassword ?? ''
  if (!appPassword) {
    throw new Error(`No Application Password stored for site "${site.name}". Open Settings to set it.`)
  }
  return { site, appPassword }
}

export async function patchSettings(_rootPath: string, patch: Record<string, unknown>): Promise<void> {
  await writeSettingsPatch(patch)
}

export async function writeSites(rootPath: string, sites: WpSite[]): Promise<void> {
  await patchSettings(rootPath, { wpSites: sites })
}

export async function writeCreds(rootPath: string, creds: WpCreds): Promise<void> {
  await patchSettings(rootPath, { wpCreds: creds })
}
