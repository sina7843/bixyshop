#!/usr/bin/env node
// Installs the BixyShop Claude Code helpers into the app repo that contains bixy-design/.
//   node bixy-design/tools/install-claude.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const design = path.resolve(here, '..');
const repo = path.resolve(design, '..');
const dotClaude = path.join(repo, '.claude');
const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) {
    const s = path.join(from, f), d = path.join(to, f);
    if (fs.statSync(s).isDirectory()) copyDir(s, d); else { fs.copyFileSync(s, d); console.log('  +', path.relative(repo, d)); }
  }
};
console.log('Installing BixyShop design helpers into', repo);
for (const sub of ['commands', 'agents', 'hooks']) copyDir(path.join(design, 'claude', sub), path.join(dotClaude, sub));

// settings.json: add the Stop hook once, keep everything else
const settingsFile = path.join(dotClaude, 'settings.json');
const settings = fs.existsSync(settingsFile) ? JSON.parse(fs.readFileSync(settingsFile, 'utf8')) : {};
settings.hooks = settings.hooks || {};
settings.hooks.Stop = settings.hooks.Stop || [];
const cmd = 'node "$CLAUDE_PROJECT_DIR/.claude/hooks/bixy-qa-gate.mjs"';
if (!JSON.stringify(settings.hooks.Stop).includes('bixy-qa-gate')) settings.hooks.Stop.push({ hooks: [{ type: 'command', command: cmd, timeout: 30 }] });
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');
console.log('  ~ .claude/settings.json (Stop hook: bixy-qa-gate, inactive until a QA session starts)');

// root CLAUDE.md imports the design rules
const rootMd = path.join(repo, 'CLAUDE.md');
const line = '@bixy-design/CLAUDE.md';
const cur = fs.existsSync(rootMd) ? fs.readFileSync(rootMd, 'utf8') : '';
if (!cur.includes(line)) { fs.writeFileSync(rootMd, (cur ? cur.trimEnd() + '\n\n' : '') + '## Design\n\n' + line + '\n'); console.log('  ~ CLAUDE.md (imports bixy-design/CLAUDE.md)'); }

// QA dependencies
console.log('\nNext: npm --prefix bixy-design/qa install && npx --prefix bixy-design/qa playwright install chromium');
