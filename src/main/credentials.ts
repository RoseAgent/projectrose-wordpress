// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { readSettings, writeSettings } from '@main/ipc/settingsHandlers'
import type { WpSite, WpCreds } from '../shared/types'

export interface ResolvedSite {
  site: WpSite
  appPassword: string
}

export async function readSitesAndCreds(rootPath: string): Promise<{ sites: WpSite[]; creds: WpCreds }> {
  const settings = (await readSettings(rootPath)) as unknown as Record<string, unknown>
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

export async function patchSettings(rootPath: string, patch: Record<string, unknown>): Promise<void> {
  const current = (await readSettings(rootPath)) as unknown as Record<string, unknown>
  await writeSettings({ ...current, ...patch } as never, rootPath)
}

export async function writeSites(rootPath: string, sites: WpSite[]): Promise<void> {
  await patchSettings(rootPath, { wpSites: sites })
}

export async function writeCreds(rootPath: string, creds: WpCreds): Promise<void> {
  await patchSettings(rootPath, { wpCreds: creds })
}
