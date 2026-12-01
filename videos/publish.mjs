// Copies the rendered user-guide videos (out/*.mp4) to the download site (docs/video/), makes a poster frame for each,
// and rewrites section 15 of docs/guide.md and docs/guide.html to show them. Run after `npx remotion render`:
//   node publish.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const VIDEOS = [
  [1, 'v01-tour', 'A tour of the app', 'The menus, the toolbar, the pages on the rail and Find anything, on the example project.'],
  [2, 'v02-first-borehole', 'Your first borehole', 'New borehole, its drilling details, the date, and placing it with coordinates and elevation.'],
  [3, 'v03-soil', 'Logging soil fast', 'Typing whole layers, CSSC and field codes, the step buttons, Same as layer above, Part of the unit above, editing on the log.'],
  [4, 'v04-samples', 'Samples, SPT and tests', 'Samples with blow counts and N, field and lab tests with VOC, and observations at depth.'],
  [5, 'v05-water', 'Water and wells', 'A groundwater reading, dry on completion, and a standpipe with its typical completion.'],
  [6, null, 'Check, review and issue', 'The checker, comments, issue, revise, history'],
  [7, 'v07-printing', 'Printing logs', 'Log columns, the page layout, PDF preview, and the PDF and report commands.'],
  [8, null, 'Working as a team', 'Sending files, Add boreholes from another file'],
  [9, null, 'Lab results', 'Importing results, matching, the Lab page'],
  [10, null, 'The map and imagery', 'Contents, basemaps, Find satellite imagery, Enhance imagery, oilfield layers'],
  [11, null, 'The drilling plan', 'Find a place, well centre, questions, make the plan, locates'],
  [12, null, 'Toolbox basics', 'Running a tool, outputs, history, add-ons'],
  [13, 'v13-section', 'Cross-sections and plumes', 'The section line, measured against interpreted, and how each interpolation method fills the gaps: model-guided, data only, kriging, inverse distance, natural neighbour, indicator kriging and automatic.'],
  [14, 'v14-model', 'The groundwater model', 'MODFLOW 6 from the logs: set-up, calibration and how to judge the fit, a what-if on recharge, transport, the plume on the section and in 3D.'],
  [15, 'v15-outputs', 'Outputs for the report', 'Pages that fill themselves, editable figures, renaming and adding pages, templates, and one PDF for the appendix.'],
];

const FFDIR = 'node_modules/@remotion/compositor-darwin-arm64', env = { ...process.env, DYLD_LIBRARY_PATH: FFDIR };
const seconds = f => +execFileSync(`${FFDIR}/ffprobe`, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { env }).toString();
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

mkdirSync('../docs/video', { recursive: true });
const made = VIDEOS.filter(v => v[1] && existsSync(`out/${v[1]}.mp4`)).map(([n, id, title, shows]) => {
  copyFileSync(`out/${id}.mp4`, `../docs/video/${id}.mp4`);
  execFileSync(`${FFDIR}/ffmpeg`, ['-loglevel', 'error', '-y', '-ss', '2.2', '-i', `out/${id}.mp4`, '-frames:v', '1', '-vf', 'scale=1280:-2', '-q:v', '4', `../docs/video/${id}.jpg`], { env });
  return { n, id, title, shows, len: mmss(seconds(`out/${id}.mp4`)) };
});
const todo = VIDEOS.filter(v => !made.some(m => m.n === v[0]));

const intro = 'Short videos of the real app, each narrated, recorded on the fictional oil lease example (**Tools › Load example**) so no client data appears. They are made from scripts in the `videos` folder of the source code, so they can be made again when the app changes.';
const md = ['## 15. Video walkthroughs', '', intro, '',
  ...made.flatMap(v => [`### 15.${v.n} ${v.title}`, '', `<video controls preload="none" poster="video/${v.id}.jpg" src="video/${v.id}.mp4"></video>`, '', `${v.len}. ${v.shows}`, '']),
  '### Still to come', '', '| # | Video | Shows |', '| --- | --- | --- |', ...todo.map(v => `| ${v[0]} | ${v[2]} | ${v[3]} |`), ''].join('\n');

const slug = v => `15-${v.n}-${v.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const strong = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
const html = [`<h2 id="15-video-walkthroughs">15. Video walkthroughs</h2>`, `<p>${strong(intro)}</p>`,
  ...made.map(v => `<h3 id="${slug(v)}">15.${v.n} ${esc(v.title)}</h3>\n<figure class="vid"><video controls preload="none" poster="video/${v.id}.jpg" src="video/${v.id}.mp4"></video><figcaption>${v.len} · ${esc(v.shows)}</figcaption></figure>`),
  `<h3 id="still-to-come">Still to come</h3>`,
  `<div class="tw"><table><thead><tr><th>#</th><th>Video</th><th>Shows</th></tr></thead><tbody>${todo.map(v => `<tr><td>${v[0]}</td><td>${esc(v[2])}</td><td>${esc(v[3])}</td></tr>`).join('')}</tbody></table></div>`].join('\n');

// guide.md: section 15 runs to the end of the file
let m = readFileSync('../docs/guide.md', 'utf8'); m = m.slice(0, m.indexOf('## 15. Video walkthroughs')) + md; writeFileSync('../docs/guide.md', m);

// guide.html: section 15 runs to the back-to-top link; its contents entries are rewritten too
let h = readFileSync('../docs/guide.html', 'utf8');
const a = h.indexOf('<h2 id="15-video-walkthroughs">'), b = h.indexOf('<a class="back" href="#top">');
h = h.slice(0, a) + html + '\n' + h.slice(b);
const t0 = h.indexOf('<a class="l2" href="#15-video-walkthroughs">'), t1 = h.indexOf('</nav>', t0);
h = h.slice(0, t0) + `<a class="l2" href="#15-video-walkthroughs">15. Video walkthroughs</a>` + made.map(v => `<a class="l3" href="#${slug(v)}">15.${v.n} ${esc(v.title)}</a>`).join('') + `<a class="l3" href="#still-to-come">Still to come</a>` + h.slice(t1);
if (!h.includes('.vid video')) h = h.replace('.back {', '.vid { margin: 6px 0 22px; } .vid video { display: block; width: 100%; aspect-ratio: 16 / 9; background: var(--ink); border: 1.5px solid var(--rule); } .vid figcaption { font-size: 14px; color: var(--muted); margin-top: 6px; }\n.back {');
writeFileSync('../docs/guide.html', h);
console.log(made.map(v => `${v.id} ${v.len}`).join('\n'));
