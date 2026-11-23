#!/usr/bin/env node
// Stop hook for BixyShop design QA.
// While bixy-design/qa/.qa-session.json exists, Claude may not stop until the
// QA report for the session scope is at 100%. A loop limit (maxLoops) hands the
// remaining items to a human instead of looping forever.
import fs from 'node:fs';
import path from 'node:path';

const dir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const qa = path.join(dir, 'bixy-design', 'qa');
const sessionFile = path.join(qa, '.qa-session.json');
if (!fs.existsSync(sessionFile)) process.exit(0);

let input = '';
try { input = fs.readFileSync(0, 'utf8'); } catch {}
const session = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
const summaryFile = path.join(qa, 'report', 'summary.json');
const out = o => { process.stdout.write(JSON.stringify(o)); process.exit(0); };
const block = reason => out({ decision: 'block', reason });

const scope = session.scope && session.scope !== 'all' ? session.scope.split(',').map(s => s.trim()) : null;
const inScope = id => !scope || scope.some(s => id.includes(s));

if (!fs.existsSync(summaryFile)) block('Design QA session is open but there is no report yet. Run: npm --prefix bixy-design/qa run qa' + (scope ? ` -- --only ${scope.join(',')}` : ''));
const summary = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
if (new Date(summary.generatedAt) < new Date(session.startedAt)) block('The QA report is older than this QA session. Run the QA again before stopping: npm --prefix bixy-design/qa run qa');

const results = JSON.parse(fs.readFileSync(path.join(qa, 'report', 'results.json'), 'utf8')).filter(r => inScope(r.id));
const failing = results.filter(r => !r.pass);
const pct = results.length ? (100 * (results.length - failing.length) / results.length).toFixed(1) : '0';

if (!failing.length && results.length) {
  fs.rmSync(sessionFile, { force: true });
  out({ systemMessage: `Design QA complete: ${results.length}/${results.length} variants match (100%).` });
}

session.loops = (session.loops || 0) + 1;
const max = session.maxLoops || 40;
if (session.loops > max) {
  const lines = failing.map(r => `- ${r.id}: ${(r.failures || []).map(f => `${f.check}: ${f.detail}`).join(' / ')}`);
  fs.writeFileSync(path.join(qa, 'report', 'ESCALATION.md'), `# Design QA needs a human\n\nStopped after ${max} rounds at ${pct}%.\n\n${lines.join('\n')}\n`);
  fs.rmSync(sessionFile, { force: true });
  out({ systemMessage: `Design QA stopped at ${pct}% after ${max} rounds. Remaining items are in bixy-design/qa/report/ESCALATION.md for the team and designer.` });
}
fs.writeFileSync(sessionFile, JSON.stringify(session, null, 1));
const list = failing.slice(0, 12).map(r => `- ${r.id}: ${(r.failures || []).map(f => f.check).join(', ')}`).join('\n');
block(`Design QA is at ${pct}% (${failing.length} variant(s) still failing, round ${session.loops}/${max}). Do not stop. Fix the next failing variant, re-run it with \`npm --prefix bixy-design/qa run qa:one -- <id>\`, and run the full QA before finishing.\n${list}${failing.length > 12 ? `\n...and ${failing.length - 12} more in bixy-design/qa/report/summary.md` : ''}`);
