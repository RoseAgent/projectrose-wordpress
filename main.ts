import { registerHandlers } from './src/main/handlers'
import { WP_TOOLS } from './src/main/tools'
import { setHost } from './src/main/hostBridge'
import type { ExtensionMainContext } from './src/main/types'

export function register(ctx: ExtensionMainContext): () => void {
  setHost(ctx)
  ctx.registerSensitiveFields(['wpCreds'])
  ctx.registerTools(WP_TOOLS)
  return registerHandlers(ctx)
}
