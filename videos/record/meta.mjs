// Writes public/meta/<id>.json for every script: title, subtitle, recap and the next video, which the title and end
// cards read. Needs no recording, so the cards can change without recording again. Run: node record/meta.mjs
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), OUT = resolve(HERE, '../public/meta');
// the order the videos are watched in; "next" on each end card follows it
export const ORDER = ['v01-tour', 'v02-first-borehole', 'v03-soil', 'v04-samples', 'v05-water', 'v07-printing', 'v13-section', 'v14-model', 'v15-outputs'];
mkdirSync(OUT, { recursive: true });
const ids = readdirSync(resolve(HERE, 'scripts')).filter(f => /^v\d/.test(f)).map(f => f.replace(/\.mjs$/, ''));
const scripts = Object.fromEntries(await Promise.all(ids.map(async id => [id, (await import(pathToFileURL(resolve(HERE, 'scripts', id + '.mjs')).href)).default])));
for (const id of ids) {
  const s = scripts[id], i = ORDER.indexOf(id), nx = i >= 0 ? ORDER[i + 1] : null;
  writeFileSync(`${OUT}/${id}.json`, JSON.stringify({ title: s.title, subtitle: s.subtitle || '', recap: s.recap || [], next: nx ? scripts[nx]?.title || '' : '' }, null, 1));
}
console.log('meta for', ids.join(', '));
