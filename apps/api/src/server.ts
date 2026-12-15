import { buildApp } from './app'
import { loadConfig } from './config'
import { PRUNE_EVERY_MS, pruneHousekeeping } from './core/prune'
import { loggableError } from './core/redact'

let config
try {
  config = loadConfig()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}

const app = await buildApp(config)
// Housekeeping (F-05): hourly, in-process. Several api replicas would just run the same idempotent DELETEs.
const prune = () =>
  pruneHousekeeping(app.db).then(
    (n) => app.log.info({ pruned: n }, 'housekeeping prune'),
    (err) => app.log.error({ err: loggableError(err) }, 'housekeeping prune failed'),
  )
const pruneTimer = setInterval(prune, PRUNE_EVERY_MS)
pruneTimer.unref()
app.addHook('onClose', async () => clearInterval(pruneTimer))
app.addHook('onReady', async () => void prune())
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.close().finally(() => process.exit(0))
  })
}
await app.listen({ host: config.HOST, port: config.PORT })
