export interface WpDiscoveredPostType {
  slug: string
  name: string
  rest_base: string
  hierarchical: boolean
  viewable?: boolean
}

export interface WpDiscoveredTaxonomy {
  slug: string
  name: string
  rest_base: string
  hierarchical: boolean
}

export interface WpDiscoveredUser {
  id: number
  name: string
  roles: string[]
}

export interface WpDiscovery {
  fetchedAt: number
  postTypes: WpDiscoveredPostType[]
  taxonomies: WpDiscoveredTaxonomy[]
  user: WpDiscoveredUser | null
}

export interface WpSite {
  id: string
  name: string
  baseUrl: string
  username: string
  discovery?: WpDiscovery
}

export type WpCreds = Record<string /* siteId */, { appPassword: string }>

export interface WpRestErrorShape {
  code: string
  message: string
  status: number
  method: string
  path: string
}

export class WpRestError extends Error {
  code: string
  status: number
  method: string
  path: string

  constructor(code: string, message: string, status: number, method: string, path: string) {
    super(message)
    this.name = 'WpRestError'
    this.code = code
    this.status = status
    this.method = method
    this.path = path
  }

  formatForAgent(): string {
    return `WordPress error [${this.code}] (${this.status}): ${this.message}. Endpoint: ${this.method} ${this.path}.`
  }
}

export interface TestConnectionResult {
  ok: boolean
  error?: string
  user?: WpDiscoveredUser | null
  postTypeCount?: number
  taxonomyCount?: number
}
