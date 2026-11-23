import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
for (const rel of ['Requirements.md','IMPLEMENTATION_DECISIONS.md','CLAUDE.md','PROJECT_STATUS.md','IMPLEMENTATION_STATUS.md','DECISIONS.md','REQUIREMENTS_TRACEABILITY.md','.claude/settings.json','prompts/prompt-manifest.json','prompts/requirements-traceability.json','tools/Copy-BixyPrompt.ps1','README_START_HERE_FA.md']) {
 assert.ok(fs.existsSync(path.join(root,rel)), `Missing ${rel}`);
}
assert.match(read('Requirements.md'), /^# BixyShop/m);
assert.match(read('Requirements.md'), /## 13\. Acceptance criteria/);
const manifest = JSON.parse(read('prompts/prompt-manifest.json'));
assert.equal(manifest.project, 'BixyShop');
assert.equal(manifest.stages.length, 7);
const files = fs.readdirSync(path.join(root,'prompts')).filter(x => /^0[1-7]-.*\.md$/.test(x)).sort();
assert.equal(files.length,7);
for (let i=1;i<=7;i++) {
  const stage = manifest.stages[i-1];
  const id = `BIXY-0${i}`;
  assert.equal(stage.id,id);
  assert.deepEqual(stage.dependsOn,i===1?[]:[`BIXY-0${i-1}`]);
  assert.ok(files[i-1].startsWith(`0${i}-`));
  assert.equal(path.basename(stage.file),files[i-1]);
  const text=read(stage.file);
  assert.match(text,new RegExp(id));
  assert.match(text,/```text\r?\n[\s\S]{400,}?\r?\n```/);
  assert.match(read('PROJECT_STATUS.md'), new RegExp(`^- \\[ \\] ${id}$`,'m'));
}
const settings=JSON.parse(read('.claude/settings.json'));
assert.ok(!('defaultMode' in settings.permissions) || settings.permissions.defaultMode!=='bypassPermissions');
assert.ok(settings.hooks.PreToolUse.length >= 2);
for(const rel of ['CLAUDE.md','IMPLEMENTATION_DECISIONS.md','PROJECT_STATUS.md']) {
 assert.doesNotMatch(read(rel),/Dragon Coin|DRAGON-0|tournaments?|MongoDB 8/i, `Unrelated source in ${rel}`);
}
const keys=Object.keys(JSON.parse(read('prompts/requirements-traceability.json')).mappings);
assert.equal(keys.length,14);
console.log('BixyShop package validation PASSED: seven sequential copyable prompts, PRD, tracking, and safety settings.');
