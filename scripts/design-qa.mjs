#!/usr/bin/env node
// Design QA runner. Runs the design handoff's QA kit (bixy-design/qa/run.mjs) inside the Playwright
// 1.56.0 Linux image, because the reference PNGs were rendered by Linux Chromium (see qa/QA-PLAN.fa.md).
// Needs Docker and the dev server on :5180 (`npm run dev`). Arguments are passed on to run.mjs:
//   node scripts/design-qa.mjs --components
//   node scripts/design-qa.mjs --only s2-cart
//   node scripts/design-qa.mjs --report-dir .design-work/qa/s2-cart --only s2-cart   (isolated report for parallel runs)
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const qa = '/work/bixyshop-design-handoff/bixy-design/qa'
const args = process.argv.slice(2)
const mounts = ['-v', `${root}:/work`]

// The handoff's qa/config.json belongs to the designer. Mount a copy over it whose baseUrl points at
// our dev server (port 5180; Windows may reserve 3100 at boot). Override with QA_BASE_URL.
const handoffCfg = path.join(root, 'bixyshop-design-handoff', 'bixy-design', 'qa', 'config.json')
const cfgCopy = path.join(root, '.design-work', 'qa-config.json')
fs.mkdirSync(path.dirname(cfgCopy), { recursive: true })
fs.writeFileSync(cfgCopy, JSON.stringify({ ...JSON.parse(fs.readFileSync(handoffCfg, 'utf8')), baseUrl: process.env.QA_BASE_URL || 'http://host.docker.internal:5180' }, null, 2))
mounts.push('-v', `${cfgCopy}:${qa}/config.json:ro`)

const i = args.indexOf('--report-dir')
if (i >= 0) {
  const dir = path.resolve(root, args[i + 1])
  fs.mkdirSync(dir, { recursive: true })
  mounts.push('-v', `${dir}:${qa}/report`)
  args.splice(i, 2)
}

// ponytail: mkdir-based semaphore, at most 4 QA containers at once (each runs a Chromium);
// a slot left behind by a killed run expires after 5 minutes. Use a real job queue if this ever runs in CI fan-out.
const locks = path.join(root, '.design-work', 'locks')
fs.mkdirSync(locks, { recursive: true })
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
let slot
while (!slot) {
  for (let n = 0; n < 4 && !slot; n++) {
    const p = path.join(locks, `slot-${n}`)
    try {
      fs.mkdirSync(p)
      slot = p
    } catch {
      try { if (Date.now() - fs.statSync(p).mtimeMs > 300_000) fs.rmdirSync(p) } catch { /* another run took or freed it */ }
    }
  }
  if (!slot) sleep(1500)
}

let status = 1
try {
  // BIXY_CHROMIUM is the QA kit's own hook. The wrapper starts the image's full Chromium instead of the
  // headless shell: measured against the references, it reproduces their text metrics (the shell does not).
  const run = spawnSync('docker', ['run', '--rm', ...mounts, '-e', 'BIXY_CHROMIUM=/work/scripts/qa-chromium.sh', '-w', qa, 'mcr.microsoft.com/playwright:v1.56.0-noble', 'node', 'run.mjs', ...args], { stdio: 'inherit' })
  status = run.status ?? 1
} finally {
  fs.rmdirSync(slot)
}
process.exit(status)
