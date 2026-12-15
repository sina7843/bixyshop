#!/usr/bin/env node
// Prints the QA result of the variants whose id contains <filter>, from a report directory.
//   node scripts/design-qa-show.mjs .design-work/qa/store-CartPage s2-cart
import fs from 'node:fs'
import path from 'node:path'

const [dir = 'bixyshop-design-handoff/bixy-design/qa/report', filter = ''] = process.argv.slice(2)
const results = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'))
for (const r of results.filter((x) => x.checkedAt && filter.split(',').some((f) => x.id.includes(f)))) {
  const v = r.visual
  console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.id}  diff=${v ? (v.diffRatio * 100).toFixed(2) + '%' : '-'}  size=${v?.actualSize ?? '-'} ref=${v?.refSize ?? '-'}  extraHeight=${v?.extraHeight ?? '-'}`)
  if (v?.worstBands?.length) console.log('   worst rows (y range: share of pixels differing): ' + v.worstBands.map((b) => `${b.y}: ${(b.ratio * 100).toFixed(0)}%`).join(', '))
  for (const f of r.failures ?? []) console.log(`   ✗ ${f.check}: ${f.detail}`)
  if (r.error) console.log('   render error: ' + r.error)
  if (r.consoleErrors?.length) console.log('   console: ' + r.consoleErrors.join(' | '))
  const warn = (r.audit?.smallTargets ?? []).filter((t) => t.level === 'warn')
  if (warn.length) console.log('   touch-target warnings: ' + warn.slice(0, 5).map((t) => `${t.label} ${t.size}`).join(' | '))
  if (r.audit?.primary?.length > 1) console.log('   primary buttons: ' + r.audit.primary.join(', '))
}
