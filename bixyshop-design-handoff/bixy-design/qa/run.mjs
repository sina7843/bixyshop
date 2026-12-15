#!/usr/bin/env node
// BixyShop design-conformance QA.
// Renders every page variant (and every DS component) of the implemented site,
// compares it with the approved reference PNG, audits accessibility, layout,
// copy and colour tokens, and writes qa/report/summary.json + summary.md.
//
// Usage:
//   node run.mjs                     all pages + all components
//   node run.mjs --pages             pages only
//   node run.mjs --components        components only
//   node run.mjs --only s2-cart      variants whose id contains "s2-cart" (comma list allowed)
//   node run.mjs --failed            only variants that failed in the previous report
//   node run.mjs --workers 4         parallel browser pages (default from config)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const QA = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(QA, '..');
const REPORT = path.join(QA, 'report');
const readJSON = (p, d) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : d);
const cfg = readJSON(path.join(QA, 'config.json'));
const pages = readJSON(path.join(ROOT, 'pages', 'pages.json')).screens;
const components = readJSON(path.join(ROOT, 'design-system', 'components.json')).components;
const routes = readJSON(path.join(QA, 'routes.json'), {});
const waivers = readJSON(path.join(QA, 'waivers.json'), []).filter(w => w.approvedBy && String(w.approvedBy).trim());
const palette = readJSON(path.join(QA, 'lib', 'palette.json'));
const AXE = fs.readFileSync(path.join(QA, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

// ---------- args ----------
const argv = process.argv.slice(2);
const flag = n => argv.includes(n);
const opt = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const wantPages = !flag('--components') || flag('--pages');
const wantComps = !flag('--pages') || flag('--components');
const only = (opt('--only') || '').split(',').map(s => s.trim()).filter(Boolean);
const prev = readJSON(path.join(REPORT, 'results.json'), []);
const prevFailed = new Set(prev.filter(r => !r.pass).map(r => r.id));
const workers = Number(opt('--workers') || cfg.workers || 3);

// ---------- jobs ----------
function withQuery(url, q) { if (!q) return url; return url + (url.includes('?') ? '&' : '?') + q; }
function themeUrl(url, theme) {
  if (cfg.theme.strategy === 'query') return withQuery(url, `${cfg.theme.queryParam}=${theme}`);
  return url;
}
const jobs = [];
if (wantPages) for (const s of pages) for (const v of s.variants) {
  const r = routes[v.id];
  jobs.push({ kind: 'page', id: v.id, screen: s.id, title: v.boardTitle, theme: v.theme, breakpoint: v.breakpoint,
    viewport: v.viewport, ref: path.join(ROOT, v.reference), route: typeof r === 'string' ? r : r?.url, setup: r?.setup });
}
if (wantComps) for (const c of components) for (const theme of ['light', 'dark']) {
  const vp = c.viewport || { width: 900, height: 600 };
  jobs.push({ kind: 'component', id: `ds-${c.name}--${theme}`, screen: `ds-${c.name}`, title: c.name, theme, breakpoint: 'desktop',
    viewport: vp, ref: path.join(ROOT, c.reference[theme]),
    route: (typeof routes[`ds-${c.name}--${theme}`] === 'string' ? routes[`ds-${c.name}--${theme}`] : null) || cfg.componentsUrl.replace('{name}', c.name) });
}
let todo = jobs;
if (only.length) todo = todo.filter(j => only.some(o => j.id.includes(o)));
if (flag('--failed') && prev.length) todo = todo.filter(j => prevFailed.has(j.id));
if (!todo.length) { console.log('Nothing to run.'); process.exit(0); }

fs.mkdirSync(path.join(REPORT, 'actual'), { recursive: true });
fs.mkdirSync(path.join(REPORT, 'diff'), { recursive: true });

// ---------- checks ----------
async function applyTheme(page, theme) {
  const t = cfg.theme;
  if (t.strategy === 'attribute') {
    await page.evaluate(([attr, theme, key]) => {
      if (key) try { localStorage.setItem(key, theme); } catch (e) {}
      document.documentElement.setAttribute(attr, theme);
    }, [t.attribute, theme, t.storageKey]);
  }
}
const FREEZE = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}
html{scroll-behavior:auto!important}`;

async function audit(page, job) {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async ({ job, cfg, palette }) => {
    const out = {};
    const de = document.documentElement;
    const vis = el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity !== 0 && r.width > 0 && r.height > 0; };
    const label = el => (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || el.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 50);
    const sel = el => { const p = []; while (el && el.nodeType === 1 && p.length < 4) { let s = el.tagName.toLowerCase(); if (el.id) { s += '#' + el.id; p.unshift(s); break; } const c = [...el.classList].slice(0, 2).join('.'); if (c) s += '.' + c; p.unshift(s); el = el.parentElement; } return p.join(' > '); };
    // layout
    out.overflowX = Math.max(de.scrollWidth, document.body.scrollWidth) - innerWidth;
    out.outside = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 2 || r.left < -2) {
        let a = el.parentElement, clipped = false;
        while (a) { if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(a).overflowX)) { clipped = true; break; } a = a.parentElement; }
        if (!clipped) out.outside.push(sel(el) + ' «' + label(el) + '»');
      }
      if (out.outside.length >= 10) break;
    }
    out.textClipped = [];
    for (const el of document.querySelectorAll('h1,h2,h3,h4,p,span,b,strong,small,a,button,label,td,th,dd,dt,li')) {
      if (!vis(el)) continue;
      const s = getComputedStyle(el);
      if (s.textOverflow === 'ellipsis' || el.closest('.bx-sr,.sr-only,.visually-hidden')) continue;
      if (/(hidden|clip)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 2) out.textClipped.push(sel(el) + ' «' + label(el) + '»');
      if (out.textClipped.length >= 10) break;
    }
    // one orange primary action per view
    out.primary = [...document.querySelectorAll(cfg.selectors.primaryAction)].filter(vis).map(label);
    // images
    out.brokenImages = [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.currentSrc || i.src);
    out.imagesWithoutAlt = [...document.images].filter(i => !i.hasAttribute('alt')).map(i => i.currentSrc || i.src).slice(0, 10);
    // copy rules
    const txt = document.body.innerText;
    out.copy = cfg.forbiddenCopy.filter(f => new RegExp(f.pattern, 'i').test(txt)).map(f => f.id);
    // touch targets (mobile only)
    out.smallTargets = [];
    if (job.breakpoint === 'mobile') {
      // WCAG 2.5.8 spacing exception: an undersized target passes when a 24px circle on its centre
      // does not intersect another target or another undersized target's circle.
      const targets = [...document.querySelectorAll(cfg.selectors.interactive)].filter(e => vis(e) && !e.closest('[aria-hidden=true]')).map(e => ({ e, r: e.getBoundingClientRect() }));
      const R = cfg.touchTarget.minAA / 2;
      const circleHitsRect = (cx, cy, r) => { const x = Math.max(r.left, Math.min(cx, r.right)), y = Math.max(r.top, Math.min(cy, r.bottom)); return (cx - x) ** 2 + (cy - y) ** 2 < R * R; };
      const spaced = t => { const cx = (t.r.left + t.r.right) / 2, cy = (t.r.top + t.r.bottom) / 2;
        return targets.every(o => o === t || o.e.contains(t.e) || t.e.contains(o.e) || (!circleHitsRect(cx, cy, o.r) && (((o.r.left + o.r.right) / 2 - cx) ** 2 + ((o.r.top + o.r.bottom) / 2 - cy) ** 2 >= (2 * R) ** 2 || (o.r.width >= cfg.touchTarget.minAA && o.r.height >= cfg.touchTarget.minAA)))); };
      for (const el of document.querySelectorAll(cfg.selectors.interactive)) {
        if (!vis(el) || el.closest('[aria-hidden=true]')) continue;
        const r = el.getBoundingClientRect();
        const inlineText = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
        if (inlineText) continue;
        // a pseudo-element hit area (DS uses ::after inset:-7px on coarse pointers) counts
        const after = getComputedStyle(el, '::after');
        let w = r.width, h = r.height;
        if (after.content !== 'none' && after.position === 'absolute') {
          const inset = Math.abs(parseFloat(after.top) || 0);
          w += inset * 2; h += inset * 2;
        }
        if (h < cfg.touchTarget.minAA || w < cfg.touchTarget.minAA) {
          const t = targets.find(t => t.e === el);
          out.smallTargets.push({ level: t && spaced(t) ? 'warn' : 'fail', el: sel(el), label: label(el), size: `${Math.round(w)}x${Math.round(h)}` });
        }
        else if (h < cfg.touchTarget.min - 0.5 && w < 200) out.smallTargets.push({ level: 'warn', el: sel(el), label: label(el), size: `${Math.round(w)}x${Math.round(h)}` });
      }
    }
    // colour tokens: every visible text, background and border colour must be a DS colour
    const allowed = new Set([...(palette[job.theme] || []), ...(palette.shared || [])].map(c => c.toLowerCase()));
    const toHex = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); if (a === 0) return null; const h = '#' + [r, g, b].map(x => Math.round(x).toString(16).padStart(2, '0')).join(''); return a < 1 ? `${h}@${Math.round(a * 100)}` : h; };
    const unknown = new Map();
    for (const el of document.querySelectorAll('body, body *')) {
      if (!vis(el) || el.closest('svg,img,picture,video,canvas')) continue;
      const s = getComputedStyle(el);
      const props = ['backgroundColor'];
      if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) props.push('color');
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== 'none') props.push(`border${side}Color`);
      for (const p of props) {
        const hx = toHex(s[p]); if (!hx) continue;
        const base = hx.split('@')[0];
        if (allowed.has(hx) || allowed.has(base)) continue;
        if (!unknown.has(hx)) unknown.set(hx, { color: hx, property: p, count: 0, sample: sel(el) });
        unknown.get(hx).count++;
      }
    }
    out.unknownColors = [...unknown.values()].sort((a, b) => b.count - a.count).slice(0, 15);
    // fonts
    out.fontFamilies = [...new Set([...document.querySelectorAll('body *')].slice(0, 400).map(e => getComputedStyle(e).fontFamily.replace(/["']/g, '').trim()))];
    out.htmlDir = de.getAttribute('dir') || getComputedStyle(de).direction;
    // accessibility
    const rules = Object.fromEntries((cfg.axeDisabledRules || []).map(r => [r, { enabled: false }]));
    const ax = await window.axe.run(document, { resultTypes: ['violations'], runOnly: { type: 'tag', values: cfg.axeTags }, rules });
    out.axe = ax.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }));
    out.pageHeight = Math.max(de.scrollHeight, document.body.scrollHeight);
    return out;
  }, { job, cfg, palette });
}

function compare(refPath, actPath, diffPath) {
  const ref = PNG.sync.read(fs.readFileSync(refPath));
  const act = PNG.sync.read(fs.readFileSync(actPath));
  const w = ref.width, h = ref.height;
  // place the actual render on a canvas the size of the reference (crop or pad with magenta)
  const a = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (x < act.width && y < act.height) { const j = (y * act.width + x) * 4; a.data[i] = act.data[j]; a.data[i + 1] = act.data[j + 1]; a.data[i + 2] = act.data[j + 2]; a.data[i + 3] = 255; }
    else { a.data[i] = 255; a.data[i + 1] = 0; a.data[i + 2] = 255; a.data[i + 3] = 255; }
  }
  const diff = new PNG({ width: w, height: h });
  const n = pixelmatch(ref.data, a.data, diff.data, w, h, { threshold: cfg.visual.pixelThreshold, includeAA: false, alpha: 0.25, diffColor: [255, 0, 80] });
  fs.writeFileSync(diffPath, PNG.sync.write(diff));
  // which horizontal bands differ most (helps to locate the problem)
  const bands = [];
  const bandH = 100;
  for (let y0 = 0; y0 < h; y0 += bandH) {
    let c = 0; const y1 = Math.min(h, y0 + bandH);
    for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (diff.data[i] === 255 && diff.data[i + 1] === 0 && diff.data[i + 2] === 80) c++; }
    const r = c / ((y1 - y0) * w); if (r > 0.02) bands.push({ y: `${y0}-${y1}`, ratio: +r.toFixed(3) });
  }
  return { diffPixels: n, diffRatio: +(n / (w * h)).toFixed(5), refSize: `${w}x${h}`, actualSize: `${act.width}x${act.height}`, extraHeight: act.height - h, widthMismatch: act.width !== w, worstBands: bands.sort((x, y) => y.ratio - x.ratio).slice(0, 5) };
}

function judge(job, r) {
  const fails = [];
  if (r.error) fails.push({ check: 'render', detail: r.error });
  if (!r.error) {
    const v = r.visual;
    if (!v) fails.push({ check: 'visual', detail: 'no reference or screenshot' });
    else {
      if (v.widthMismatch) fails.push({ check: 'visual', detail: `width ${v.actualSize} vs reference ${v.refSize}` });
      if (v.diffRatio > cfg.visual.maxDiffRatio) fails.push({ check: 'visual', detail: `${(v.diffRatio * 100).toFixed(2)}% pixels differ (max ${(cfg.visual.maxDiffRatio * 100).toFixed(2)}%), worst rows ${v.worstBands.map(b => b.y).join(', ')}` });
      if (v.extraHeight > cfg.visual.maxExtraHeightPx) fails.push({ check: 'visual', detail: `page is ${v.extraHeight}px taller than the reference` });
    }
    const a = r.audit;
    if (a.overflowX > 1) fails.push({ check: 'layout', detail: `horizontal overflow ${a.overflowX}px` });
    if (a.outside.length) fails.push({ check: 'layout', detail: `outside viewport: ${a.outside.slice(0, 3).join(' | ')}` });
    if (a.textClipped.length) fails.push({ check: 'layout', detail: `clipped text: ${a.textClipped.slice(0, 3).join(' | ')}` });
    if (job.kind === 'page' && a.primary.length > 1 && !cfg.allowMultiplePrimary.includes(job.id)) fails.push({ check: 'design-rule', detail: `${a.primary.length} orange primary actions: ${a.primary.join(', ')}` });
    if (a.brokenImages.length) fails.push({ check: 'assets', detail: `broken images: ${a.brokenImages.slice(0, 3).join(', ')}` });
    if (a.imagesWithoutAlt.length) fails.push({ check: 'a11y', detail: `img without alt: ${a.imagesWithoutAlt.length}` });
    if (a.copy.length) fails.push({ check: 'copy', detail: `forbidden copy: ${a.copy.join(', ')}` });
    const tFail = a.smallTargets.filter(t => t.level === 'fail');
    if (tFail.length) fails.push({ check: 'touch-target', detail: tFail.slice(0, 4).map(t => `${t.label} ${t.size}`).join(' | ') });
    if (a.unknownColors.length) fails.push({ check: 'tokens', detail: `non-token colours: ${a.unknownColors.slice(0, 5).map(c => `${c.color} (${c.property} ×${c.count} e.g. ${c.sample})`).join(' | ')}` });
    const ign = Object.entries(cfg.axeIgnore || {}).filter(([k]) => job.id.includes(k)).flatMap(([, v]) => v);
    // a component gallery is a fragment, not a page
    if (job.kind === 'component') ign.push('landmark-one-main', 'page-has-heading-one', 'region');
    const axeOpen = a.axe.filter(v => !ign.includes(v.id));
    if (axeOpen.length) fails.push({ check: 'a11y', detail: axeOpen.map(v => `${v.id} ×${v.nodes}`).join(', ') });
    if (a.htmlDir !== 'rtl') fails.push({ check: 'rtl', detail: `document direction is ${a.htmlDir}` });
    if (!a.fontFamilies.some(f => /^(bixy num|ravi)/i.test(f))) fails.push({ check: 'font', detail: `Ravi / Bixy Num is not the first font (found ${a.fontFamilies.slice(0, 3).join(' | ')})` });
  }
  // waivers approved by the designer turn a failing check into a pass
  const open = fails.filter(f => !waivers.some(w => job.id.includes(w.variant) && (w.check === '*' || w.check === f.check)));
  return { pass: open.length === 0, failures: open, waived: fails.length - open.length };
}

async function runJob(browser, job) {
  const res = { id: job.id, kind: job.kind, screen: job.screen, title: job.title, theme: job.theme, breakpoint: job.breakpoint };
  if (!job.route) { res.error = 'no route in qa/routes.json'; return { ...res, ...judge(job, res) }; }
  const ctx = await browser.newContext({ viewport: job.viewport, deviceScaleFactor: 1, colorScheme: job.theme, hasTouch: job.breakpoint === 'mobile', isMobile: false, locale: 'fa-IR', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('pageerror', e => consoleErrors.push(e.message.slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  try {
    let url = /^https?:/.test(job.route) ? job.route : cfg.baseUrl.replace(/\/$/, '') + job.route;
    url = themeUrl(withQuery(url, cfg.fixtureQuery), job.theme);
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45000 });
    await applyTheme(page, job.theme);
    await page.addStyleTag({ content: FREEZE });
    if (job.setup) await page.evaluate(job.setup);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(cfg.waitAfterLoadMs);
    res.audit = await audit(page, job);
    const act = path.join(REPORT, 'actual', job.id + '.png');
    await page.screenshot({ path: act, fullPage: true });
    if (fs.existsSync(job.ref)) res.visual = compare(job.ref, act, path.join(REPORT, 'diff', job.id + '.png'));
    res.consoleErrors = consoleErrors.slice(0, 5);
  } catch (e) { res.error = String(e.message || e).slice(0, 300); }
  await ctx.close();
  return { ...res, ...judge(job, res) };
}

// ---------- run ----------
const browser = await chromium.launch(process.env.BIXY_CHROMIUM ? { executablePath: process.env.BIXY_CHROMIUM } : {});
const results = [];
let next = 0;
await Promise.all(Array.from({ length: Math.max(1, workers) }, async () => {
  while (next < todo.length) {
    const job = todo[next++];
    const r = await runJob(browser, job);
    results.push(r);
    process.stdout.write(`${r.pass ? 'PASS' : 'FAIL'}  ${job.id}${r.pass ? '' : '  -> ' + r.failures.map(f => f.check).join(', ')}\n`);
  }
}));
await browser.close();

// merge with previous results so partial runs keep the full picture
const merged = new Map(prev.map(r => [r.id, r]));
for (const r of results) merged.set(r.id, { ...r, checkedAt: new Date().toISOString() });
for (const id of [...merged.keys()]) if (!jobs.some(j => j.id === id)) merged.delete(id);
const all = jobs.map(j => merged.get(j.id) || { id: j.id, kind: j.kind, screen: j.screen, title: j.title, pass: false, failures: [{ check: 'not-run', detail: 'not checked yet' }] });
fs.writeFileSync(path.join(REPORT, 'results.json'), JSON.stringify(all, null, 1));

const passed = all.filter(r => r.pass).length;
const byCheck = {};
for (const r of all) for (const f of r.failures || []) byCheck[f.check] = (byCheck[f.check] || 0) + 1;
const summary = {
  generatedAt: new Date().toISOString(),
  total: all.length, passed, failed: all.length - passed,
  percent: +(passed / all.length * 100).toFixed(1),
  complete: passed === all.length,
  pages: { total: all.filter(r => r.kind === 'page').length, passed: all.filter(r => r.kind === 'page' && r.pass).length },
  components: { total: all.filter(r => r.kind === 'component').length, passed: all.filter(r => r.kind === 'component' && r.pass).length },
  failuresByCheck: byCheck,
  failing: all.filter(r => !r.pass).map(r => ({ id: r.id, failures: r.failures })),
};
fs.writeFileSync(path.join(REPORT, 'summary.json'), JSON.stringify(summary, null, 1));

const md = [`# BixyShop design QA`, '', `Run: ${summary.generatedAt}`, '',
  `**Match: ${summary.percent}%** (${passed}/${all.length})  pages ${summary.pages.passed}/${summary.pages.total}  components ${summary.components.passed}/${summary.components.total}`, '',
  summary.complete ? 'All variants pass. QA is complete.' : 'QA is NOT complete. Fix every row below, then run again.', '',
  '| Variant | Check | Detail |', '|---|---|---|',
  ...summary.failing.flatMap(r => r.failures.map(f => `| ${r.id} | ${f.check} | ${String(f.detail).replace(/\|/g, '\\|')} |`))].join('\n');
fs.writeFileSync(path.join(REPORT, 'summary.md'), md + '\n');
console.log(`\nMatch ${summary.percent}%  (${passed}/${all.length})  report: qa/report/summary.md`);
process.exit(summary.complete ? 0 : 1);
