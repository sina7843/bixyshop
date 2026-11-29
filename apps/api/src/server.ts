import { buildApp } from './app'
import { loadConfig } from './config'

let config
try {
  config = loadConfig()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}

const app = await buildApp(config)
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.close().finally(() => process.exit(0))
  })
}
await app.listen({ host: config.HOST, port: config.PORT })
