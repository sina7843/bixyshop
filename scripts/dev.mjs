// `npm run dev`: web (3100) and api (4100) together; Ctrl+C stops both.
import { spawn } from 'node:child_process'

const procs = ['dev:web', 'dev:api'].map((script) =>
  spawn('npm', ['run', script], { stdio: 'inherit', shell: process.platform === 'win32' }),
)
const stop = () => procs.forEach((p) => p.kill())
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
for (const p of procs) p.on('exit', (code) => {
  stop()
  process.exitCode = code ?? 0
})
