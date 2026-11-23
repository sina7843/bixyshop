// Creates qa/routes.json from pages/pages.json (routeSuggestion + sample params).
// Existing entries are kept, so edit routes.json by hand after the first run.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const QA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pages = JSON.parse(fs.readFileSync(path.join(QA, '..', 'pages', 'pages.json'), 'utf8')).screens;
const file = path.join(QA, 'routes.json');
const routes = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const SAMPLE = { ':gameSlug': 'pubg-mobile', ':orderId': '1042', ':articleSlug': 'sample-article', ':ticketId': '2381' };
let added = 0;
for (const s of pages) for (const v of s.variants) {
  if (routes[v.id]) continue;
  let r = s.routeSuggestion;
  for (const [k, val] of Object.entries(SAMPLE)) r = r.replace(k, val);
  if (r.includes('(')) r = '/admin/rates?as=limited-staff';
  routes[v.id] = r; added++;
}
fs.writeFileSync(file, JSON.stringify(routes, null, 1));
console.log(`routes.json: ${Object.keys(routes).length} entries (${added} new). Check every route against your router.`);
