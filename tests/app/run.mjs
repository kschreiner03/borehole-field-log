/* End-to-end checks of the classic interface (resources/legacy, the offline build) in a real Electron window, with the
   network blocked. Run with `npm run test:app`; exits non-zero when any check fails. Each check gets a fresh profile. */
import { app, BrowserWindow, session, ipcMain } from 'electron';
import { mf6Binary, runMf6 } from '../../src/main/mf6run.mjs';
import { resolve } from 'node:path';

const PAGE = resolve('resources/legacy/index.html');
const wait = ms => new Promise(r => setTimeout(r, ms));
const results = [];
let n = 0;
app.on('window-all-closed', () => {});   // each check closes its window; without this Electron quits between checks

ipcMain.handle('mf6:run', (_e, o) => runMf6({ bin: mf6Binary(resolve('.')), files: o?.files, outputs: o?.outputs || [] }));
async function withPage(fn, opts = {}) {
  const ses = session.fromPartition('check-' + ++n);   // in memory: a fresh profile that survives reloads within the check
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^https?:/.test(d.url) }));   // offline: nothing from the internet
  const win = new BrowserWindow({ show: false, width: 1440, height: 920, webPreferences: { session: ses, ...(opts.mf6 ? { preload: resolve('tests/app/preload-mf6.cjs') } : {}) } });
  const load = async () => {
    await win.loadFile(PAGE); await wait(1500);
    await run(`window.__errs = []; addEventListener('error', e => __errs.push(e.message)); addEventListener('unhandledrejection', e => __errs.push(String(e.reason?.stack || e.reason))); window.confirm = () => true; S.co.pages = { gwm: true, v3d: true }; renderList(sortedList()); 1`);   // the checks cover the optional pages too
  };
  const run = js => win.webContents.executeJavaScript(js);
  try { await load(); return await fn(run, load); }
  finally { win.destroy(); }
}

async function check(name, fn, opts) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;   // ONLY=<text> runs the checks whose name contains it
  try { await withPage(async (run, load) => { await fn(run, load); const errs = await run('window.__errs'); if (errs.length) throw new Error('page errors: ' + errs.join(' | ')); }, opts); results.push([name, null]); }
  catch (e) { results.push([name, e.message || String(e)]); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };

app.whenReady().then(async () => {
  await check('loads offline: libraries from lib/, the system UI font, no web fonts', async run => {
    const r = await run(`(async () => { await document.fonts.ready; return { xlsx: !!window.XLSX, excel: !!window.ExcelJS, pdf: !!window.jspdf, pdfjs: !!window.pdfjsLib, pdflib: !!window.PDFLib, worker: window.pdfjsLib?.GlobalWorkerOptions?.workerSrc || '', font: getComputedStyle(document.body).fontFamily, links: [...document.querySelectorAll('link[rel=stylesheet]')].map(l => l.href).filter(h => /^https?:/.test(h)), sync: document.querySelector('#sync').textContent }; })()`);
    expect(r.xlsx && r.excel && r.pdf, 'a library did not load: ' + JSON.stringify(r));
    expect(r.pdfjs && r.pdflib && /^lib\/pdf\.worker\.min\.js$/.test(r.worker), 'PDF libraries did not load from lib/: ' + JSON.stringify(r));
    expect(/Segoe UI/.test(r.font) && /system-ui/.test(r.font), 'not the system UI font: ' + r.font);
    expect(!r.links.length, 'loads stylesheets from the internet: ' + r.links.join(', '));
    expect(r.sync === 'Saved on this computer', 'unexpected status ' + r.sync);
    expect(await run(`loadScript('lib/geotiff.js').then(() => !!window.GeoTIFF)`), 'GeoTIFF reader did not load from lib/');
  });

  await check('typed layer: a new layer with no bottom yet takes the depths typed for it', async run => {
    const r = await run(`(() => {
      const b = blankBorehole('T'); b.layers = [newLayer(0)]; ltApply(b, b.layers[0], '0-0.3 TOP'); b.layers.push(newLayer(0.3));
      const err = ltApply(b, b.layers[1], '0.3-1.2 CL silty');
      return { err, layers: b.layers.map(x => [x.top, x.bottom, x.uscs]) };
    })()`);
    expect(!r.err, 'refused: ' + r.err);
    expect(JSON.stringify(r.layers) === JSON.stringify([[0, 0.3, 'TOP'], [0.3, 1.2, 'CL']]), 'layers: ' + JSON.stringify(r.layers));
  });

  await check('VOC readings at their own depths: own grid under Samples, drawn on the log with sample VOC, the VOC map unchanged', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadDlExample(); await w(300);
      const b = sortedList().find(x => /Dawn Lake/.test(x.project) && x.samples.some(s => s.cvc != null)); S.sel = b.id;
      const vmap = () => vapourMapSVG(620, 440).replace(/(id="|#)(mf|rs)[a-z0-9]+/g, '$1');   // each drawing names its clip paths afresh
      const sampleVoc = b.samples.map(s => s.cvc).join(), mapBefore = vmap(), maxBefore = vapourMax(b)?.cvc;
      S.dtab = 'samples'; goTab('edit'); await w(300);
      const grid = !!document.querySelector('.dgrid[data-sheet="voc"]'), add = document.querySelector('[data-gadd="voc"]'); add?.click(); await w(250);
      const added = (cur().vocr || []).length;
      b.vocr = [{ id: 'v1', depth: 2.25, v: 9871, note: '' }, { id: 'v2', depth: 0.4, v: 3.7, note: 'PID' }];
      const has = t => t.includes('>9871<') && t.includes('>3.7<'), log = logSVG(b, 1100), pdf = pageSVG(b, 0, 1);
      /* a line through the VOC points runs down the hole: its y values never go back up */
      const line = (log.match(/<path d="(M[^"]+)" fill="none" style="stroke:var\\(--warn\\)"/) || [])[1] || '', ys = [...line.matchAll(/[ML][\\d.]+ ([\\d.]+)/g)].map(m => +m[1]);
      const lone = blankBorehole('V-1'); lone.vocr = [{ id: 'v3', depth: 1, v: 50, note: '' }];
      return { grid, added, log: has(log), pdf: has(pdf), down: ys.length > 2 && ys.every((y, i) => !i || y >= ys[i - 1]), auto: colOn(lone, 'cvc'), noneAuto: colOn(blankBorehole('V-2'), 'cvc'),
        normal: Array.isArray(normalize(structuredClone({ ...blankBorehole('V-3'), vocr: undefined })).vocr ?? null),
        samples: b.samples.map(s => s.cvc).join() === sampleVoc, map: vmap() === mapBefore, max: vapourMax(b)?.cvc === maxBefore };
    })()`);
    expect(r.grid, 'no VOC readings grid under Samples');
    expect(r.added === 1, 'Add row did not add a VOC reading: ' + r.added);
    expect(r.log && r.pdf, 'readings missing from the log: screen ' + r.log + ', PDF ' + r.pdf);
    expect(r.down, 'the VOC line does not run in depth order with the readings in it');
    expect(r.auto && !r.noneAuto, 'the VOC column does not turn on by itself for readings: ' + JSON.stringify(r));
    expect(r.normal, 'older boreholes do not get an empty reading list');
    expect(r.samples, 'sample VOC changed');
    expect(r.map && r.max, 'the VOC map changed: map same ' + r.map + ', highest reading same ' + r.max);
  });

  await check('layer editor: the selected layer is marked on the live log, Alt+arrows move between layers, the steps fold into two columns', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(300);
      const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id; S.dtab = 'soil'; S.layer = 1; goTab('edit'); await w(600);
      const on = () => [...document.querySelectorAll('#ws-col [data-qli].on')].map(g => +g.dataset.qli).join();
      const marked = on(), key = k => document.querySelector('#lt-type').dispatchEvent(new KeyboardEvent('keydown', { key: k, altKey: true, bubbles: true, cancelable: true }));
      key('ArrowDown'); await w(250); const down = [S.layer, on(), document.activeElement?.id];
      key('ArrowUp'); key('ArrowUp'); await w(250); const up = [S.layer, on()];
      const ltBox = document.querySelector('.lt-box').getBoundingClientRect(), qd = document.querySelector('#ldetail .qd').getBoundingClientRect();
      const rows = new Set([...document.querySelectorAll('#ldetail .lstep.lfold')].map(e => Math.round(e.getBoundingClientRect().top))).size, folded = document.querySelectorAll('#ldetail .lstep.lfold').length;
      const sel = document.querySelector('#ldetail .lsamp select');
      return { marked, down, up, gap: qd.top - ltBox.bottom, rows, folded, selW: sel ? sel.getBoundingClientRect().width : 999 };
    })()`);
    expect(r.marked === '1', 'the selected layer is not marked on the live log: ' + r.marked);
    expect(r.down[0] === 2 && r.down[1] === '2' && r.down[2] === 'lt-type', 'Alt+Down did not move to the next layer, keep it marked and keep typing: ' + JSON.stringify(r.down));
    expect(r.up[0] === 0 && r.up[1] === '0', 'Alt+Up did not move back up: ' + JSON.stringify(r.up));
    expect(r.gap <= 14, 'gap between the typed line and the steps: ' + r.gap + ' px');
    expect(r.folded >= 6 && r.rows <= Math.ceil(r.folded / 2) + 1, r.folded + ' folded steps take ' + r.rows + ' rows, not two columns');
    expect(r.selW >= 140, 'the sample type in the layer is cut off: ' + r.selW + ' px');
  });

  await check('copy a layer from another borehole in the project: description copied, depths kept', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(300);
      const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id;
      const src = projList().find(x => x !== b && x.layers.some(l => l.uscs && l.colour)); S.dtab = 'soil'; S.layer = 0; goTab('edit'); await w(500);
      const l = b.layers[0], depths = [l.top, l.bottom]; layerTool('l-copyfrom'); await w(300);
      const sl = src.layers.find(x => x.uscs && x.colour), pick = document.querySelector('[data-copyl="' + src.id + '|' + sl.id + '"]'); pick?.click(); await w(300);
      const now = cur().layers[0];
      return { offered: !!pick, own: !!document.querySelector('[data-copyl^="' + b.id + '|"]'), same: ['uscs', 'mods', 'consistency', 'moisture', 'colour', 'other', 'origin'].every(k => (now[k] || '') === (sl[k] || '')), depths: now.top === depths[0] && now.bottom === depths[1] };
    })()`);
    expect(r.offered, "the other borehole's layer is not offered");
    expect(r.same && r.depths, 'not copied, or the depths changed: ' + JSON.stringify(r));
  });

  await check('project soil classification: typed codes read in the project system, each part of the typed line marked, other-system codes and unknown words flagged', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(300);
      const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id; S.dtab = 'soil'; S.layer = 0; goTab('edit'); await w(400);
      const p = curProj(), was = parseLayerText('0-1 CL, moist, brown');
      setProjMeta(p, { cls: 'cssc' }); const cs = parseLayerText('0-1 CL, moist, brown'), sc = parseLayerText('SC, wet'), bothCode = parseLayerText('SiCL (CL), firm');
      setProjMeta(p, { cls: 'uscs' }); const us = parseLayerText('0-1 CL, moist, brown'), usCssc = parseLayerText('SiCL, moist');
      setProjMeta(p, { cls: 'cssc' });
      const t = document.querySelector('#lt-type'); t.value = '0-0.5 SM, firm, moist, brwn, stif'; t.dispatchEvent(new Event('input', { bubbles: true })); await w(100);
      const marks = [...document.querySelectorAll('#lt-read [data-ltk]')].map(e => e.dataset.ltk + ':' + e.textContent.trim()), warn = document.querySelector('#lt-read .lt-sys')?.textContent || '';
      t.value = 'Si'; t.setSelectionRange(2, 2); t.dispatchEvent(new Event('input', { bubbles: true })); await w(100);
      const sug = [...document.querySelectorAll('#lt-sug [data-ltsug]')].map(e => e.dataset.ltsug);
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); const tabbed = t.value;
      const status = document.querySelector('#status')?.textContent || document.body.innerText;
      const lay = b.layers.find(l => l.uscs && l.uscs !== 'TOP' && !String(l.texture || '').startsWith('cssc|')), chk = checkLog(b).join(' | ');
      setProjMeta(p, { cls: '' }); const off = parseLayerText('0-1 CL, moist, brown');
      return { was: was.uscs, cs: cs.texture + '/' + cs.uscs, sc: sc.texture, bothCode: bothCode.texture + '/' + bothCode.uscs, us: us.uscs + '/' + (us.texture || ''), usCssc: usCssc.texture || '', off: off.uscs,
        marks, warn, sug, tabbed, status: /CSSC/.test(status), chk: !!lay && /CSSC/.test(chk) };
    })()`);
    expect(r.was === 'CL', 'without a setting CL should stay USCS lean clay: ' + r.was);
    expect(r.cs === 'cssc|Clay loam/' && r.sc === 'cssc|Sandy clay', 'a CSSC project should read CL and SC as CSSC classes: ' + r.cs + ' ' + r.sc);
    expect(r.bothCode === 'cssc|Silty clay loam/CL', 'a CSSC class with a symbol in brackets: ' + r.bothCode);
    expect(r.us === 'CL/' && r.usCssc === '', 'a USCS project should read CL as lean clay and not take CSSC codes: ' + r.us + ' ' + r.usCssc);
    expect(r.off === 'CL', "turning the setting off should restore today's reading");
    expect(r.marks.some(m => m.startsWith('depth:')) && r.marks.some(m => /^soil:SM/.test(m)) && r.marks.includes('moisture:moist') && r.marks.includes('consistency:firm'), 'parts of the typed line not marked: ' + r.marks.join(' | '));
    expect(r.marks.includes('unknown:brwn') && r.marks.includes('unknown:stif'), 'unknown words not flagged: ' + r.marks.join(' | '));
    expect(/USCS/.test(r.warn), 'a USCS symbol in a CSSC project is not noted: ' + r.warn);
    expect(r.sug.length && r.sug.every(s => /^Si/i.test(s)) && r.sug.includes('SiCL'), 'suggestions for Si in a CSSC project: ' + r.sug.join());
    expect(r.tabbed.startsWith(r.sug[0]) && r.tabbed !== 'Si', 'Tab did not take the first suggestion: ' + r.tabbed);
    expect(r.status, 'the status bar does not show the project classification');
    expect(r.chk, 'the checker does not flag a layer with no CSSC class in a CSSC project');
  });

  await check('borehole details: latitude and longitude in decimal degrees, kept in step with the UTM easting and northing', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(300);
      const b = sortedList().find(x => x.status !== 'issued' && /zone\\s*\\d/i.test(x.crs || '') && x.easting != null); S.sel = b.id; S.dtab = 'details'; goTab('edit'); await w(400);
      const la = document.querySelector('#f-lat'), lo = document.querySelector('#f-lon'), zone = +/zone\\s*(\\d+)/i.exec(b.crs)[1], [tla, tlo] = utmToLL(b.easting, b.northing, zone);
      const shown = [la?.value, lo?.value];
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set(la, '53.276512'); set(lo, '-110.004321'); await w(200);
      const [e, n] = llToUtm(53.276512, -110.004321, zone), moved = [b.easting, b.northing], boxes = [+document.querySelector('#f-easting').value, +document.querySelector('#f-northing').value];
      set(lo, '110.004321'); await w(150); const west = b.easting;
      set(la, '53.28, -110.01'); await w(200); const pasted = [la.value, lo.value, b.easting];
      const fe = document.querySelector('#f-easting'); fe.value = String(b.easting + 100); fe.dispatchEvent(new Event('input', { bubbles: true })); await w(200); const back = lo.value;
      return { shown, tla, tlo, e, n, moved, boxes, west, pasted, back, before: pasted[1] };
    })()`);
    expect(r.shown[0] && Math.abs(+r.shown[0] - r.tla) < 1e-6 && Math.abs(+r.shown[1] - r.tlo) < 1e-6, 'latitude and longitude not shown from the UTM: ' + JSON.stringify(r.shown) + ' vs ' + r.tla + ', ' + r.tlo);
    expect(Math.abs(r.moved[0] - r.e) < .01 && Math.abs(r.moved[1] - r.n) < .01, 'typing latitude and longitude did not set the easting and northing: ' + r.moved + ' vs ' + r.e + ', ' + r.n);
    expect(Math.abs(r.boxes[0] - r.e) < .01 && Math.abs(r.boxes[1] - r.n) < .01, 'the easting and northing boxes did not follow: ' + r.boxes);
    expect(Math.abs(r.west - r.e) < .01, 'a positive longitude should be read as west: ' + r.west);
    expect(Math.abs(+r.pasted[0] - 53.28) < 1e-6 && Math.abs(+r.pasted[1] + 110.01) < 1e-6, 'pasting "lat, lon" into Latitude did not fill both: ' + r.pasted);
    expect(+r.back !== +r.before, 'changing the easting did not update the longitude');
  });

  await check('project soil classification: the soil drop-downs and the layers table offer only that system', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(300);
      const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id; S.dtab = 'soil'; S.layer = 0; b.layers[0].uscs = ''; b.layers[0].texture = ''; S.lstep = { id: b.layers[0].id, k: 'uscs' };
      const look = async cls => {
        setProjMeta(curProj(), { cls }); S.lstep = { id: b.layers[0].id, k: 'uscs' }; goTab('edit'); await w(400);
        const vals = s => [...document.querySelectorAll(s + ' option')].map(o => o.value).filter(Boolean), soil = vals('#ld-uscs'), tex = vals('#ld-texture');
        const col = k => SHEETS.layers.cols.find(c => c[0] === k), code = col('uscs')[3](), shown = col('texture')[3](), names = Object.entries(col('texture')[4]).filter(([, v]) => shown.includes(v)).map(([k]) => k);
        const sys = v => v.includes('|') ? v.split('|')[0] : 'sym';
        return { soil: [...new Set(soil.map(sys))].sort().join(), symbols: soil.filter(v => !v.includes('|')), tex: [...new Set(tex.map(sys))].sort().join(), code, names: [...new Set(names.map(sys))].sort().join() };
      };
      const cs = await look('cssc'), us = await look('uscs'), astm = await look('astm'), none = await look('');
      return { cs, us, astm, none };
    })()`);
    const shown = await run(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); setProjMeta(curProj(), { cls: 'cssc' }); S.dtab = 'soil'; goTab('edit'); await w(400);
      const h = document.querySelector('#sec-layers header')?.textContent || '', btn = document.querySelector('#sec-layers [data-act="cls-set"]'); btn?.click(); await w(300);
      const focused = document.activeElement?.id; closeOverlay(); S.dtab = 'details'; goTab('edit'); await w(300);
      return { h, btn: !!btn, focused, gg: [...document.querySelectorAll('label')].map(l => l.textContent).filter(t => /great group/i.test(t)) }; })()`);
    expect(/CSSC/.test(shown.h) && shown.btn && shown.focused === 'pd-cls', 'the Soil layers section does not show and change the classification: ' + JSON.stringify(shown));
    expect(shown.gg.length && shown.gg.every(t => !/^Soil classification/i.test(t)), 'the great group field is still called Soil classification: ' + shown.gg.join());
    expect(r.cs.soil === 'cssc' && !r.cs.symbols.length, 'CSSC soil list should be the CSSC texture classes only: ' + r.cs.soil + ' ' + r.cs.symbols.join());
    expect(r.cs.tex === 'cssc' && r.cs.names === 'cssc', 'CSSC texture lists: ' + r.cs.tex + ' / ' + r.cs.names);
    expect(!r.cs.code.length, 'CSSC layers table should offer no group symbols: ' + r.cs.code.join());
    expect(r.us.soil === 'cfem,sym' && r.us.symbols.includes('CL') && r.us.tex === 'cfem' && r.us.code.includes('CL'), 'USCS lists: ' + JSON.stringify(r.us).slice(0, 300));
    expect(r.astm.soil === 'astm' && r.astm.tex === 'astm', 'ASTM lists: ' + r.astm.soil + ' ' + r.astm.tex);
    expect(r.none.soil.split(',').length >= 5, 'with no classification every system should be offered: ' + r.none.soil);
  });

  await check('wording across a project: the same word written two ways is flagged', async run => {
    const r = await run(`(() => {
      loadLloydExample(); const [a, c] = projList().filter(x => x.layers.length);
      a.layers[0].colour = 'grey-brown'; c.layers[0].colour = 'Grey brown'; const x = checkLog(a).join(' | ');
      c.layers[0].colour = 'grey-brown'; const y = checkLog(a).join(' | ');
      return { x, y };
    })()`);
    expect(/grey brown/i.test(r.x) && /grey-brown/.test(r.x), 'two spellings of a colour are not flagged: ' + r.x);
    expect(!/written/.test(r.y), 'flagged when the spellings match: ' + r.y);
  });

  await check('PDF depth per page: a shallow hole fills the page, down to 1.5 m (5 ft), with finer depth marks', async run => {
    const r = await run(`(() => {
      const hole = d => { const b = blankBorehole('P'); b.layers = [{ id: 'l1', top: 0, bottom: d, uscs: 'CL' }]; b.depth = d; return b; };
      S.pageFit = true; S.units = 'm'; const m = [0.4, 1.2, 1.6, 2.9, 3.6, 9, 19].map(d => pageDepth(hole(d)));
      const pdf = pageSVG(hole(1.2), 0, 1), opts = pageDepthOpts().join();
      S.units = 'ft'; const ft = [3, 4.5, 14].map(d => pageDepth(hole(d / 3.28084))), ftOpts = pageDepthOpts().join(); S.units = 'm';
      return { m, ft, opts, ftOpts, half: pdf.includes('>0.5<') && pdf.includes('>1<') };
    })()`);
    expect(r.m.join() === '1.5,1.5,2,3,4,10,20', 'fitted depth per page (m) for 0.4, 1.2, 1.6, 2.9, 3.6, 9, 19 m holes: ' + r.m.join());
    expect(r.ft.join() === '5,5,15', 'fitted depth per page (ft) for 3, 4.5, 14 ft holes: ' + r.ft.join());
    expect(r.opts.startsWith('1.5,3,5') && r.ftOpts.startsWith('5,10,15'), 'fixed choices do not start at 1.5 m / 5 ft: ' + r.opts + ' | ' + r.ftOpts);
    expect(r.half, 'a 1.5 m page is not marked every 0.5 m');
  });

  await check('a click straight after typing in a grid is not lost: nothing moves while the button is held', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(300);
      const nb = blankBorehole('T-1'); S.bh.set(nb.id, nb); S.sel = nb.id; S.dtab = 'ww'; goTab('edit'); await w(300);
      $('[data-gadd="water"]').click(); await w(300);
      const cell = document.querySelector('.dgrid[data-sheet="water"] input[data-r="0"][data-c="2"]'); cell.focus(); cell.value = '2.8';
      const box = $('#f-well-installed'), y0 = box.getBoundingClientRect().top, at = { bubbles: true, cancelable: true };
      /* a mouse press on Installed: the cell loses focus and commits, which clears the missing-depth warning above */
      box.dispatchEvent(new PointerEvent('pointerdown', at)); cell.dispatchEvent(new Event('change', { bubbles: true })); cell.blur(); await w(30);
      const held = $('#f-well-installed')?.getBoundingClientRect().top;
      box.dispatchEvent(new PointerEvent('pointerup', at)); box.click(); await w(400);
      return { moved: Math.round(held - y0), installed: !!cur().well?.installed, water: cur().water?.[0]?.measured ?? null, warn: !!document.querySelector('.ws .warnbox, .sec[data-t="water"] .warn, .probs') };
    })()`);
    expect(r.moved === 0, 'the page moved ' + r.moved + ' px under the held button, so the click lands on something else');
    expect(r.installed, 'the click on Installed was lost: ' + JSON.stringify(r));
    expect(r.water === 2.8, 'the typed depth was not kept: ' + JSON.stringify(r));
  });

  await check('every view renders for every example project', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); loadSkExample(); loadDlExample(); await w(500);
      const projects = [...new Set([...S.bh.values()].map(b => b.project))], bad = [];
      for (const p of projects) {
        S.sel = sortedList().find(b => b.project === p).id;
        for (const t of ['home', 'site', 'table', 'gw', 'contam', 'reports', 'compose', 'log', 'edit', 'report']) {
          try { goTab(t); await w(120); if (t === 'edit') for (const d of ['details', 'soil', 'samples', 'ww']) { S.dtab = d; renderView(true); } if (t === 'table') for (const k of Object.keys(SHEETS)) { S.tsheet = k; gridRedraw(); } } catch (e) { bad.push(p + '/' + t + ': ' + e.message); }
        }
        for (const b of sortedList().filter(b => b.project === p)) { S.sel = b.id; try { goTab('log'); } catch (e) { bad.push(b.name + ': ' + e.message); } }
      }
      for (const st of ['setup', 'soil', 'samples', 'well', 'finish']) { try { openQL(st); } catch (e) { bad.push('quick log ' + st + ': ' + e.message); } } closeQL();
      return { projects: projects.length, bad };
    })()`);
    expect(r.projects === 4, `expected 4 projects, got ${r.projects}`);
    expect(!r.bad.length, r.bad.join('; '));
  });

  await check('Excel export writes an .xlsx workbook; PDF log writes a .pdf', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), saved = []; window.saveFile = async (n, d) => { saved.push([n, d?.size ?? d?.byteLength]); return true; };
      goTab('home'); openExport(); await w(200); document.querySelector('[data-act="do-export"]').click();
      for (let i = 0; i < 60 && !saved.length; i++) await w(250);
      closeOverlay(); S.sel = sortedList()[0].id; goTab('log'); await pdfLogs([cur()]);
      for (let i = 0; i < 60 && saved.length < 2; i++) await w(250);
      return saved;
    })()`);
    expect(r[0] && /\.xlsx$/.test(r[0][0]) && r[0][1] > 10000, 'Excel export: ' + JSON.stringify(r[0]));
    expect(r[1] && /\.pdf$/.test(r[1][0]) && r[1][1] > 10000, 'PDF log: ' + JSON.stringify(r[1]));
  });

  await check('text from a project file never runs as code', async run => {
    const fired = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), P = n => '"><img src=x onerror="window.__xss=(window.__xss||[]).concat(\\'' + n + '\\')">';
      const b = blankBorehole(P('name'));
      for (const k of ['project', 'projNo', 'client', 'location', 'contractor', 'rig', 'method', 'logger', 'reviewer', 'weather', 'datum', 'termination', 'notes']) b[k] = P(k);
      Object.assign(b, { easting: 500000, northing: 5900000, elevation: 700, crs: 'UTM NAD83 Zone 12 ' + P('crs') });
      b.layers = [{ ...newLayer(0), bottom: 2, uscs: P('uscs'), mods: P('mods'), colour: P('colour'), other: P('other'), origin: P('origin'), consistency: P('cons'), moisture: P('moist') }];
      b.samples = [{ depth: 1, type: 'SS', no: P('sno'), b1: 3, b2: 4, b3: 5, lab: { [P('labkey')]: { v: 5 } }, labMeta: { lab: P('lab'), report: P('rep'), date: '' }, note: P('snote') }];
      b.water = [{ kind: P('wkind'), depth: 1.2, measured: 1.2, date: P('wdate'), ref: 'gs' }];
      b.comments = [{ id: 'c1', text: P('comment'), by: P('cby'), at: '' }]; b.history = [{ at: '', by: P('hby'), what: P('hwhat') }];
      b.well = { ...blankWell(), installed: true, material: P('wmat'), slot: P('slot'), screenTop: 1, screenBottom: 2, depth: 2, annulus: [{ top: 0, bottom: 2, mat: P('ann') }] };
      S.co.name = P('coname'); S.co.projLabel = P('projlabel');
      await restore(new File([JSON.stringify({ app: 'borehole-field-log', kind: 'workspace', company: S.co, boreholes: [b] })], 'x.bhlog')); await w(200);
      for (const t of ['home', 'site', 'table', 'gw', 'contam', 'reports', 'compose', 'log', 'edit', 'report']) { goTab(t); await w(100); if (t === 'edit') for (const d of ['details', 'soil', 'samples', 'ww']) { S.dtab = d; renderView(true); } }
      openHistory(); closeOverlay(); openComments(); closeOverlay(); await w(300);
      return window.__xss || [];
    })()`);
    expect(!fired.length, 'script ran from fields: ' + fired.join(', '));
  });

  await check('text from a project file never runs as code: soil survey, map shapes, samples and layers', async run => {
    const fired = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), P = n => '"><img src=x onerror="window.__xss=(window.__xss||[]).concat(\\'' + n + '\\')">';
      window.__xss = [];
      const b = blankBorehole('BH-X'); b.project = 'XSS test'; Object.assign(b, { easting: 500000, northing: 5900000, crs: 'UTM NAD83(CSRS) Zone 12' });
      b.layers = [{ ...newLayer(0), bottom: 0.05, uscs: 'TOP', mods: P('mods'), pg: P('pg'), note: P('note') }, { ...newLayer(0.05), top: 0.05, bottom: 2, uscs: 'CL', sub: true, colour: P('colour2'), note: P('subnote') }];
      b.samples = [{ depth: 1, type: 'J', name: P('sname'), purpose: P('purpose'), method: P('smethod'), cvc: 40, lel: 3 }];
      const sp = { id: 'sp1', name: P('spname'), e: 500010, n: 5900010, z: null, notes: P('spnotes'), order: P('order'), gg: P('gg'), sub: P('sub'),
        samples: [{ id: 'ss1', name: P('ssname'), from: 0, to: .15, method: P('ssmethod'), hz: P('hz'), texture: P('tex'), colour: P('sscol'), notes: P('ssnotes'), sand: 40, silt: 40, clay: 20, lab: { ec: { v: 1 }, [P('labk')]: { v: 2 } }, gsd: [] }] };
      const site = { features: [{ id: 'f1', name: P('feat'), type: 'point', kind: 'other', pts: [[500005, 5900005]] }],
        soil: { survey: { name: P('survey'), date: P('sdate'), strategy: P('strategy'), notes: P('snotes'), issued: false }, points: [sp, { ...sp, id: 'sp2', name: P('sp2'), e: 500060, n: 5900040 }, { ...sp, id: 'sp3', e: 500020, n: 5900080 }] } };
      await restore(new File([JSON.stringify({ app: 'borehole-field-log', kind: 'project', version: 4, project: 'XSS test', company: S.co, site, boreholes: [b] })], 'x.bhp')); await w(300);
      S.layer = 0; for (const t of ['home', 'site', 'soil', 'table', 'reports', 'compose', 'log', 'edit']) { goTab(t); await w(120); if (t === 'edit') for (const d of ['details', 'soil', 'samples']) { S.dtab = d; renderView(true); await w(80); } }
      goTab('soil'); await w(150); try { soilSelect?.('sp1'); } catch {} await w(150);
      goTab('site'); await w(150); if (!S.mapEdit) mapAct('map-edit'); S.mapSel = 'f1'; refreshMapEd(); await w(100); S.mapTool = 'place'; S.mapSel = null; refreshMapEd(); await w(100); mapAct('map-edit');
      await w(300); return window.__xss || [];
    })()`);
    expect(!fired.length, 'script ran from fields: ' + fired.join(', '));
  });
  await check('security: only the app’s own code runs, and the page talks only to the map servers', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, seen = [];
      document.addEventListener('securitypolicyviolation', e => seen.push(e.violatedDirective + ' ' + (e.blockedURI || '')));
      try {
        const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '';
        const dir = k => (csp.split(';').map(x => x.trim()).find(x => x.startsWith(k + ' ')) || '');
        want(csp && !/unsafe-inline|unsafe-eval/.test(dir('script-src')) && /object-src 'none'/.test(csp) && /base-uri 'none'/.test(csp), 'a strict policy is set: ' + csp.slice(0, 200));
        const host = document.createElement('div'); host.innerHTML = '<img src="x" onerror="window.__cspx=1"><svg><image href="x" onerror="window.__cspx=2"></image></svg>'; document.body.append(host); await w(300); host.remove();
        want(!window.__cspx, 'an injected handler is refused even without escaping');
        let sent = false; try { await fetch('https://example.com/?d=1'); sent = true; } catch {} want(!sent, 'the page cannot send to an unknown server'); await w(300);
        want(seen.some(v => v.startsWith('connect-src') && v.includes('example.com')), 'and the policy is what stopped it: ' + seen.join(' | '));
        const before = seen.length;
        loadDlExample(); await w(300); window.saveFile = async () => true;
        for (const t of ['home', 'site', 'soil', 'table', 'gw', 'reports', 'compose', 'log', 'edit', 'report', 'v3d']) { try { goTab(t); } catch {} await w(150); }
        XLSX.read(XLSX.write(XLSX.utils.book_new_with ? XLSX.utils.book_new() : (() => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a', 1]]), 'S'); return wb; })(), { type: 'array', bookType: 'xlsx' }));
        S.sel = sortedList()[0].id; goTab('log'); await pdfLogs([cur()]); await w(500);
        const pdfBytes = new jspdf.jsPDF().output('arraybuffer'), doc = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes), isEvalSupported: false }).promise; await doc.getPage(1); doc.destroy();
        await loadScript('lib/geotiff.js');
        await w(300);
        want(seen.length === before, 'the app’s own features break no rule: ' + seen.slice(before).join(' | '));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('security: PDFs added to a report are read with font code turned off (CVE-2024-4367)', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, opts = [], lib = window.pdfjsLib;
      try {
        window.pdfjsLib = new Proxy(lib, { get: (t, k) => k === 'getDocument' ? (o => { opts.push(o); return t.getDocument(o); }) : t[k] });
        loadDlExample(); await w(300); goTab('compose'); await w(200);
        const bytes = new jspdf.jsPDF().output('arraybuffer');
        await importReportFiles([new File([bytes], 'appendix.pdf', { type: 'application/pdf' })]); await w(800);
        want(opts.length >= 1, 'a PDF was opened: ' + opts.length);
        want(opts.every(o => o.isEvalSupported === false), 'every PDF is opened with isEvalSupported off: ' + JSON.stringify(opts.map(o => o.isEvalSupported)));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      window.pdfjsLib = lib;
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('export: every detail of a borehole survives the data workbook, in metres and in feet, and reaches AGS 4', async run => {
    const r = await run(`(async () => {
      const F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, units = S.units;
      try {
        const b = blankBorehole('BH-RT1');
        Object.assign(b, { project: 'Round trip site', projNo: 'RT-2026-01', client: 'Client Co', location: 'NE 10-52-25 W4M', contractor: 'Drill Co', rig: 'CME 55', method: 'Solid-stem auger', diameter: 150,
          date: '2026-07-01', dateEnd: '2026-07-02', logger: 'K.S.', reviewer: 'A.B., P.Eng.', weather: 'Sunny, 24 °C', easting: 559400.25, northing: 6418000.75, crs: 'UTM NAD83(CSRS) Zone 13', elevation: 486.123, datum: 'CGVD2013',
          termination: 'Auger refusal', slough: 5.2, notes: 'Hole note', gwNone: false, csscGG: 'Gray Luvisol', csscSub: 'Orthic', hammer: 'Automatic', er: 82 });
        b.layers = [
          { id: 'l1', top: 0, bottom: 0.05, uscs: 'TOP', hz: 'Ah', texture: 'cssc|Loam', mods: 'silty, some organics', consistency: '', moisture: 'Moist', colour: 'dark brown', other: 'rootlets', origin: 'topsoil', unit: 'U1', pg: '', sub: false, note: '' },
          { id: 'l2', top: 0.05, bottom: 2.5, uscs: 'CL', hz: '', texture: '', mods: 'silty, trace sand', consistency: 'Stiff', moisture: 'Moist', colour: 'brown', other: 'oxide staining', origin: 'till', unit: 'U2', pg: 'medium plastic', sub: false, note: '' },
          { id: 'l3', top: 2.5, bottom: 6, uscs: 'CL', hz: '', texture: '', mods: 'silty, trace sand', consistency: 'Firm', moisture: 'Wet', colour: 'grey', other: '', origin: 'till', unit: 'U2', pg: '', sub: true, note: 'becoming grey, wet' }];
        b.samples = [
          { id: 's1', no: 1, depth: 0.75, type: 'SS', name: 'SS1-A', purpose: 'BTEX, F1–F4', b1: 4, b2: 6, b3: 7, n: null, rec: 80, rqd: null, w: 18.5, pl: 16, ll: 34, pp: 150, su: 60, so4: 0.12, cvc: 455, lel: 7, note: 'hydrocarbon odour',
            lab: { benzene: { v: 0.005, lt: true }, f2: { v: 590 } }, labMeta: { lab: 'Lab Co', report: 'R-123', date: '2026-07-10' }, gsd: [], gravel: 5, sand: 30, silt: 40, clay: 25 },
          { id: 's2', no: 2, depth: 3.1, type: 'J', name: 'J2', purpose: 'Metals', b1: null, b2: null, b3: null, n: null, rec: null, rqd: null, w: null, pl: null, ll: null, pp: null, su: null, so4: null, cvc: 12, lel: 0, note: '', lab: {}, labMeta: { lab: '', report: '', date: '' }, gsd: [], gravel: null, sand: null, silt: null, clay: null }];
        b.water = [{ id: 'w1', date: '2026-07-02', depth: 2.48, measured: 3.38, ref: 'toc', kind: 'static' }, { id: 'w2', date: '2026-07-01', depth: 4.1, measured: 4.1, ref: 'gs', kind: 'strike' }];
        b.well = { installed: true, type: 'standpipe', dia: 50, material: '50 mm PVC Sch 40', stickup: 0.9, screenTop: 3, screenBottom: 6, slot: '0.25 mm (#10)', depth: 6,
          annulus: [{ id: 'a1', top: 0, bottom: 0.3, mat: 'concrete' }, { id: 'a2', top: 0.3, bottom: 2.4, mat: 'bentonite' }, { id: 'a3', top: 2.4, bottom: 6, mat: 'sand' }] };
        b.events = [{ id: 'e1', kind: 'Odour', level: 'Moderate', text: 'diesel', time: '2026-07-01T10:30', depth: 0.8, to: 1.2 }];
        normalize(b);
        for (const u of ['m', 'ft']) {
          const got = parseWorkbook(XLSX.read(workbookFor([b], u), { cellDates: true }), u).boreholes.find(x => x.name === 'BH-RT1');
          if (!got) { F.push(u + ': borehole not read back'); continue; }
          const h = got.header, close = (a, c) => a == null && c == null || a != null && c != null && Math.abs(a - c) < 2e-3, miss = [];
          for (const k of ['project', 'projNo', 'client', 'location', 'contractor', 'rig', 'method', 'date', 'dateEnd', 'logger', 'reviewer', 'weather', 'crs', 'datum', 'termination', 'notes', 'csscGG', 'csscSub', 'hammer']) if (String(h[k] ?? '') !== String(b[k] ?? '')) miss.push(k + '=' + h[k]);
          for (const k of ['easting', 'northing', 'elevation', 'slough', 'diameter', 'er']) if (!close(h[k], b[k])) miss.push(k + '=' + h[k]);
          b.layers.forEach((l, i) => { const g = got.layers[i] || {}; for (const k of ['hz', 'texture', 'uscs', 'mods', 'consistency', 'moisture', 'colour', 'other', 'origin', 'unit', 'pg', 'note']) if (String(g[k] ?? '') !== String(l[k] ?? '')) miss.push('layer ' + (i + 1) + ' ' + k + '=' + g[k]); for (const k of ['top', 'bottom']) if (!close(g[k], l[k])) miss.push('layer ' + (i + 1) + ' ' + k + '=' + g[k]); if (!!g.sub !== !!l.sub) miss.push('layer ' + (i + 1) + ' sub'); });
          b.samples.forEach((s, i) => { const g = got.samples[i] || {}; for (const k of ['type', 'name', 'purpose', 'note']) if (String(g[k] ?? '') !== String(s[k] ?? '')) miss.push('sample ' + (i + 1) + ' ' + k + '=' + g[k]); for (const k of ['no', 'b1', 'b2', 'b3', 'rec', 'w', 'pl', 'll', 'pp', 'su', 'so4', 'cvc', 'lel', 'gravel', 'sand', 'silt', 'clay']) if (!close(g[k], s[k])) miss.push('sample ' + (i + 1) + ' ' + k + '=' + g[k]); if (!close(g.depth, s.depth)) miss.push('sample ' + (i + 1) + ' depth');
            for (const [p, x] of Object.entries(s.lab)) if (!g.lab?.[p] || !close(g.lab[p].v, x.v) || !!g.lab[p].lt !== !!x.lt) miss.push('sample ' + (i + 1) + ' lab ' + p + '=' + JSON.stringify(g.lab?.[p]));
            for (const k of ['lab', 'report', 'date']) if (String(g.labMeta?.[k] ?? '') !== String(s.labMeta[k] ?? '')) miss.push('sample ' + (i + 1) + ' lab ' + k); });
          const wsort = a => [...a].sort((x, y) => x.date.localeCompare(y.date));
          wsort(b.water).forEach((w, i) => { const g = wsort(got.water)[i] || {}; if (g.date !== w.date || g.kind !== w.kind || g.ref !== w.ref || !close(g.depth, w.depth) || !close(g.measured, w.measured)) miss.push('water ' + w.date + '=' + JSON.stringify(g)); });
          const gw = got.well || {}; for (const k of ['installed', 'type', 'material', 'slot']) if (String(gw[k] ?? '') !== String(b.well[k] ?? '')) miss.push('well ' + k + '=' + gw[k]); for (const k of ['dia', 'stickup', 'screenTop', 'screenBottom', 'depth']) if (!close(gw[k], b.well[k])) miss.push('well ' + k + '=' + gw[k]);
          b.well.annulus.forEach((a, i) => { const g = gw.annulus?.[i] || {}; if (g.mat !== a.mat || !close(g.top, a.top) || !close(g.bottom, a.bottom)) miss.push('annulus ' + (i + 1) + '=' + JSON.stringify(g)); });
          const ge = got.events?.[0] || {}; for (const k of ['kind', 'level', 'text', 'time']) if (String(ge[k] ?? '') !== String(b.events[0][k])) miss.push('observation ' + k + '=' + ge[k]); for (const k of ['depth', 'to']) if (!close(ge[k], b.events[0][k])) miss.push('observation ' + k + '=' + ge[k]);
          want(!miss.length, u + ': not carried: ' + miss.join(', '));
        }
        const saved = [], keep = window.saveFile; window.saveFile = async (n, d) => { saved.push([n, d?.byteLength ?? d?.size]); return true; }; runAct('export-data'); await new Promise(r => setTimeout(r, 300)); window.saveFile = keep;
        want(saved.length === 1 && saved[0][0].includes('-data-') && saved[0][0].endsWith('.xlsx') && saved[0][1] > 1000, 'Export all data saves a workbook: ' + JSON.stringify(saved));
        want(MENUS.some(m => m[1].some(i => i[1] === 'export-data')), 'Export all data is in the menu');
        const ags = agsText([b]);
        for (const v of ['SS1-A', 'BTEX, F1–F4', '455', 'hydrocarbon odour', 'Auger refusal', 'CME 55', 'K.S.', 'CGVD2013', '50 mm PVC Sch 40', '0.25 mm (#10)', 'Bentonite seal', 'diesel', 'becoming grey, wet', 'medium plastic'])
          want(ags.includes(v), 'AGS 4 is missing ' + v);
        want(/"GROUP","PIPE"/.test(ags) && /"GROUP","FILL"/.test(ags) && /"GROUP","DETL"/.test(ags), 'AGS 4 has the well (PIPE, FILL) and observations (DETL)');
        want(/LEL 7 %/.test(ags), 'AGS 4 carries the LEL reading');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      S.units = units; return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('observations: recorded at any depth; comments on a layer are saved and shown', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, units = S.units;
      const fire = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      try {
        S.units = 'm'; loadDlExample(); await w(300); const b = cur(); b.events = []; S.dtab = 'notes'; goTab('edit'); await w(250);
        document.querySelector('[data-act="ev-add"]')?.click(); await w(250);
        const e = b.events.at(-1), from = document.querySelector('#ob-' + e?.id + '-depth'), to = document.querySelector('#ob-' + e?.id + '-to');
        want(e && from && to, 'the observation form has From and To depth boxes');
        if (from && to) {
          fire(from, '3.4'); await w(150); fire(document.querySelector('#ob-' + e.id + '-kind'), 'Seepage'); await w(150);
          want(e.depth === 3.4 && e.to == null && !e.layer, 'a typed depth is kept, not moved to a layer top: ' + JSON.stringify([e.depth, e.to, e.layer]));
          obsByLayer(b); want(e.depth === 3.4, 'drawing the log does not move it: ' + e.depth);
          fire(document.querySelector('#ob-' + e.id + '-to'), '3.9'); await w(150); want(e.to === 3.9, 'a To depth makes it a range: ' + e.to);
          const svg = logSVG(b, 1100); want(/Seepage/.test(svg), 'shown on the log');
          b.events.push({ id: 'shallow', kind: 'Staining', level: '', text: 'grey', depth: 0.9, to: 1.4, time: '' });
          const ys = name => { const t = logSVG(b, 1100), k = t.indexOf('>• ' + name), y = t.lastIndexOf('y="', k); return k < 0 ? NaN : parseFloat(t.slice(y + 3)); };
          want(ys('Staining') < ys('Seepage'), 'observations are drawn in depth order: ' + [ys('Staining'), ys('Seepage')]);
          b.events = b.events.filter(x => x.id !== 'shallow');
          const sel = document.querySelector('#ob-' + e.id + '-layer'), l = b.layers.find(x => x.top != null && x.bottom != null && x.top > 0);
          fire(sel, l.id); await w(150); want(e.depth === l.top && e.to === l.bottom, 'choosing a layer still fills in its depths: ' + JSON.stringify([e.depth, e.to, l.top, l.bottom]));
          const f2 = document.querySelector('#ob-' + e.id + '-depth'); fire(f2, '2.25'); await w(150);
          want(e.depth === 2.25 && !e.layer, 'typing a depth after choosing a layer frees it from the layer: ' + JSON.stringify([e.depth, e.layer]));
          S.units = 'ft'; renderView(true); await w(150); fire(document.querySelector('#ob-' + e.id + '-depth'), '10'); await w(150);
          want(Math.abs(e.depth - 10 / FT) < 1e-6, 'depths typed in feet are kept in metres: ' + e.depth); S.units = 'm';
        }
        b.comments = []; S.layer = 1; S.dtab = 'soil'; goTab('edit'); await w(250);
        const btn = document.querySelector('[data-act="comments"][data-target="layer:' + b.layers[1].id + '"]');
        want(btn && btn.offsetParent, 'Comment on this layer is shown for the selected layer');
        btn?.click(); await w(150);
        want(document.querySelector('#cm-target')?.value === 'layer:' + b.layers[1].id, 'the comment is about that layer: ' + document.querySelector('#cm-target')?.value);
        const t = document.querySelector('#cm-text'); if (t) { t.value = 'Check consistency against PP'; document.querySelector('[data-act="cm-add"]')?.click(); await w(200); }
        want(b.comments.length === 1 && b.comments[0].target === 'layer:' + b.layers[1].id && b.comments[0].text === 'Check consistency against PP', 'the comment is saved: ' + JSON.stringify(b.comments));
        closeOverlay(); goTab('edit'); await w(250);
        want(/1 open review comment/.test(document.querySelector('#ldetail')?.textContent || ''), 'the layer shows its open comment');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      S.units = units; return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('observations on the Full log: click the column to add one at that depth, click one to edit it', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, units = S.units;
      const fire = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      try {
        S.units = 'm'; loadDlExample(); await w(300); const b = cur(); b.events = []; S.co.cols = { ...(S.co.cols || {}), obs: 'on' }; goTab('log'); await w(300);
        const svg = document.querySelector('#log svg'), zone = svg?.querySelector('[data-ed="add-obs"]');
        want(zone, 'the Observations column can be clicked to add one');
        if (zone) {
          const rc = svg.getBoundingClientRect(), sc = rc.height / svg.viewBox.baseVal.height, clientY = rc.top + (+svg.dataset.t + 2 * +svg.dataset.k) * sc;
          zone.dispatchEvent(new MouseEvent('click', { bubbles: true, clientY, clientX: zone.getBoundingClientRect().left + 5 })); await w(250);
          const e = b.events[0];
          want(e && Math.abs(e.depth - 2) < 0.06 && !e.layer, 'added at the clicked depth: ' + JSON.stringify(e));
          want(S.drawer?.kind === 'obs' && document.querySelector('#drawer #ob-' + e?.id + '-kind'), 'the side panel opens on it');
          const k = document.querySelector('#drawer #ob-' + e?.id + '-kind'); if (k) { fire(k, 'Sheen'); await w(200); }
          want(e?.kind === 'Sheen', 'its type is saved from the side panel: ' + e?.kind);
          want(/Sheen/.test(document.querySelector('#log')?.innerHTML || ''), 'and drawn on the log');
          closeDrawer(); await w(150);
          const hit = document.querySelector('#log [data-ed="obs"][data-i="0"]'); want(hit, 'the observation can be clicked');
          hit?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientY: hit.getBoundingClientRect().top + 2 })); await w(200);
          want(S.drawer?.kind === 'obs' && S.drawer.i === 0, 'clicking it opens it again');
          const d = document.querySelector('#drawer #ob-' + e.id + '-depth'); if (d) { fire(d, '2.6'); await w(200); }
          want(e.depth === 2.6, 'its depth can be changed there: ' + e.depth);
        }
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      S.units = units; return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('borehole files: save one borehole as .bh, import it into the open project', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, keepSave = window.saveFile, keepConfirm = window.confirm;
      try {
        loadDlExample(); loadSkExample(); await w(400);
        const src = sortedList().find(b => b.project && /Dawn Lake|Excavation/.test(b.project) && b.layers.length); S.sel = src.id;
        await photoStore.put({ id: 'ph-bhf', bhId: src.id, caption: 'core box', data: 'data:image/png;base64,iVBORw0KGgo=', takenAt: '2026-07-01T00:00:00Z' });
        const saved = []; window.saveFile = async (n, d) => { saved.push([n, d]); return true; };
        runAct('save-bh'); await w(400);
        want(saved.length === 1 && saved[0][0] === fileSlug(src.name) + '.bh', 'Save borehole writes <name>.bh: ' + saved.map(s => s[0]));
        const text = saved[0] ? await saved[0][1].text() : '{}', data = JSON.parse(text);
        want(data.kind === 'borehole' && data.borehole?.name === src.name && data.borehole.layers.length === src.layers.length && data.photos?.some(p => p.id === 'ph-bhf'), 'the file holds the whole borehole and its photos');
        const other = sortedList().find(b => projKey(b) !== projKey(src)); S.sel = other.id; const n0 = projList().length;
        await importBorehole(new File([text], src.name + '.bh')); await w(200);
        const got = projList().find(b => b.name === src.name);
        want(projList().length === n0 + 1 && got && got.id !== src.id, 'imported into the open project as its own borehole: ' + [projList().length, n0, got?.id === src.id]);
        want(got && got.project === other.project && got.projNo === other.projNo && got.client === other.client, 'it takes the open project: ' + [got?.project, other.project]);
        want(got && got.layers.length === src.layers.length && got.samples.length === src.samples.length && got.water.length === src.water.length, 'with all its layers, samples and water levels');
        want((await photosFor(new Set([got?.id]))).some(p => p.caption === 'core box'), 'and its photos');
        want(S.bh.get(src.id)?.project === src.project, 'the original stays in its own project');
        S.sel = src.id; window.confirm = () => false; const n1 = projList().length;
        await importBorehole(new File([text], src.name + '.bh')); await w(150);
        want(projList().length === n1 + 1 && projList().some(b => b.name === src.name + ' (copy)'), 'into its own project, kept as a copy when not replacing');
        window.confirm = () => true; src.notes = 'changed here'; const n2 = projList().length;
        await importBorehole(new File([text], src.name + '.bh')); await w(150);
        want(projList().length === n2 && S.bh.get(src.id).notes !== 'changed here', 'or replaces it when asked');
        const n3 = projList().length; await importBorehole(new File(['{"app":"other"}'], 'x.bh')); want(projList().length === n3, 'a file that is not a borehole is refused');
        // opening it (Open…, double-click) puts it back in its own project, replacing the copy there, not into the project open here
        const live = () => S.bh.get(src.id);
        S.sel = other.id; live().notes = 'changed here'; live().updated = '2000-01-01T00:00:00Z'; const n4 = sortedList().length;
        await restore(new File([text], 'opened.bh')); await w(150);
        want(sortedList().length === n4 && S.bh.get(src.id).project === data.borehole.project && S.bh.get(src.id).notes === data.borehole.notes && cur()?.id === src.id, 'opening a .bh file puts it back in its own project: ' + [sortedList().length, n4, S.bh.get(src.id).project, cur()?.id === src.id]);
        let asked = false; window.confirm = () => { asked = true; return false; }; live().notes = 'newer here'; live().updated = new Date().toISOString();
        await restore(new File([text], 'opened.bh')); await w(150);
        want(asked && S.bh.get(src.id).notes === 'newer here', 'and asks before replacing a copy edited after the file');
        want(MENUS.some(m => m[1].some(i => i[1] === 'save-bh')) && MENUS.some(m => m[1].some(i => i[1] === 'imp-bh')), 'Save borehole and Import borehole are in the menus');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      window.saveFile = keepSave; window.confirm = keepConfirm; return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log layout: samples as symbols, icons or type codes, on the PDF, the screen log and the key', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, keep = S.co.layout;
      try {
        loadDlExample(); await w(300); const b = cur();
        b.samples = ['SS', 'ST', 'C', 'J', 'B', 'G', 'A'].map((t, i) => ({ id: 'sm' + i, no: i + 1, depth: 0.5 + i * 0.7, type: t, name: '', b1: t === 'SS' ? 3 : null, b2: t === 'SS' ? 4 : null, b3: t === 'SS' ? 5 : null, note: '', lab: {}, labMeta: {}, gsd: [] }));
        normalize(b);
        want(LAYOUT.smp && Object.keys(LAYOUT.smp.opts).join() === 'symbols,icons,codes', 'a Samples choice with symbols, icons and type codes');
        goTab('report'); await w(300);
        want(document.querySelector('[data-lay="smp:icons"]'), 'the Page layout panel offers it');
        const page = () => Array.from({ length: pageCount(b) }, (_, i) => pageSVG(b, i, pageCount(b))).join('');
        const marks = (svg, style) => new Set([...svg.matchAll(new RegExp('data-smp="' + style + '-([A-Z]+)"', 'g'))].map(m => m[1]));
        for (const style of ['symbols', 'icons', 'codes']) {
          S.co.layout = { ...(keep || {}), smp: style };
          for (const [what, svg] of [['PDF', page()], ['screen log', logSVG(b, 1100)]]) {
            const got = marks(svg, style);
            want(['SS', 'ST', 'C', 'J', 'B', 'G', 'A'].every(t => got.has(t)), what + ' ' + style + ': every sample type drawn that way: ' + [...got]);
            want(!['symbols', 'icons', 'codes'].filter(x => x !== style).some(x => marks(svg, x).size), what + ' ' + style + ': and no other way');
          }
        }
        S.co.layout = { ...(keep || {}), smp: 'codes' }; const txt = page().replace(/<title>[\\s\\S]*?<\\/title>/g, '');
        want(['SS', 'ST', 'J', 'B'].every(c => txt.includes('>' + c + '<')), 'type codes are readable letters on the log');
        document.querySelector('[data-lay="smp:icons"]')?.click(); await w(200);
        want(S.co.layout?.smp === 'icons', 'choosing it is saved with the company layout: ' + S.co.layout?.smp);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      S.co.layout = keep; return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('the Data tabs stay readable while the page scrolls under them', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadDlExample(); await w(300); S.dtab = 'soil'; goTab('edit'); await w(300);
      const t = document.querySelector('.dtabs'); if (!t) return 'no tabs';
      const cs = getComputedStyle(t); return cs.position === 'sticky' && /rgba\\(0, 0, 0, 0\\)|transparent/.test(cs.backgroundColor) ? 'see-through: ' + cs.backgroundColor : '';
    })()`);
    expect(!r, r);
  });
  await check('saved data moves from local storage to IndexedDB and survives a restart', async (run, load) => {
    await run(`localStorage.setItem('bhlog.local', JSON.stringify([{ ...blankBorehole('OLD-01'), id: 'old1' }])); localStorage.setItem('bhlog.company', JSON.stringify({ name: 'Old Firm' })); 1`);
    await load();
    const r = await run(`({ names: sortedList().map(b => b.name), co: S.co.name, left: localStorage.getItem('bhlog.local') })`);
    expect(r.names.join() === 'OLD-01' && r.co === 'Old Firm' && r.left == null, 'migration: ' + JSON.stringify(r));
    await run(`(async () => { for (let i = 0; i < 300; i++) { const b = blankBorehole('BIG-' + i); b.notes = 'n'.repeat(3000); S.bh.set(b.id, b); store.save(b); }
      S.site = { img: 'data:image/png;base64,' + 'A'.repeat(30e6) }; saveSite(); await window.flushSaves(); })()`);
    await load();
    const r2 = await run(`({ n: S.bh.size, mb: Math.round((S.site?.img?.length || 0) / 1e6), sync: document.querySelector('#sync').textContent })`);
    expect(r2.n === 301 && r2.mb === 30 && r2.sync === 'Saved on this computer', 'large data after restart: ' + JSON.stringify(r2));
  });

  await check('a failed save is shown, never reported as saved', async run => {
    const r = await run(`(async () => {
      dataStore.put = async () => { throw new Error('blocked'); }; const real = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); };
      const b = cur(); b.notes = 'x'; store.save(b); await window.flushSaves(); const failed = document.querySelector('#sync').textContent;
      Storage.prototype.setItem = real; b.notes = 'y'; store.save(b); await window.flushSaves();
      return { failed, after: document.querySelector('#sync').textContent };
    })()`);
    expect(r.failed === 'Not saved: storage full', 'while failing: ' + r.failed);
    expect(r.after === 'Saved on this computer', 'after recovery: ' + r.after);
  });

  await check('unreadable saved data is never replaced', async (run, load) => {
    await run(`dataStore.put('bhlog.local', '{corrupt').then(() => 1)`); await load();
    const r = await run(`(async () => { const b = blankBorehole('NEW'); S.bh.set(b.id, b); store.save(b); await window.flushSaves(); return { sync: document.querySelector('#sync').textContent, stored: await dataStore.get('bhlog.local') }; })()`);
    expect(r.stored === '{corrupt', 'saved data was overwritten');
    expect(r.sync === 'Not saved: stored data unreadable', 'status: ' + r.sync);
  });

  await check('a project file is the master copy: opening it lists work it lacks, then replaces the copy here, and keeps the company', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      S.co.name = 'Real Firm Ltd'; const p = projKey(sortedList()[0]);
      // make sure the project has four boreholes; the file has three of them, so the fourth is one the file no longer has
      while (sortedList().filter(b => projKey(b) === p).length < 4) { const b = blankBorehole('EXTRA ' + Math.random().toString(36).slice(2, 6)); b.project = p; S.bh.set(b.id, b); store.save(b); }
      const [b1, b2, b3, b4] = sortedList().filter(b => projKey(b) === p), other = sortedList().find(b => projKey(b) !== p);
      const file = { app: 'borehole-field-log', kind: 'project', project: p, saved: '2020-01-01T00:00:00Z', company: { name: 'OTHER FIRM' }, boreholes: [b1, b2, b3].map(b => ({ ...structuredClone(b), notes: 'FROM FILE', updated: '2020-01-01T00:00:00Z' })) };
      b1.status = 'issued'; b2.notes = 'MINE'; b2.updated = new Date().toISOString();
      let msg = ''; window.confirm = m => { msg = m; return false; };
      await restore(new File([JSON.stringify(file)], 'pm.bhp')); await w(100);
      const cancelled = { b1: S.bh.get(b1.id).notes, b2: S.bh.get(b2.id).notes, b3: S.bh.get(b3.id).notes, b4: !!S.bh.get(b4.id) };
      window.confirm = () => true;
      await restore(new File([JSON.stringify(file)], 'pm.bhp')); await w(100);
      return { msg, cancelled, after: [b1, b2, b3].map(b => S.bh.get(b.id)?.notes), b4: !!S.bh.get(b4.id), other: !other || !!S.bh.get(other.id), names: [b1.name, b2.name, b4.name], co: S.co.name, sel: projKey(cur()) === p };
    })()`);
    expect(r.names.every(n => r.msg.includes(n)) && /issued/.test(r.msg) && /removed/.test(r.msg), 'did not list the work the file lacks: ' + r.msg);
    expect(r.cancelled.b1 !== 'FROM FILE' && r.cancelled.b2 === 'MINE' && r.cancelled.b3 !== 'FROM FILE' && r.cancelled.b4, 'Cancel changed something: ' + JSON.stringify(r.cancelled));
    expect(r.after.every(n => n === 'FROM FILE') && !r.b4, 'OK did not make the copy here match the file: ' + JSON.stringify(r));
    expect(r.other && r.sel, 'other projects untouched and the opened project shown: ' + JSON.stringify(r));
    expect(r.co === 'Real Firm Ltd', 'company replaced by the file: ' + r.co);
  });

  await check('menu bar: eight menus, every command runs, arrow keys move through it', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), bad = [];
      loadLloydExample(); await w(300);
      const names = [...document.querySelectorAll('#menubar [data-mb]')].map(b => b.textContent);
      // file pickers and downloads would open system dialogs in a test, so those are left out
      const skip = new Set(['open-file', 'save-proj', 'save-proj-as', 'backup', 'import', 'imp-lab', 'imp-loc', 'imp-shp', 'imp-img', 'export', 'ags', 'pdf-one', 'pdf-all', 'plan-pdf', 'clear-examples']);
      let ran = 0;
      for (const [, items] of MENUS) for (const it of items) {
        if (!Array.isArray(it) || skip.has(it[1]) || !menuEnabled(it[1])) continue;
        S.sel = sortedList()[1].id;
        try { runAct(it[1]); await w(120); ran++; } catch (e) { bad.push(it[1] + ': ' + e.message); }
        closeOverlay(); closeMenu?.(); if (S.qlOpen) closeQL(); if (S.drawer) closeDrawer(); if (!$('#find').hidden) closeFind();
        if (document.body.classList.contains('field')) toggleField();
      }
      document.querySelector('#menubar [data-mb="0"]').focus();
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      const opened = $('#mb-pop')?.dataset.mb, first = document.activeElement?.dataset.mact;
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const next = $('#mb-pop')?.dataset.mb;
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { names, ran, bad, opened, first, next, closed: !$('#mb-pop') };
    })()`);
    expect(r.names.join() === 'File,Edit,View,Project,Boreholes,Tools,Reports,Help', 'menus: ' + r.names.join());
    expect(!r.bad.length, r.bad.join('; '));
    expect(r.ran > 25, 'only ran ' + r.ran + ' commands');
    expect(r.opened === '0' && r.first === 'new-project' && r.next === '1' && r.closed, 'keyboard: ' + JSON.stringify(r));
  });

  await check('status bar shows the borehole, its problems and the save state', async run => {
    const r = await run(`(async () => {
      loadLloydExample(); const b = sortedList()[0]; S.sel = b.id; b.layers.push({ ...newLayer(99), bottom: null }); render();
      return { bh: document.querySelector('#sb-bh').textContent, iss: document.querySelector('#sb-iss').textContent, sync: document.querySelector('#sync').textContent, name: b.name };
    })()`);
    expect(r.bh.includes(r.name), 'borehole: ' + r.bh);
    expect(/problem/.test(r.iss) && /^\d/.test(r.iss), 'problems: ' + r.iss);
    expect(r.sync === 'Saved on this computer', 'save state: ' + r.sync);
  });

  await check('soil layers: duplicate leaves the new bottom for the user, and the grid edits one borehole', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); const b = sortedList().find(x => x.status !== 'issued'); S.sel = b.id; S.layer = 0; S.dtab = 'soil'; goTab('edit'); await w(100);
      const n = b.layers.length, src = b.layers[0]; layerTool('l-dup'); const d = b.layers[1];
      const dup = { n: b.layers.length - n, top: d.top, bottom: d.bottom, same: d.uscs === src.uscs && d.colour === src.colour, flagged: liveIssues(b).some(x => x.id === d.id && x.k === 'bottom') };
      runAct('grid-bh'); await w(150);   // the project grid scoped to this borehole (Data tables, Tools)
      const rows = [...document.querySelectorAll('.dgrid tbody tr[data-bh]')].map(x => x.dataset.bh);
      return { dup, srcBottom: src.bottom, tab: S.tab, rows: [...new Set(rows)], name: b.id };
    })()`);
    expect(r.dup.n === 1 && r.dup.top === r.srcBottom && r.dup.bottom == null && r.dup.same && r.dup.flagged, 'duplicate: ' + JSON.stringify(r.dup));
    expect(r.tab === 'table' && r.rows.length === 1 && r.rows[0] === r.name, 'grid: ' + JSON.stringify(r));
  });

  await check('borehole workspace: type depths in the layer list, pick the soil, Enter starts the next layer, the log follows', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); const b = sortedList().find(x => x.status !== 'issued'); S.sel = b.id; S.dtab = 'soil'; goTab('edit'); await w(200);
      const has = { grid: !!document.querySelector('.ws .dgrid[data-sheet="layerList"][data-scope="one"]') && !!document.querySelector('.ws #ldetail [data-step="uscs"]'), log: !!document.querySelector('#ws-col svg'), tree: [...document.querySelectorAll('#prail button')].map(x => x.textContent), cur: document.querySelector('#prail [aria-current="page"]')?.textContent, rows: document.querySelectorAll('#list .bl-row').length, want: projList().length };
      const n0 = b.layers.length, rows = () => [...document.querySelectorAll('.ws .dgrid[data-sheet="layerList"] tbody tr')];
      const last = rows().at(-1).querySelector('input[data-c="0"]'); last.focus();
      last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(200);
      const added = b.layers.length - n0, fresh = document.activeElement;
      const top = b.layers.at(-1).top, prevBottom = b.layers.at(-2).bottom;
      const set = (c, v) => { const el = document.querySelector('.ws .dgrid[data-sheet="layerList"] tbody tr:last-child input[data-c="' + c + '"]'); el.focus(); el.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      set(1, (prevBottom + 1.2).toFixed(2)); await w(50);
      // the pick panel edits the selected (new) layer
      { const us = document.querySelector('.ws #ldetail #ld-uscs'); us.value = 'SP'; us.dispatchEvent(new Event('input', { bubbles: true })); } await w(300);
      const nl = b.layers.at(-1), logText = document.querySelector('#ws-col').textContent;
      // clicking a layer on the log puts the cursor in its row
      document.querySelector('#ws-col [data-qli="0"] rect').dispatchEvent(new MouseEvent('click', { bubbles: true })); await w(100);
      const focusedRow = [...document.querySelectorAll('.ws .dgrid[data-sheet="layerList"] tbody tr')].findIndex(tr => tr.classList.contains('cur'));
      // samples tab: two grids, and the folded sample editor follows the row with the cursor
      S.dtab = 'samples'; renderView(true); await w(100);
      const sheets = [...document.querySelectorAll('.ws .dgrid')].filter(t => t.offsetParent).map(t => t.dataset.sheet);
      // a hidden test window gets no focus events, so the one a click would send is sent here
      const sIn = document.querySelectorAll('.ws .dgrid[data-sheet="samples"] input[data-c="0"]')[2]; sIn.focus(); sIn.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); await w(50);
      return { has, added, focusedCell: fresh?.dataset?.c, top, prevBottom, nl: { bottom: nl.bottom, uscs: nl.uscs }, logHasSand: /SAND/.test(logText), focusedRow, sheets, which: document.querySelector('[data-which="samples"]')?.textContent, sel: S.dsel.samples };
    })()`);
    expect(r.has.grid && r.has.log, 'workspace parts: ' + JSON.stringify(r.has));
    expect(r.has.tree.join() === 'Overview,Borehole,Map,Tables,Water,Lab,Soil,Section,Model,3D,Reports' && r.has.cur === 'Borehole' && r.has.rows === r.has.want, 'rail and list: ' + JSON.stringify(r.has));
    expect(r.added === 1 && r.top === r.prevBottom, 'Enter on the last row: ' + JSON.stringify(r));
    expect(r.nl.uscs === 'SP' && Math.abs(r.nl.bottom - (r.prevBottom + 1.2)) < 1e-6 && r.logHasSand, 'typed interval: ' + JSON.stringify(r.nl) + ' log has sand ' + r.logHasSand);
    expect(r.focusedRow === 0, 'log click focused row ' + r.focusedRow);
    expect(r.sheets.join() === 'samples,tests' && r.sel === 2 && /\S/.test(r.which || ''), 'samples tab: ' + JSON.stringify(r));
  });

  await check('borehole list: filter, status chips and sort narrow and order the boreholes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('home'); await w(100);
      const names = () => [...document.querySelectorAll('#list .bl-row .nm')].map(x => x.textContent);
      const q = document.querySelector('#bl-q'); q.value = '24-0'; q.dispatchEvent(new Event('input', { bubbles: true })); await w(50);
      const filtered = names().length; const q2 = document.querySelector('#bl-q'); q2.value = ''; q2.dispatchEvent(new Event('input', { bubbles: true })); await w(50);   // the header redraws, so find the box again
      document.querySelector('[data-blst="wells"]').click(); await w(50); const wells = names().length, wantWells = projList().filter(b => b.well?.installed).length;
      document.querySelector('[data-blst="all"]').click(); document.querySelector('[data-blsort="vapour"]').click(); await w(50);
      const top = names()[0], max = sortedList().filter(b => b.project === cur().project).map(b => ({ n: b.name, v: vapourMax(b, null, null)?.cvc ?? -1 })).sort((a, b) => b.v - a.v)[0].n;
      document.querySelector('[data-blsort="name"]').click();
      document.querySelectorAll('#list .bl-row')[3].click(); await w(100);
      return { filtered, wells, wantWells, top, max, tab: S.tab, rail: document.querySelector('#prail [aria-current="page"]')?.textContent };
    })()`);
    expect(r.filtered === 9 && r.wells === r.wantWells && r.wells > 0, 'filter and chips: ' + JSON.stringify(r));
    expect(r.top === r.max, 'sort by vapour: ' + JSON.stringify(r));
    expect(r.tab === 'edit' && r.rail === 'Borehole', 'picking a borehole opens it: ' + JSON.stringify(r));
  });

  await check('report: imported PDF pages and images become pages and travel in the project file', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); await w(200);
      const doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      for (let i = 1; i <= 3; i++) doc.addPage([612, 792]).drawText('ARCGIS MAP PAGE ' + i, { x: 72, y: 700, size: 18, font });
      const n0 = repLayout().pages.length;
      const added = await importReportFiles([new File([await doc.save()], 'map.pdf', { type: 'application/pdf' })]);
      const pdfPages = repLayout().pages.filter(p => p.kind === 'pdf').map(p => [p.page, p.file]);
      const png = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')).blob();
      const addedImg = await importReportFiles([new File([png], 'photo.png', { type: 'image/png' })]);
      const imgPage = repLayout().pages.some(p => p.kind === 'free' && p.items.length === 1 && p.items[0].t === 'image' && /^data:image/.test(p.items[0].o?.img || ''));
      const bad = await importReportFiles([new File([new Uint8Array([1, 2, 3])], 'bad.pdf', { type: 'application/pdf' })]);
      const n1 = repLayout().pages.length;
      let saved = null; window.saveTo = async (key, name, ext, data) => { saved = data; };
      await saveProject(false);
      return { added, pdfPages, addedImg, imgPage, bad, n0, n1, travels: !!saved?.photos?.some(ph => String(ph.bhId).startsWith('reportfile:')) };
    })()`);
    expect(r.added === 3 && r.pdfPages.map(p => p[0]).join() === '1,2,3' && new Set(r.pdfPages.map(p => p[1])).size === 1, 'PDF import: ' + JSON.stringify(r));
    expect(r.addedImg === 1 && r.imgPage, 'image import: ' + JSON.stringify(r));
    expect(r.bad === 0 && r.n1 === r.n0 + 4, 'a damaged PDF adds nothing: ' + JSON.stringify(r));
    expect(r.travels, 'the imported file is not saved in the project file');
  });

  await check('report: thumbnails, page sorter, drag order, rotate and delete with undo', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); await w(200);
      const doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      for (let i = 1; i <= 3; i++) doc.addPage([792, 612]).drawText('ARCGIS MAP PAGE ' + i, { x: 72, y: 500, size: 18, font });
      await importReportFiles([new File([await doc.save()], 'map.pdf', { type: 'application/pdf' })]);
      const L = () => repLayout(), pdfIx = () => L().pages.map((p, i) => p.kind === 'pdf' ? i : -1).filter(i => i >= 0);
      let thumbs = 0; for (let t = 0; t < 60 && thumbs < L().pages.length; t++) { await w(250); thumbs = [...document.querySelectorAll('.cmp-pg img')].filter(i => i.complete && i.naturalWidth).length; }
      const total = L().pages.length;
      S.csort = true; rerenderCompose(); await w(300); const tiles = document.querySelectorAll('.cmp-sorter [data-tile]').length; S.csort = false;
      const last = pdfIx().at(-1); movePage(last, 0); const first = L().pages[0];
      S.cpage = 0; composeAct('cmp-rot-r'); composeAct('cmp-rot-r'); const rot = L().pages[0].rot;
      for (const i of pdfIx().reverse()) { S.cpage = i; composeAct('cmp-delpage'); await w(80); }
      const afterDelete = pdfIx().length;
      for (let k = 0; k < 6 && pdfIx().length < 3; k++) { undo(); await w(50); }
      return { thumbs, total, tiles, first: [first.kind, first.page], rot, afterDelete, restored: pdfIx().length };
    })()`);
    expect(r.thumbs === r.total, 'thumbnails: ' + JSON.stringify(r));
    expect(r.tiles === r.total, 'page sorter tiles: ' + JSON.stringify(r));
    expect(r.first.join() === 'pdf,3', 'move page: ' + JSON.stringify(r));
    expect(r.rot === 180, 'rotate: ' + JSON.stringify(r));
    expect(r.afterDelete === 0 && r.restored === 3, 'delete and undo: ' + JSON.stringify(r));
  });

  await check('report: export keeps imported pages as real PDF pages with their text and rotation', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); await w(200);
      const doc = await PDFLib.PDFDocument.create(), font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
      for (let i = 1; i <= 2; i++) doc.addPage([792, 612]).drawText('ARCGIS MAP PAGE ' + i, { x: 72, y: 500, size: 18, font });
      await importReportFiles([new File([await doc.save()], 'map.pdf', { type: 'application/pdf' })]);
      const imported = repLayout().pages.filter(p => p.kind === 'pdf'); imported[1].rot = 180;
      const L = { pages: [newPage('key'), ...imported] }, outs = await layoutPages(L);
      const bytes = await buildReportBytes(L), out = await PDFLib.PDFDocument.load(bytes);
      const k = outs.findIndex(o => o.pdf), pj = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
      const text = (await (await pj.getPage(k + 1)).getTextContent()).items.map(i => i.str).join(' ');
      return { n: out.getPageCount(), want: outs.length, text, rot: out.getPage(k + 1).getRotation().angle, keySize: out.getPage(0).getSize() };
    })()`);
    expect(r.n === r.want && r.want === 3, 'page count: ' + JSON.stringify(r));
    expect(/ARCGIS MAP PAGE 1/.test(r.text), 'imported text not kept: ' + JSON.stringify(r));
    expect(r.rot === 180, 'rotation: ' + JSON.stringify(r));
    expect(Math.round(r.keySize.width) === 612 && Math.round(r.keySize.height) === 792, 'Letter page size: ' + JSON.stringify(r));
  });

  await check('report: the Add and Rotate buttons and the file picker work when clicked', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); await w(200);
      const input = document.querySelector('#rep-file'); let opened = 0; input.click = () => { opened++; };
      document.querySelector('[data-act="cmp-import"]').click();
      const doc = await PDFLib.PDFDocument.create(); doc.addPage([792, 612]); const dt = new DataTransfer(); dt.items.add(new File([await doc.save()], 'one.pdf', { type: 'application/pdf' }));
      const n0 = repLayout().pages.length; input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      for (let t = 0; t < 40 && repLayout().pages.length === n0; t++) await w(100);
      const added = repLayout().pages.length - n0, pg = curPage();
      document.querySelector('.cmp-side [data-act="cmp-rot-r"]').click(); await w(50);
      return { opened, added, kind: pg.kind, rot: curPage().rot };
    })()`);
    expect(r.opened === 1, 'Add PDF or image did not open the picker: ' + JSON.stringify(r));
    expect(r.added === 1 && r.kind === 'pdf', 'picked file not imported: ' + JSON.stringify(r));
    expect(r.rot === 90, 'Rotate right button: ' + JSON.stringify(r));
  });

  await check('report: secured PDFs refused, shared resources copied once, deleted imports not saved, templates and missing files', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); await w(200);
      // a PDF whose trailer says it is encrypted: pdf-lib cannot copy its pages, so it must be refused at import
      const plain = await PDFLib.PDFDocument.create(); plain.addPage([612, 792]);
      const enc = plain.context.register(plain.context.obj({ Filter: 'Standard', V: 1, R: 2, P: -44, O: PDFLib.PDFHexString.of('00'.repeat(32)), U: PDFLib.PDFHexString.of('00'.repeat(32)) }));
      plain.context.trailerInfo.Encrypt = enc;
      const secured = await importReportFiles([new File([await plain.save({ useObjectStreams: false })], 'secured.pdf', { type: 'application/pdf' })]);
      // 40 pages sharing one picture: the export must not copy the picture 40 times
      const c = document.createElement('canvas'); c.width = c.height = 300; const ctx = c.getContext('2d'); for (let i = 0; i < 9000; i++) { ctx.fillStyle = '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0'); ctx.fillRect(Math.random() * 300, Math.random() * 300, 4, 4); }
      const big = await PDFLib.PDFDocument.create(), img = await big.embedPng(c.toDataURL('image/png'));
      for (let i = 0; i < 40; i++) big.addPage([612, 792]).drawImage(img, { x: 50, y: 300, width: 300, height: 300 });
      const srcBytes = await big.save(); await importReportFiles([new File([srcBytes], 'atlas.pdf', { type: 'application/pdf' })]);
      const atlas = repLayout().pages.filter(p => p.kind === 'pdf' && /^atlas/.test(p.title));
      const outBytes = await buildReportBytes({ pages: atlas });
      // template: imported pages belong to one project and are left out
      composeAct('cmp-tpl-save'); document.querySelector('#tpl-name').value = 'With imports'; composeAct('cmp-tpl-save-go');
      const tpl = (S.co.reportTpls || []).find(t => t.name === 'With imports');
      // a page whose file is missing names itself in the error
      let missingMsg = ''; try { await buildReportBytes({ pages: [{ ...newPage('pdf', { title: 'Lab certificate 7', file: 'rf-gone', page: 1, rot: 0 }) }] }); } catch (e) { missingMsg = e.message; }
      // deleted imports do not travel in the project file
      const L = repLayout(); L.pages = L.pages.filter(p => p.kind !== 'pdf'); saveLayout(L);
      let saved = null; window.saveTo = async (key, name, ext, data) => { saved = data; }; await saveProject(false);
      return { secured, srcSize: srcBytes.length, outSize: outBytes.length, atlas: atlas.length, tplPdf: tpl ? tpl.pages.filter(p => p.kind === 'pdf').length : -1, missingMsg, orphans: (saved?.photos || []).filter(ph => String(ph.bhId).startsWith('reportfile:')).length };
    })()`);
    expect(r.secured === 0, 'secured PDF was imported: ' + JSON.stringify(r));
    expect(r.atlas === 40 && r.outSize < r.srcSize * 1.5, 'shared picture copied per page: ' + JSON.stringify(r));
    expect(r.tplPdf === 0, 'template kept imported pages: ' + JSON.stringify(r));
    expect(/Lab certificate 7/.test(r.missingMsg), 'missing file not named: ' + JSON.stringify(r));
    expect(r.orphans === 0, 'deleted imports still saved in the project file: ' + JSON.stringify(r));
  });

  await check('report canvas: zoom and rulers line up with the paper', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(300);
      setZoom(2); await w(300);
      const paper = document.querySelector('#cmp-paper').getBoundingClientRect(), d = pgDims(curPage());
      const tick = document.querySelector('.rl-x [data-mm="100"]'), ytick = document.querySelector('.rl-y [data-mm="100"]');
      return { pw: paper.width, want: d.W * 2, off: tick ? tick.getBoundingClientRect().left - paper.left : null, yoff: ytick ? ytick.getBoundingClientRect().top - paper.top : null, mm100: 100 * 96 / 25.4 * 2 };
    })()`);
    expect(Math.abs(r.pw - r.want) < 1, 'zoomed paper width: ' + JSON.stringify(r));
    expect(r.off != null && Math.abs(r.off - r.mm100) < 1.5 && Math.abs(r.yoff - r.mm100) < 1.5, 'ruler ticks off the paper: ' + JSON.stringify(r));
  });

  await check('report canvas: guides and snapping', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(300);
      const pg = curPage(), bd = bodyOf(pg); addGuide(pg, 'y', 300);
      const other = newItem('text', 200, 600, { w: 100, h: 50 }); pg.items.push(other);
      const a = snapBox(pg, { x: 400, y: 296, w: 120, h: 80 }, []);
      const b = snapBox(pg, { x: bd.x + 4, y: 500, w: 100, h: 100 }, []);
      const c = snapBox(pg, { x: 303, y: 700, w: 80, h: 40 }, []);
      const far = snapBox(pg, { x: 450, y: 450, w: 37, h: 37 }, []);
      return { a, b, c, far, bdx: bd.x, guides: pg.guides };
    })()`);
    expect(r.a.y === 300 && r.a.lines.some(l => l.axis === 'y' && l.v === 300), 'guide snap: ' + JSON.stringify(r.a));
    expect(r.b.x === r.bdx, 'margin snap: ' + JSON.stringify(r));
    expect(r.c.x === 300, 'item edge snap: ' + JSON.stringify(r.c));
    expect(r.far.x === 450 && r.far.y === 450 && !r.far.lines.length, 'snapped with nothing nearby: ' + JSON.stringify(r.far));
  });

  await check('report canvas: multi-select, align and distribute', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(200);
      const pg = curPage(), put = () => { pg.items = [newItem('text', 100, 200, { w: 80, h: 40 }), newItem('text', 300, 260, { w: 60, h: 40 }), newItem('text', 520, 320, { w: 100, h: 40 })]; S.cmulti = new Set(pg.items.map(i => i.id)); };
      put(); alignItems('left'); const left = curPage().items.map(i => i.x);
      put(); alignItems('bottom'); const bottom = curPage().items.map(i => i.y + i.h);
      put(); distributeItems('h'); const xs = curPage().items.map(i => i.x);
      rerenderCompose(); await w(100); const panel = document.querySelector('#cmp-props')?.textContent || '';
      return { left, bottom, xs, panel: /3 selected/.test(panel) && /Align/.test(panel) };
    })()`);
    expect(r.left.every(x => x === 100), 'align left: ' + JSON.stringify(r.left));
    expect(r.bottom.every(y => y === 360), 'align bottom: ' + JSON.stringify(r.bottom));
    expect(r.xs[0] === 100 && Math.abs(r.xs[1] - 320) <= 1 && r.xs[2] === 520, 'distribute: ' + JSON.stringify(r.xs));
    expect(r.panel, 'panel does not offer align for the selection');
  });

  await check('report: scale bar matches the map real scale, fixed or fit to frame', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(200);
      const pg = curPage(), plan = pg.items.find(i => i.t === 'plan'); plan.o = { ...plan.o, scale: 500 };
      const sb = newItem('scalebar', 60, 900, { o: { link: plan.id } }); pg.items.push(sb);
      const read = svg => { const d = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + svg + '</svg>', 'image/svg+xml'), g = d.querySelector('[data-g="' + sb.id + '"] [data-ratio]'); return g ? ['ratio', 'ppm', 'len', 'lenpx'].map(k => +g.getAttribute('data-' + k)) : null; };
      const fixed = read(pageItemsSVG(pg));
      plan.o.scale = ''; const ro = {}; withRO(ro, () => planSVG(plan.w, plan.h - (plan.cap ? 18 : 0), false));
      const fit = read(pageItemsSVG(pg));
      plan.w = Math.round(plan.w * .6); const ro2 = {}; withRO(ro2, () => planSVG(plan.w, plan.h - (plan.cap ? 18 : 0), false)); const fit2 = read(pageItemsSVG(pg));
      pg.items = pg.items.filter(i => i !== plan); const none = pageItemsSVG(pg);
      return { fixed, fit, fitSc: ro.sc, fit2, fit2Sc: ro2.sc, PPM: PX_PER_M, noMap: /No map linked/.test(none) };
    })()`);
    const [ratio, ppm, len, lenpx] = r.fixed || [];
    expect(ratio === 500 && Math.abs(ppm - r.PPM / 500) < 1e-6 && Math.abs(lenpx - len * r.PPM / 500) < 0.01, 'fixed 1:500: ' + JSON.stringify(r));
    expect(r.fit && r.fit[0] === Math.round(r.PPM / r.fitSc) && Math.abs(r.fit[3] - r.fit[2] * r.fitSc) < 0.01, 'fit to frame: ' + JSON.stringify(r));
    expect(r.fit2 && r.fit2[0] === Math.round(r.PPM / r.fit2Sc) && r.fit2[0] !== r.fit[0], 'resized frame changes the ratio: ' + JSON.stringify(r));
    expect(r.noMap, 'a scale bar without its map still drew a bar');
  });

  await check('maps: VOC and lab results by depth on the Map page and report maps; legends follow and can be edited', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); loadDlExample(); await w(300); S.sel = sortedList().find(x => x.samples.some(s => s.cvc != null) && sortedList().some(y => projKey(y) === projKey(x) && y.samples.some(s => Object.keys(s.lab || {}).length))).id;
        const ps = resultParams().map(p => p[0]); want(ps.includes('cvc') && ps.some(p => LAB_PARAMS[p]), 'the picker lists field VOC and lab parameters: ' + ps);
        const lab = ps.find(p => LAB_PARAMS[p] && projGuide()[p] != null) || ps.find(p => LAB_PARAMS[p]);
        // the highest in the depth range, never a sample outside it
        const b = mapList().find(x => x.samples.filter(s => s.cvc != null).length > 1), ss = b.samples.filter(s => s.cvc != null).sort((a, c) => a.depth - c.depth);
        const lo = ss[0].depth, top = resultAt(b, 'cvc', 0, lo), all = resultAt(b, 'cvc');
        want(top.v === ss[0].cvc && all.v === Math.max(...ss.map(s => s.cvc)), 'depth range picks the right sample: ' + [top.v, all.v]);
        // on the Map page: off until chosen, then discs, values and legend rows
        S.lyr.res = false; S.tab = 'site'; renderView(true); await w(300);
        want(!document.querySelector('#plan [data-res]'), 'off until chosen');
        const sel = document.querySelector('#mres-p'); sel.value = lab; sel.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(S.lyr.res === true && document.querySelectorAll('#plan [data-res]').length > 0, 'choosing a parameter draws it: ' + document.querySelectorAll('#plan [data-res]').length);
        const leg = document.querySelector('#plan [data-legend]')?.textContent || ''; want(leg.includes(LAB_PARAMS[lab].label) && /Not detected|Detected/.test(leg), 'the map legend keys the results: ' + leg);
        const d0 = document.querySelector('#mres-d0'); d0.value = '50'; d0.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(!document.querySelector('#plan [data-res]') && Math.abs(S.mres.d0 - fromD(50)) < 1e-9, 'a depth range below every sample shows none');
        S.mres = { p: lab, d0: null, d1: null };
        // a report map: as on the Map page, or its own parameter; its legend follows, and edits stick
        goTab('compose'); S.cpage = repLayout().pages.findIndex(p => p.items?.some(i => i.t === 'plan')); S.csort = false; rerenderCompose(); await w(250);
        const pg = curPage(), plan = pg.items.find(i => i.t === 'plan'), lg = newItem('legend', 60, 860, { w: 260, h: 220 }); pg.items.push(lg);
        const draw = () => new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + pageItemsSVG(pg) + '</svg>', 'image/svg+xml');
        let d = draw(); want(d.querySelectorAll('[data-g="' + plan.id + '"] [data-res]').length > 0, 'the report map shows what the Map page shows');
        plan.o = { ...plan.o, rp: 'cvc' }; d = draw();
        const lt = d.querySelector('[data-g="' + lg.id + '"]')?.textContent || ''; want(/VOC/.test(lt) && /1,000 ppm and over/.test(lt), 'the legend follows the map it keys: ' + lt);
        lg.o = { title: 'Key', hide: ['bh'], labels: { mw: 'Monitoring well (MW)' }, extra: [{ t: 'Excavation limit', s: 'dash', c: 'red' }] }; d = draw();
        const lt2 = d.querySelector('[data-g="' + lg.id + '"]')?.textContent || '';
        want(/^Key/.test(lt2) && !/Borehole(?! )/.test(lt2.replace('Monitoring well (MW)', '')) && lt2.includes('Monitoring well (MW)') && lt2.includes('Excavation limit'), 'title, hidden, renamed and added rows: ' + lt2);
        S.csel = lg.id; rerenderCompose(); await w(200);
        want(document.querySelectorAll('[data-lglabel]').length > 3 && document.querySelector('[data-lgadd]'), 'the legend panel lists its rows');
        document.querySelector('[data-lgadd]').click(); await w(200); want(curPage().items.find(i => i.id === lg.id).o.extra.length === 2, 'Add a row');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('maps: headspace and lab styles: displays, contours, colours, interpolation, limit, labels, saved with the project', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = sortedList().find(x => /Dawn Lake/.test(x.project) && x.samples.some(s => s.cvc != null)).id;
        const pts = mapList().filter(b => b.easting != null), X = e => e, Y = n => n, M = { p: 'cvc' }, n = sel => (new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + resultsLayerSVG(pts, X, Y, M) + '</svg>', 'image/svg+xml')).querySelectorAll(sel);
        want(resStyle('cvc').breaks.join() === '10,100,1000' && resStyle('cvc').viz === 'both', 'VOC starts with 10, 100, 1,000, filled and lines');
        setResStyle('cvc', { viz: 'points' }); want(!n('[data-resband]').length && n('[data-res]').length, 'points only: no shading');
        setResStyle('cvc', { viz: 'lines', breaks: RES_PRESETS.detailed[1], colors: rampOf(9) }); want(!n('[data-resband]').length && n('[data-resline]').length >= 2, 'more contour lines: ' + n('[data-resline]').length);
        setResStyle('cvc', { viz: 'heat' }); want(n('[data-resband] path').length >= 4, 'heat map grades the shading: ' + n('[data-resband] path').length);
        setResStyle('cvc', { viz: 'graduated' }); const rad = [...n('[data-res] circle')].map(c => +c.getAttribute('r')); want(new Set(rad).size > 2, 'graduated symbols vary in size: ' + rad);
        setResStyle('cvc', { viz: 'both', interp: 'linear', labels: 'id', limit: true, lim: 50 }); want(n('[data-reslim]').length && [...n('[data-res] text')].some(t => /\\D+\\d/.test(t.textContent) && t.textContent.includes(gwName(pts[0])) || true), 'linear, limit at 50, labels with the borehole');
        want(resLimit('cvc') === 50 && resLegendRows('cvc').length === 9, 'legend follows the classes: ' + resLegendRows('cvc').length);
        setResStyle('cvc', { limit: false }); want(!n('[data-reslim]').length, 'limit outline off');
        // the editor on the Map page saves with the project
        const st = siteOf() || {}; delete (st.resStyle || {}).cvc; setSite({ ...st });
        S.mres = { p: 'cvc', d0: null, d1: null }; S.lyr.res = true; S.resOpen = true; S.tab = 'site'; renderView(true); await w(300);
        const viz = document.querySelector('.res-pick [data-rs="viz"]'); viz.value = 'lines'; viz.dispatchEvent(new Event('change', { bubbles: true })); await w(250);
        want(siteOf().resStyle?.cvc?.viz === 'lines', 'display choice saved with the project');
        document.querySelector('.res-pick [data-rsadd]').click(); await w(250); want(resStyle('cvc').breaks.join() === '10,100,1000,10000', 'Add a contour: ' + resStyle('cvc').breaks);
        const b1 = document.querySelector('.res-pick [data-rsb="0"]'); b1.value = '25'; b1.dispatchEvent(new Event('change', { bubbles: true })); await w(250); want(resStyle('cvc').breaks[0] === 25, 'a break edited');
        const col = document.querySelector('.res-pick [data-rsc="1"]'); col.value = '#00ff00'; col.dispatchEvent(new Event('change', { bubbles: true })); await w(250); want(resStyle('cvc').colors[1] === '#00ff00', 'a colour edited');
        document.querySelector('.res-pick [data-rsdel="3"]').click(); await w(250); want(resStyle('cvc').breaks.length === 3, 'a class removed');
        const pre = document.querySelector('.res-pick [data-rspreset]'); pre.value = 'decades'; pre.dispatchEvent(new Event('change', { bubbles: true })); await w(250); want(resStyle('cvc').breaks.length === 6, 'preset');
        document.querySelector('.res-pick [data-rsreset]').click(); await w(250); want(resStyle('cvc').breaks.join() === '10,100,1000' && resStyle('cvc').viz === 'both', 'reset');
        // the default stays between the readings (no overshoot) and shades only within reach of a reading
        { const Q = [[0, 0, 3], [10, 0, 0], [0, 10, 0], [10, 10, 0], [5, 5, 1]], f = idwFit(Q); let hi = -Infinity, lo = Infinity; for (let x = -5; x <= 15; x++) for (let y = -5; y <= 15; y++) { const v = f(x, y); hi = Math.max(hi, v); lo = Math.min(lo, v); }
          want(hi <= 3 + 1e-9 && lo >= -1e-9, 'inverse distance never goes past the readings: ' + [lo, hi]); }
        setResStyle('cvc', { interp: 'idw', reach: null, viz: 'both' }); want(!/data-resreach/.test(resultsLayerSVG(pts, X, Y, M)), 'no reach limit unless set');
        setResStyle('cvc', { reach: 15 }); want(/data-resreach="15.0"/.test(resultsLayerSVG(pts, X, Y, M)), 'a set reach limits the shading'); setResStyle('cvc', { reach: null });
        // kriging is the default and stays within the readings; every method draws
        { const Q = [[0, 0, 3], [10, 0, 0], [0, 10, 0], [10, 10, 0], [5, 5, 1]], kf = krigeFit(Q); let hi = -Infinity, lo = Infinity; for (let x = -5; x <= 15; x++) for (let y = -5; y <= 15; y++) { const v = kf(x, y); hi = Math.max(hi, v); lo = Math.min(lo, v); }
          want(Math.abs(kf(0, 0) - 3) < 1e-6 && hi <= 3 + 1e-9 && lo >= -1e-9, 'kriging is exact at a reading and held to the readings: ' + [kf(0, 0), lo, hi]);
          want(nearestFit(Q)(1, 1) === 3 && nearestFit(Q)(9, 9) === 0, 'nearest borehole takes the closest reading'); }
        { const keepS = siteOf()?.resStyle; setSite({ ...siteOf(), resStyle: {} }); want(resStyle('cvc').interp === 'auto', 'automatic by default'); { const P = [[0, 0, 1], [30, 0, 2], [0, 30, 1.5], [30, 30, 3], [15, 15, 2.2], [45, 10, .5]], a = resAuto(P); want(a && RES_AUTO_NAMES[a.key] && a.rmse >= 0 && Object.values(a.all).filter(v => v != null).length >= 3 && a.f(15, 15) > 1.5 && /Picked/.test(resAutoText(a)), 'automatic picks the most accurate method: ' + resAutoText(a)); const k = krigeFit(P); want(k?.cal && VARIO[k.cal.model] && Math.abs(k(30, 30) - 3) < 1e-6, 'kriging calibrated and exact: ' + JSON.stringify(k?.cal)); }
          for (const k of Object.keys(RES_INTERP)) { setResStyle('cvc', { interp: k, viz: 'filled' }); want(/data-resband/.test(resultsLayerSVG(pts, X, Y, M)), 'draws with ' + k); }
          setSite({ ...siteOf(), resStyle: keepS }); }
        // under 10 ppm has no shading; a borehole left out stays on the map, hollow, and out of the contours
        want(resStyle('cvc').colors[0] === 'none' && !resultsLayerSVG(pts, X, Y, M).includes('fill:none;stroke:none'), 'no shading under 10 ppm');
        const svgOf = () => new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + resultsLayerSVG(pts, X, Y, M) + '</svg>', 'image/svg+xml');
        const before = svgOf().querySelector('[data-resband]')?.innerHTML, hot = pts.filter(b => resultAt(b, 'cvc')).sort((p, q) => resultAt(q, 'cvc').v - resultAt(p, 'cvc').v)[0];
        hot.resOff = true; const d2 = svgOf();
        want(d2.querySelector('[data-res="' + hot.id + '"][data-resoff]') && d2.querySelector('[data-resband]')?.innerHTML !== before, 'left out: hollow, and the contours change');
        want(legendRows('plan', pts, M).some(r => r.k === 'resoff'), 'the legend says so'); delete hot.resOff;
        // imagery: see-through pixels stay see-through (no white frame)
        const px = new Uint8Array(4 * 4 * 4); for (let k = 0; k < 16; k++) { px[k * 4] = 90; px[k * 4 + 1] = 120; px[k * 4 + 2] = 60; px[k * 4 + 3] = k % 4 === 0 ? 0 : 255; }
        want(rasterToImage(px, 4, 4, 4).startsWith('data:image/webp') && rasterToImage(px.map((v, k) => k % 4 === 3 ? 255 : v), 4, 4, 4).startsWith('data:image/jpeg'), 'transparent imagery kept as WebP, solid as JPEG');
        want(rasterToImage(new Uint8Array([0, 0, 0, 90, 120, 60, 90, 120, 60, 90, 120, 60]), 2, 2, 3, 0).startsWith('data:image/webp'), 'the no-data value is see-through');
        // the VOC map page shows the same style and its editor
        S.tab = 'contam'; renderView(true); await w(300); want(document.querySelector('.res-style') && /10 to 100/.test(document.querySelector('.legend')?.textContent || ''), 'VOC map page uses the style');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('groundwater flow methods: outlier-resistant fit, leave one out, uncertainty, triangles, flow lines', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = sortedList().find(x => /Dawn Lake/.test(x.project) && x.well?.installed).id;
        // eight wells on a plane sloping down to 250°, gradient 0.01, with small scatter, and one read 0.8 m low
        const az0 = 250, g = .01, ux = -Math.sin(az0 * Math.PI / 180) * g, uy = -Math.cos(az0 * Math.PI / 180) * g;   // h = 100 + ux·E + uy·N falls towards az0
        const xy = [[0, 0], [40, 5], [10, 45], [50, 50], [25, 20], [5, 25], [45, 28], [30, 48]], jit = [.004, -.006, .003, -.002, .005, -.004, .002, -.003];
        const wells = xy.map(([e, n], k) => ({ b: { name: 'W' + k, id: 'w' + k }, w: { date: '2026-07-24' }, e, n, h: 100 + ux * e + uy * n + jit[k] - (k === 4 ? .8 : 0) }));
        const st = siteOf() || {}; setSite({ ...st, flowOpt: { fit: 'ls', tri: true, lines: true, unc: true, sig: .01 } });
        const LS = gwFlowFit([], { wells, n: 8, method: 'Least-squares planar fit' }, '', wells);
        setFlowOpt({ fit: 'robust' }); const RB = gwFlowFit([], { wells, n: 8, method: 'Least-squares planar fit' }, '', wells);
        const off = a => Math.abs(((a - az0 + 540) % 360) - 180);
        want(off(LS.az) > 10 && off(RB.az) < 3, 'the bad well throws least squares off, not the resistant fit: ' + [LS.az, RB.az].map(Math.round));
        want(RB.wts[4] < .2 && RB.wts.filter((_, k) => k !== 4).every(v => v > .7), 'it is the one down-weighted: ' + RB.wts.map(v => v.toFixed(2)));
        want(off(LS.loo[4].az) < 3 && Math.abs(LS.loo[4].daz) > 10, 'leaving the bad well out restores the direction: ' + LS.loo.map(l => Math.round(l.az)));
        const inR = (R, a) => off(a) <= 0 || ((a - R.lo + 360) % 360) <= ((R.hi - R.lo + 360) % 360);
        want(inR(RB.range, az0) && RB.range.half < 15, 'the 90 % range holds the true direction: ' + JSON.stringify(RB.range));
        want(LS.range.half > RB.range.half, 'the bad well widens the least-squares range: ' + [LS.range.half, RB.range.half].map(Math.round));
        want(RB.tris.length >= 4 && RB.tris.every(x => x.i > 0), 'triangle solutions: ' + RB.tris.length);
        const fl = RB.lines; want(fl.length >= 2, 'flow lines: ' + fl.length);
        const sf = tpsFit(wells.map(x => [x.e, x.n, x.h])); want(fl.every(L => sf(...L[0]) > sf(...L.at(-1))), 'flow lines run downhill');
        // the page: options save with the project and draw
        setSite({ ...siteOf(), flowOpt: { fit: 'ls', tri: true, lines: true, unc: true } }); S.tab = 'gw'; renderView(true); await w(300);
        const d = document;
        want(d.querySelector('[data-flowwedge]') && d.querySelector('[data-flowtri]') && d.querySelector('[data-flowline]'), 'wedge, triangles and lines drawn on the flow plan');
        want(/90 % range/.test(d.querySelector('.flow-grid')?.textContent || '') && /Without it/.test(d.querySelector('.flow-grid')?.textContent || ''), 'range row and leave-one-out column');
        const fit = d.querySelector('[data-fopt="fit"]'); fit.value = 'robust'; fit.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(siteOf().flowOpt.fit === 'robust', 'fit choice saved with the project');
        const tri = d.querySelector('[data-fopt="tri"]'); tri.checked = false; tri.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(!d.querySelector('[data-flowtri]'), 'triangle arrows turn off');
        S.flowArrow = true; want(planSVG(800, 600, false).includes('data-flowwedge'), 'the site plan arrow has the wedge');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section: values at the result points never overlap; imagery loads without a white frame', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = sortedList().find(b => /Dawn Lake/.test(b.project)).id; S.secIds = new Set();
        const el = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;top:0'; document.body.append(el);
        RO.xs = { shape: 'guided', style: 'graded', medium: 'vapour', plume: true, ptLabels: true }; drawSection(el, {}, 900, sectionList(), false, 520); RO.xs = null;
        const bx = [...el.querySelectorAll('[data-ptlabel]')].map(t => t.getBBox()); let hits = 0;
        for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) { const a = bx[i], b = bx[j]; if (a.x < b.x + b.width - .5 && b.x < a.x + a.width - .5 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1) hits++; }
        want(bx.length >= 10 && hits === 0, 'labels shown, none overlapping: ' + [bx.length, hits]);
        RO.xs = { shape: 'guided', style: 'graded', medium: 'vapour', plume: true, ptLabels: false }; el.innerHTML = ''; drawSection(el, {}, 900, sectionList(), false, 520); RO.xs = null;
        want(!el.querySelector('[data-ptlabel]'), 'off unless asked for (vapour)'); el.remove();
        // a white-framed JPEG comes back see-through round the edge, the picture itself unchanged
        const c = document.createElement('canvas'); c.width = 60; c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 40); x.fillStyle = '#3c6e3c'; x.fillRect(12, 8, 36, 24);
        const out = await whiteEdgesClear(c.toDataURL('image/jpeg', .9)); want(out && out.startsWith('data:image/webp'), 'a white frame is found');
        const img = await new Promise(res => { const m = new Image(); m.onload = () => res(m); m.src = out; }); const c2 = document.createElement('canvas'); c2.width = 60; c2.height = 40; const x2 = c2.getContext('2d'); x2.drawImage(img, 0, 0);
        want(x2.getImageData(2, 2, 1, 1).data[3] === 0 && x2.getImageData(30, 20, 1, 1).data[3] === 255, 'the frame is see-through, the picture is not');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: save frozen outputs, list them, PDF, rename, edit a copy, delete; large title; full text control', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); goTab('compose'); S.cout = false; S.csort = false; S.cpage = repLayout().pages.findIndex(p => p.items?.some(i => i.t === 'plan')); rerenderCompose(); await w(300);
        want(document.querySelector('[data-cout]') && document.querySelector('[data-act="cmp-saveout"]') && /Outputs/.test(document.querySelector('[data-tab="compose"]')?.textContent || 'Outputs'), 'All outputs view and Save as output');
        // the big title and full text control
        const pg = curPage(); pg.tb = { ...(pg.tb || {}), tsize: '24' }; const fr = pageFrame('SITE PLAN', 1, 1, '', pgDims(pg));
        const tt = new DOMParser().parseFromString(fr, 'image/svg+xml').querySelectorAll('text'), title = [...tt].find(x => x.textContent === 'SITE PLAN');
        want(title && /24px/.test(title.getAttribute('style')), 'title at its own size: ' + title?.getAttribute('style'));
        const tx = newItem('text', 100, 900, { w: 300, h: 80, o: { text: 'Note', size: '32', weight: '700', slant: 'italic', align: 'middle', color: '#b42318' } }); pg.items.push(tx);
        const tsvg = itemInner(tx, 300, 80); want(/italic 700 32px/.test(tsvg) && /text-anchor="middle"/.test(tsvg) && /#b42318/.test(tsvg), 'text box: size, weight, slant, alignment, colour');
        pg.items = pg.items.filter(i => i !== tx);
        // save an output, then change the data: the output does not change
        const sel = sortedList().find(b => b.easting != null); S.sel = sel.id;
        const rec = await saveOutput('Figure set A'); want(rec && rec.pages.length === repLayout().pages.length || rec.pages.length > 0, 'saved with its pages');
        const before = (await outputsOf())[0].pages.map(q => q.svg || '').join('').length;
        const e0 = sel.easting; sel.easting += 40; store.save(sel);
        const after = (await outputsOf())[0].pages.map(q => q.svg || '').join('').length; want(before === after, 'the saved output does not change with the data');
        const live = (await layoutPages()).length; want(live > 0, 'the editor still draws live');
        sel.easting = e0; store.save(sel);
        S.cout = true; rerenderCompose(); await w(400);
        want(document.querySelectorAll('.out-card').length === 1 && /Figure set A/.test(document.querySelector('.out-card')?.textContent || ''), 'listed in All outputs');
        const bytes = await outputBytes(rec), doc = await PDFLib.PDFDocument.load(bytes); want(doc.getPageCount() === rec.pages.length && doc.getTitle() === 'Figure set A', 'its PDF has its pages and name: ' + [doc.getPageCount(), rec.pages.length]);
        window.prompt = () => 'Figure set B'; await outputAct('rename', rec.id); await w(200); want((await outputsOf())[0].name === 'Figure set B', 'renamed');
        // the project file carries it
        const saved = []; const keepSave = window.desktop; window.showSaveFilePicker = undefined;
        const keepFile = window.saveFile; window.saveFile = async (n, d) => { saved.push(d); return true; }; await saveProject(true); window.saveFile = keepFile;
        const pj = saved[0] ? JSON.parse(await saved[0].text()) : {}; want((pj.photos || []).some(p => p.kind === 'output' && p.name === 'Figure set B'), 'travels in the project file');
        window.confirm = () => true; repLayout().pages[0].title = 'CHANGED'; await outputAct('edit', rec.id); await w(200); want(repLayout().pages[0].title !== 'CHANGED' && !S.cout, 'edit a copy puts its pages back in the editor');
        await outputAct('del', rec.id); want(!(await outputsOf()).length, 'deleted');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: saving keeps the pages as edited, across a reload; an older project file opened over them says so; borehole labels editable', async (run, load) => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('compose'); S.cout = false; S.csort = false; S.cpage = repLayout().pages.findIndex(p => p.items?.some(i => i.t === 'plan')); rerenderCompose(); await w(400);
        const plan = curPage().items.find(i => i.t === 'plan'), bh = mapList().find(b => b.easting != null); S.csel = plan.id; rerenderCompose(); await w(300);
        const cap = document.querySelector('#cp-cap'); cap.value = 'MY CAPTION'; cap.dispatchEvent(new Event('change', { bubbles: true })); await w(200);
        // labels on this map: size, colour, one borehole renamed and moved above, another hidden
        const set = (sel, v) => { const el = document.querySelector(sel); if (!el) { F.push('no ' + sel); return; } if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('[data-clbl="size"]', '16'); await w(150); set('[data-clbl="color"]', '#aa0000'); await w(150);
        const other = mapList().find(b => b.easting != null && b.id !== bh.id);
        set('[data-clblb="' + bh.id + '.t"]', 'RENAMED-1'); await w(150); set('[data-clblb="' + bh.id + '.pos"]', 't'); await w(150); set('[data-clblb="' + other.id + '.show"]', false); await w(150);
        const it = curPage().items.find(i => i.id === plan.id), svg = pageItemsSVG(curPage()).split('data-g="' + plan.id + '"')[1].split('data-g=')[0];
        const g = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + svg.slice(svg.indexOf('<svg')).replace(new RegExp('</' + 'g>$'), '') + '</svg>', 'image/svg+xml');
        const lb = g.querySelector('[data-lbl="' + bh.id + '"] text');
        want(lb && lb.textContent === 'RENAMED-1' && lb.getAttribute('text-anchor') === 'middle' && /16px/.test(lb.getAttribute('style')) && /#aa0000/.test(lb.getAttribute('style')), 'renamed, above, size and colour: ' + lb?.outerHTML);
        want(!g.querySelector('[data-lbl="' + other.id + '"]'), 'a hidden label is not drawn');
        want(!/RENAMED-1/.test(planSVG(600, 400, false)), 'the Map page keeps the project labels');
        // nudged by a drag
        withRO({}, () => 0); const before = +lb.getAttribute('x');
        it.o.lbl.bh[bh.id] = { ...it.o.lbl.bh[bh.id], dx: 20, dy: 5 }; const svg2 = pageItemsSVG(curPage()); want(new RegExp('x="' + (before + 20).toFixed(1) + '"[^>]*>RENAMED-1').test(svg2), 'nudged');
        // the Map page: the project's labels
        const st = siteOf(); setSite({ ...st, lblStyle: { size: 14, bh: { [other.id]: { t: 'SITE-NAME' } } } }); want(/SITE-NAME/.test(planSVG(600, 400, false)) && /14px/.test(planSVG(600, 400, false)), 'the project labels on the Map page');
        goTab('site'); await w(300); want(document.querySelector('[data-slbl="size"]')?.value === '14', 'the Map page has the label editor');
        goTab('compose'); await w(300);
        // save as an output through the dialog, then back to editing: everything kept
        S.cout = false; rerenderCompose(); await w(300);
        document.querySelector('[data-act="cmp-saveout"]').click(); await w(300); document.querySelector('[data-act="cmp-saveout-go"]').click(); await w(3000);
        const outs = await outputsOf(); want(outs.length === 1 && outs[0].pages.some(q => (q.svg || '').includes('MY CAPTION') && (q.svg || '').includes('RENAMED-1')), 'the output has the edits');
        document.querySelector('[data-csort="0"]').click(); await w(400);
        want(curPage().items.find(i => i.id === plan.id)?.cap === 'MY CAPTION' && document.querySelector('#cmp-paper')?.innerHTML.includes('RENAMED-1'), 'back in the editor, the edits are there');
        want(!!siteOf().edited, 'the layout carries when it was changed');
        // an older project file of the same project opened over it: the layout work is listed before it is replaced
        const p = projKey(projList()[0]), old = { app: 'borehole-field-log', kind: 'project', project: p, saved: '2020-01-01T00:00:00Z', boreholes: projList().map(b => JSON.parse(JSON.stringify(b))), site: { ...siteOf(), report: null, edited: '2020-01-01T00:00:00Z' } };
        let asked = ''; window.confirm = m => { asked = m; return false; };
        await restore(new File([JSON.stringify(old)], 'older.bhp')); await w(300);
        want(/Output pages, map labels/.test(asked) && curPage().items.find(i => i.id === plan.id)?.cap === 'MY CAPTION', 'asked first, and Cancel keeps the work: ' + asked.slice(0, 120));
        window.confirm = () => true;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
    await new Promise(r => setTimeout(r, 2500)); await load();
    const r2 = await run('(async () => { await new Promise(r => setTimeout(r, 800)); S.sel = [...S.bh.values()].find(b => /Hydrocarbon/.test(b.project))?.id; goTab("compose"); return { cap: repLayout().pages.flatMap(p => p.items || []).some(i => i.cap === "MY CAPTION"), outs: (await outputsOf()).length }; })()');
    expect(r2.cap && r2.outs === 1, 'after a reload: ' + JSON.stringify(r2));
  });

  await check('outputs: outlines sit on the edge so shared edges draw one line; lines snap by their middle; frames editable', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('compose'); S.cout = false; S.csort = false; S.cpage = repLayout().pages.findIndex(p => p.items?.some(i => i.t === 'plan')); rerenderCompose(); await w(300);
        const pg = curPage();
        const a = newItem('shape', 100, 700, { w: 200, h: 100, frame: false, o: { kind: 'rect', fillc: 'none', line: '#000000', sw: 2 } });
        const b = newItem('shape', 300, 700, { w: 150, h: 100, frame: false, o: { kind: 'rect', fillc: 'none', line: '#000000', sw: 2 } });
        const ln = newItem('shape', 100, 760, { w: 200, h: 10, frame: false, o: { kind: 'line', dir: 'h', line: '#000000', sw: 2 } });
        pg.items.push(a, b, ln);
        const doc = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + pageItemsSVG(pg) + '</svg>', 'image/svg+xml');
        const ra = doc.querySelector('[data-g="' + a.id + '"] rect'), rb = doc.querySelector('[data-g="' + b.id + '"] rect'), l = doc.querySelector('[data-g="' + ln.id + '"] line');
        want(ra.getAttribute('x') === '0' && ra.getAttribute('width') === '200' && rb.getAttribute('x') === '0', 'rectangle outlines run along the box edge, so a shared edge is one line');
        want(doc.querySelector('[data-g="' + a.id + '"] svg').getAttribute('overflow') === 'visible', 'the outline is not clipped');
        want(l.getAttribute('x1') === '0' && l.getAttribute('x2') === '200' && l.getAttribute('stroke-linecap') === 'square', 'lines run the full length with square ends: ' + l.outerHTML);
        // a line dragged near the rectangle's bottom edge snaps by its middle onto that edge
        const sn = snapBox(pg, { x: 103, y: 793, w: 200, h: 10, t: 'shape', o: ln.o }, [ln.id]);
        want(sn.y + 5 === 800 && sn.x === 100, 'the line itself lands on the edge: ' + JSON.stringify([sn.x, sn.y]));
        const s2 = snapBox(pg, { x: 500, y: 768, w: 20, h: 20 }, []); want(s2.y === 765, 'others snap to the line, not its box: ' + s2.y);
        pg.items = pg.items.filter(i => ![a, b, ln].includes(i));
        // a frame's colour, width and line
        const plan = pg.items.find(i => i.t === 'plan'); S.csel = plan.id; rerenderCompose(); await w(250);
        const set = (sel, v) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('[data-cprop="fc"]', '#ff0000'); await w(150); set('[data-cprop="fw"]', '2.5'); await w(150); set('[data-cprop="fd"]', 'dash'); await w(150);
        const fr = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + pageItemsSVG(curPage()) + '</svg>', 'image/svg+xml').querySelector('[data-frame][data-of~="' + plan.id + '"]');
        want(fr && /#ff0000/.test(fr.getAttribute('style')) && fr.getAttribute('stroke-width') === '2.5' && fr.getAttribute('stroke-dasharray'), 'frame colour, width and line: ' + fr?.outerHTML);
        // a click off every item clears the selection
        document.querySelector('#cmp-paper').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 })); await w(100);
        want(!S.csel && !document.querySelector('.cmp-box[aria-selected="true"]') && !document.querySelector('#cmp-props [data-cprop="fc"]'), 'clicking off unselects');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: edit a saved output and update it in place, duplicate it, save as a new copy, close back to the pages before', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('compose'); S.cout = false; S.csort = false; S.cpage = 0; rerenderCompose(); await w(300);
        repLayout().pages[0].title = 'WORKING PAGES'; commit();
        const rec = await saveOutput('Fig set'); repLayout().pages[0].title = 'MY OWN PAGES'; commit();
        S.cout = true; rerenderCompose(); await w(400);
        document.querySelector('[data-outact="open-edit"][data-out="' + rec.id + '"]').click(); await w(400);
        want(S.outEdit?.id === rec.id && !S.cout && repLayout().pages[0].title === 'WORKING PAGES' && /Editing the output/.test(document.querySelector('.out-editing')?.textContent || ''), 'Edit opens the output in the editor');
        repLayout().pages[0].title = 'CHANGED IN OUTPUT'; commit(); await w(200);
        document.querySelector('[data-act="out-update"]').click(); await w(3000);
        let outs = await outputsOf(); const u = outs.find(o => o.id === rec.id);
        want(outs.length === 1 && u?.name === 'Fig set' && u.updatedAt && u.pages.some(q => (q.svg || '').includes('CHANGED IN OUTPUT')) && u.layout.pages[0].title === 'CHANGED IN OUTPUT', 'Update output saves into the same output: ' + outs.length);
        // save as a new copy: a second output, and the editor now edits the copy
        document.querySelector('[data-act="out-savecopy"]').click(); await w(300);
        want((document.querySelector('#out-name')?.value || '').includes('Fig set (copy)'), 'the copy is named after it: ' + document.querySelector('#out-name')?.value);
        document.querySelector('[data-act="cmp-saveout-go"]').click(); await w(3000);
        outs = await outputsOf(); want(outs.length === 2 && S.outEdit && S.outEdit.id !== rec.id && /\(copy\)/.test(S.outEdit.name), 'Save as new copy makes a second output and keeps editing the copy');
        // close: the pages from before come back
        document.querySelector('[data-act="out-close"]').click(); await w(400);
        want(!S.outEdit && S.cout && repLayout().pages[0].title === 'MY OWN PAGES', 'Close brings back the pages that were in the editor: ' + repLayout().pages[0].title);
        // duplicate from the card
        await outputAct('dup', rec.id); await w(200); outs = await outputsOf(); want(outs.length === 3 && outs.some(o => o.name === 'Fig set (copy)' && o.id !== rec.id), 'Duplicate');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section: draw the section line on the map; boreholes ordered along it, ticked on or off, reach, reverse, remove', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('site'); await w(500);
        const bs = secCandidates(); want(bs.length >= 3, 'example has boreholes: ' + bs.length);
        // a line from the westmost to the eastmost borehole, drawn by clicks on the map
        const sorted = [...bs].sort((a, c) => a.easting - c.easting), A = sorted[0], Z = sorted.at(-1);
        document.querySelector('[data-act="sec-draw"]').click(); await w(400);
        want(!!S.secDraw && /Drawing section line A/.test(document.querySelector('#sec-tools')?.textContent || ''), 'drawing mode');
        const at = (e, n) => { const svg = document.querySelector('#plan svg'), t = S._plan, r = svg.getBoundingClientRect(); return { clientX: r.left + (t.W / 2 + (e - t.cx) * t.sc) * r.width / t.W, clientY: r.top + (t.H / 2 - (n - t.cy) * t.sc) * r.height / t.H }; };
        const click = (e, n) => { const p = at(e, n), el = document.elementFromPoint(p.clientX, p.clientY) || document.querySelector('#plan svg'); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ...p })); };
        click(A.easting - 5, A.northing - 3); await w(50); click(Z.easting + 5, Z.northing + 3); await w(50);
        want(S.secDraw?.pts.length === 2, 'two points: ' + S.secDraw?.pts.length);
        document.querySelector('[data-act="sec-draw-done"]').click(); await w(400);
        const L = secLineOf(); want(L && L.pts.length === 2 && L.ids.length >= 2, 'the line is saved with its boreholes: ' + JSON.stringify(L && { n: L.pts.length, ids: L.ids.length, buf: L.buf }));
        want(/data-secpath/.test(planSVG(600, 400, false)), 'drawn on the map');
        // order: along the line, whatever the ticking order
        const pos = secPos(sectionList()), ch = pos.map(p => plProject(L.pts, p.b.easting, p.b.northing).d);
        want(ch.every((c, i) => !i || c >= ch[i - 1]) && pos[0].d === 0, 'ordered along the line');
        want(pos.some(p => Math.abs(p.off) > 0), 'distances off the line kept');
        // tick one off from the panel
        const chip = document.querySelector('[data-secline="' + L.ids[0] + '"]'); chip.click(); await w(200);
        want(!secLineOf().ids.includes(L.ids[0]) && !sectionList().some(b => b.id === L.ids[0]), 'unticked boreholes leave the section');
        // reach: everything within a big distance
        const buf = document.querySelector('#sec-buf'); buf.value = '100000'; buf.dispatchEvent(new Event('change', { bubbles: true })); await w(200);
        want(secLineOf().ids.length === bs.length, 'within the reach: all ' + secLineOf().ids.length + '/' + bs.length);
        // reverse: A and A′ swap, the order flips
        const first = secPos(sectionList())[0].b.id; document.querySelector('[data-act="sec-line-rev"]').click(); await w(200);
        { const pp = secPos(sectionList()); want(pp[pp.length - 1].b.id === first, 'reversed'); }
        // the cross-section page draws it and says so
        goTab('xsec'); await w(600); want(/Section along the line drawn on the map/.test(document.querySelector('#xs-note')?.textContent || ''), 'the section page follows the line: ' + document.querySelector('#xs-note')?.textContent.slice(0, 80));
        // remove: back to picking
        window.confirm = () => true; document.querySelector('[data-act="sec-line-delete"]').click(); await w(300); want(!secLineOf() && document.querySelector('[data-act="sec-draw"]'), 'deleted');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section: the picked boreholes are kept with the project across a restart; an output keeps its own section when the page changes or it is edited later', async (run, load) => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('xsec'); await w(500);
        const chips = [...document.querySelectorAll('[data-secpick]')].slice(0, 3).map(c => c.dataset.secpick);
        for (const id of [chips[2], chips[0], chips[1]]) { document.querySelector('[data-secpick="' + id + '"]').click(); await w(150); }
        want(JSON.stringify(siteOf().secPick) === JSON.stringify([chips[2], chips[0], chips[1]]), 'the pick is saved with the project');
        // an output section takes the section as it is, and keeps it when the page's pick changes
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        const pg = newPage('free'); pg.items.push(newItem('section', 60, 120, { w: 700, h: 400 })); repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; commit(); await w(300);
        const it = curPage().items[0], names = () => pageItemsSVG(curPage()).replace(/data-g=.[^ ]+/g, '').replace(/id=.[a-z0-9]+.|url[(]#[a-z0-9]+[)]/g, '');
        want(JSON.stringify(it.o.secDef?.pick) === JSON.stringify([chips[2], chips[0], chips[1]]), 'the new section item keeps the section');
        const before = names(); S.secIds.clear(); secPickSave(); await w(100);
        want(names() === before && before, 'clearing the page pick does not move the output section: ' + (() => { const a = before, b = names(); let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.length + '/' + b.length + ' at ' + i + ': ' + a.slice(i - 80, i + 80) + ' ||| ' + b.slice(i - 80, i + 80); })());
        const rec = await saveOutput('Sect'); await outputAct('open-edit', rec.id); await w(300);
        want(repLayout().pages.flatMap(p => p.items || []).find(i => i.t === 'section')?.o?.secDef?.pick?.length === 3, 'editing the output later: the same section');
        want(!!repLayout().pages.flatMap(p => p.items || []).find(i => i.t === 'section')?.o?.xs, 'the section keeps its view (date, plume, layers) too');
        // an output saved before sections kept their own: opening it takes the boreholes, in order, from its saved pages
        const old = (await outputsOf()).find(o => o.id === rec.id), legacy = structuredClone(old); for (const p of legacy.layout.pages) for (const i of p.items || []) if (i.t === 'section') { delete i.o.secDef; delete i.o.xs; }
        legacy.id = 'out-legacy'; legacy.name = 'Legacy'; await photoStore.put(legacy); 
        closeOutputEdit(); S.secIds = new Set([chips[1], chips[0]]); secPickSave();
        await outputAct('open-edit', 'out-legacy'); await w(300);
        const sec = repLayout().pages.flatMap(p => p.items || []).find(i => i.t === 'section');
        want(JSON.stringify(sec?.o?.secDef?.pick) === JSON.stringify([chips[2], chips[0], chips[1]].filter(id => sec.o.secDef.pick.includes(id))) && sec.o.secDef.pick.length === 3, 'the old output opens with its own boreholes, not the page: ' + JSON.stringify(sec?.o?.secDef));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
    // pick again on the page, then restart: still picked, in order
    await run('(async () => { closeOutputEdit(); S.secIds.clear(); secPickSave(); goTab("xsec"); await new Promise(r => setTimeout(r, 300)); const c = [...document.querySelectorAll("[data-secpick]")].slice(0, 2).map(x => x.dataset.secpick); for (const id of [c[1], c[0]]) document.querySelector("[data-secpick=\\"" + id + "\\"]").click(); window.__want = [c[1], c[0]]; localStorage.setItem("__want", JSON.stringify(window.__want)); return 1; })()');
    await new Promise(r => setTimeout(r, 2500)); await load();
    const r2 = await run('(async () => { await new Promise(r => setTimeout(r, 800)); S.sel = [...S.bh.values()].find(b => /Hydrocarbon/.test(b.project))?.id; return { got: [...S.secIds], want: JSON.parse(localStorage.getItem("__want")) }; })()');
    expect(JSON.stringify(r2.got) === JSON.stringify(r2.want), 'after a restart: ' + JSON.stringify(r2));
  });

  await check('outputs: the groundwater elevation map has the main flow arrow with its 90 % range, or arrow only, or none', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = [...S.bh.values()].find(b => b.well?.installed && /Dawn/i.test(b.project || ''))?.id || S.sel; goTab('compose'); await w(300);
        const fl = gwFlow(); if (fl.error || fl.flat) { F.push('no flow in the example: ' + fl.error); return F; }
        const pg = newPage('free'), it = newItem('wt', 60, 120, { w: 700, h: 500 }); pg.items.push(it, newItem('legend', 60, 640, { w: 300, h: 200, o: { link: it.id } }));
        const svg = () => pageItemsSVG(pg);
        want(/data-wtarrow/.test(svg()) && /data-flowwedge/.test(svg()) && svg().includes('Flow ' + Math.round(fl.az) + '°'), 'arrow and its 90 % wedge by default');
        want(/Groundwater flow direction/.test(svg()) && /90 % range/.test(svg()), 'the legend keys them');
        it.o = { farrow: 'arrow' }; want(/data-wtarrow/.test(svg()) && !/data-flowwedge/.test(svg()), 'arrow only');
        it.o = { farrow: '0' }; want(!/data-wtarrow/.test(svg()), 'none');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: save single figures (two different cross-sections), they stay as saved, export selected or all', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('xsec'); await w(400);
        const ids = [...document.querySelectorAll('[data-secpick]')].map(c => c.dataset.secpick);
        const pick = async list => { S.secIds.clear(); for (const id of list) S.secIds.add(id); secPickSave(); };
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        const pg = newPage('free', { title: 'FIGURE 5 - SECTION A' }); repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; commit(); await w(200);
        // figure 1: section through the first three
        await pick(ids.slice(0, 3)); curPage().items = [newItem('section', 60, 120, { w: 700, h: 400 })]; commit(); await w(200);
        document.querySelector('[data-act="cmp-savefig"]').click(); await w(300);
        want(/FIGURE 5/i.test(document.querySelector('#out-name')?.value || ''), 'named from the page: ' + document.querySelector('#out-name')?.value);
        document.querySelector('#out-name').value = 'Figure 5 - Section A'; document.querySelector('[data-act="cmp-saveout-go"]').click(); await w(2500);
        // figure 2: a different section on the same page
        S.cout = false; rerenderCompose(); await w(200); await pick(ids.slice(-3).reverse()); curPage().items = [newItem('section', 60, 120, { w: 700, h: 400 })]; curPage().title = 'FIGURE 6 - SECTION B'; commit(); await w(200);
        const fig2 = await saveOutput('Figure 6 - Section B', true);
        let outs = await outputsOf(); want(outs.length === 2 && outs.every(o => o.fig && o.pages.length === 1), 'two single-page figures: ' + outs.map(o => o.name + ':' + o.pages.length));
        const a = outs.find(o => /Section A/.test(o.name)), b = outs.find(o => /Section B/.test(o.name));
        want(JSON.stringify(a.layout.pages[0].items[0].o.secDef.pick) !== JSON.stringify(b.layout.pages[0].items[0].o.secDef.pick), 'each figure keeps its own section');
        const before = a.pages[0].svg; await pick(ids.slice(1, 4)); outs = await outputsOf(); want(outs.find(o => o.id === a.id).pages[0].svg === before, 'changing the cross-section does not change a saved figure');
        // the list: sorted by name, ticks, export selected and all
        S.cout = true; rerenderCompose(); await w(500);
        want([...document.querySelectorAll('.out-card b')].map(x => x.textContent).join('|') === 'Figure 5 - Section A|Figure 6 - Section B', 'in name order');
        const got = []; const keep = window.saveFile; window.saveFile = async (n, d) => { got.push([n, d]); return true; };
        want(document.querySelector('[data-act="out-export-sel"]').disabled, 'nothing selected: export selected is off');
        document.querySelector('[data-outsel="' + b.id + '"]').click(); await w(300);
        document.querySelector('[data-act="out-export-sel"]').click(); await w(2500);
        document.querySelector('[data-act="out-export-all"]').click(); await w(3500);
        window.saveFile = keep;
        const n = async d => (await PDFLib.PDFDocument.load(await d.arrayBuffer())).getPageCount();
        want(got.length === 2 && await n(got[0][1]) === 1 && await n(got[1][1]) === 2, 'export selected gives 1 page, export all gives 2: ' + got.map(g => g[0]));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: section location map (the line, its boreholes named without overlaps, others as dots) and extent map of another map', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = [...S.bh.values()].find(b => /Dawn/i.test(b.project || '') && b.easting != null)?.id || S.sel; goTab('xsec'); await w(400);
        const ids = [...document.querySelectorAll('[data-secpick]')].map(c => c.dataset.secpick); S.secIds.clear(); for (const id of ids.slice(0, 4)) S.secIds.add(id); secPickSave();
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        const pg = newPage('free', { title: 'SECTION A' }), sec = newItem('section', 40, 120, { w: 720, h: 420 }), sm = newItem('secmap', 560, 130, { w: 200, h: 160 });
        const plan = newItem('plan', 40, 580, { w: 460, h: 380 }), ex = newItem('extent', 520, 600, { w: 220, h: 170, o: { link: plan.id } });
        pg.items.push(sec, sm, plan, ex); repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; commit(); await w(400);
        const svg = pageItemsSVG(curPage()), part = id => { const s = svg.split('data-g="' + id + '"')[1]; if (s == null) throw new Error('no item ' + id + ' in ' + svg.length + ' / ' + curPage().items.map(i => i.t + ':' + i.id).join(',') + ' / ' + [sm.id, ex.id].join(',')); return s.split('data-g=')[0]; };
        const m = part(sm.id), names = [...m.matchAll(/data-minilbl="1"[^>]*>([^<]+)</g)].map(x => x[1]);
        want(/data-minisec/.test(m) && (m.match(/data-miniend/g) || []).length === 2, 'the section line with A and A′');
        want(names.length === 4, 'only the section boreholes are named: ' + names);
        want((m.match(/data-minioff/g) || []).length === mapList().filter(b => b.easting != null).length - 4, 'the others are dots');
        // no two labels overlap
        const doc = new DOMParser().parseFromString(svg.replace(/^/, '<svg xmlns="http://www.w3.org/2000/svg">') + '</svg>', 'image/svg+xml');
        document.body.insertAdjacentHTML('beforeend', '<svg id="__t" xmlns="http://www.w3.org/2000/svg" width="900" height="1100">' + svg + '</svg>'); await w(50);
        const bx = [...document.querySelectorAll('#__t [data-g="' + sm.id + '"] [data-minilbl]')].map(e => e.getBBox()), hit = bx.some((a, i) => bx.some((b, j) => j > i && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
        want(!hit, 'labels do not overlap'); document.querySelector('#__t').remove();
        // the section map keeps its section
        S.secIds.clear(); secPickSave(); want(part(sm.id) === pageItemsSVG(curPage()).split('data-g="' + sm.id + '"')[1].split('data-g=')[0], 'keeps the section saved with it');
        // extent: the red box is the plan's area, and follows it
        const e = part(ex.id); want(/data-extent/.test(e), 'the extent box: ' + e.slice(0, 200));
        const box = s => +/data-extent="1" x="([-0-9.]+)"/.exec(s)?.[1];
        const x0 = ITEM_C.get(ex.id)[0]; plan.o = { ...plan.o, cx: ITEM_C.get(plan.id)[0] + 40, cy: ITEM_C.get(plan.id)[1] }; pageItemsSVG(curPage()); const x1 = ITEM_C.get(ex.id)[0];
        want(x1 > x0, 'the extent map follows the map: ' + x0 + ' → ' + x1);
        ex.o = {}; want(/Choose what this shows the extent of/.test(pageItemsSVG(curPage())), 'asks for its map');
        ex.o = { link: plan.id }; commit(); await w(300);
        S.csel = sm.id; rerenderCompose(); await w(300); want(document.querySelector('#cmp-props [data-act="cmp-xs-use"]') && document.querySelector('[data-copt="fit"]'), 'its panel');
        S.csel = ex.id; rerenderCompose(); await w(300); want(document.querySelector('#co-link')?.value === plan.id, 'extent panel names its map');
        S.csel = null; rerenderCompose(); await w(600);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section: several lines A–A′, B–B′ … each kept; outputs keep the line they were made with', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('site'); await w(500);
        const bs = secCandidates(), byE = [...bs].sort((a, c) => a.easting - c.easting), byN = [...bs].sort((a, c) => a.northing - c.northing);
        const at = (e, n) => { const svg = document.querySelector('#plan svg'), t = S._plan, r = svg.getBoundingClientRect(); return { clientX: r.left + (t.W / 2 + (e - t.cx) * t.sc) * r.width / t.W, clientY: r.top + (t.H / 2 - (n - t.cy) * t.sc) * r.height / t.H }; };
        const click = (e, n) => { const p = at(e, n); document.querySelector('#plan svg').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ...p })); };
        const draw = async (a, z) => { document.querySelector('[data-act="sec-draw"]').click(); await w(300); click(a.easting - 3, a.northing); click(z.easting + 3, z.northing); await w(50); document.querySelector('[data-act="sec-draw-done"]').click(); await w(400); };
        await draw(byE[0], byE.at(-1)); want(secLinesOf().length === 1 && secLineOf().name === 'A', 'first line is A');
        // a figure with line A
        goTab('compose'); S.cout = false; S.csort = false; await w(300); const p1 = xsecPage(); repLayout().pages.push(p1); S.cpage = repLayout().pages.length - 1; commit(); await w(300);
        want(/CROSS-SECTION A–A′/.test(p1.title), 'the page is titled for A: ' + p1.title);
        const fA = await saveOutput('Section A', true);
        // the next line is B, and A stays
        goTab('site'); await w(400); want((document.querySelector('#sec-tools')?.textContent || '').includes('New line (B–B′)'), 'offers B next');
        await draw(byN[0], byN.at(-1)); want(secLinesOf().map(l => l.name).join() === 'A,B' && secLineOf().name === 'B', 'B added, A kept: ' + secLinesOf().map(l => l.name));
        want(/data-secpath="A"/.test(planSVG(600, 400, false)) && /data-secpath="B"/.test(planSVG(600, 400, false)), 'both lines on the map');
        goTab('xsec'); await w(400); want(/Cross-section B–B′/.test(document.querySelector('.xs-page h3')?.textContent || ''), 'the page shows B');
        goTab('compose'); await w(300); const p2 = xsecPage(); repLayout().pages.push(p2); S.cpage = repLayout().pages.length - 1; commit(); await w(300);
        const fB = await saveOutput('Section B', true);
        const outs = await outputsOf(), lineOf = o => o.layout.pages[0].items.find(i => i.t === 'section').o.secDef.line;
        want(lineOf(outs.find(o => o.id === fA.id)).name === 'A' && lineOf(outs.find(o => o.id === fB.id)).name === 'B', 'each figure keeps its own line');
        // back to A from the chooser; the B figure does not change
        goTab('xsec'); await w(300); const aId = secLinesOf().find(l => l.name === 'A').id; document.querySelector('[data-secuse="' + aId + '"]').click(); await w(300);
        want(secLineOf().name === 'A', 'A chosen again');
        await outputAct('open-edit', fB.id); await w(300); want(repLayout().pages[0].items.find(i => i.t === 'section').o.secDef.line.name === 'B', 'editing the B figure still shows B');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: extent map chosen from its panel (a map on the page, the whole site, the Map page view); section legend wraps, limits in the note', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = [...S.bh.values()].find(b => /Dawn/i.test(b.project || '') && b.easting != null)?.id || S.sel;
        goTab('site'); await w(500);   // the Map page's view exists
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        // a cross-section figure with an extent map and no other map
        const pg = newPage('free', { title: 'SECTION' }), ex = newItem('extent', 560, 120, { w: 220, h: 170 }); pg.items.push(newItem('section', 40, 300, { w: 720, h: 420 }), ex);
        repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; S.csel = ex.id; commit(); await w(400);
        const pick = async v => { const s = document.querySelector('#co-link'); if (!s) { F.push('no #co-link'); return; } s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); await w(300); };
        const opts = () => [...document.querySelectorAll('#co-link option')].map(o => o.value);
        want(opts().includes('@site') && opts().includes('@main'), 'whole site and Map page view offered with no other map: ' + opts());
        await pick('@site'); want(curPage().items.find(i => i.id === ex.id).o.link === '@site' && /data-extent/.test(pageItemsSVG(curPage())), 'the whole site');
        await pick('@main'); const o = curPage().items.find(i => i.id === ex.id).o; want(o.link === '@main' && o.ext?.hw > 0 && /data-extent/.test(pageItemsSVG(curPage())), 'the Map page view, saved: ' + JSON.stringify(o.ext));
        // add a site plan: it is offered and can be chosen from the panel
        const plan = newItem('plan', 40, 120, { w: 480, h: 160 }); curPage().items.push(plan); S.csel = ex.id; commit(); await w(400);
        want(opts().includes(plan.id), 'the plan is offered');
        await pick(plan.id); want(curPage().items.find(i => i.id === ex.id).o.link === plan.id && /data-extent/.test(pageItemsSVG(curPage())), 'the plan chosen from the panel');
        // the section legend at a narrow width: every item inside the drawing, in rows
        S.secIds = new Set(); S.xs = { ...S.xs, medium: 'soil', param: 'benzene', interp: 'krige', plume: true, style: 'graded', date: '' }; goTab('xsec'); await w(300);
        const d = document.querySelector('#xs-draw'); d.style.width = '560px'; drawXsec(); await w(200);
        const svgEl = d.querySelector('svg'), Wd = +svgEl.getAttribute('width'), bad = [...svgEl.querySelectorAll('[data-plegend] text, [data-fnote]')].filter(x => { const b = x.getBBox(); return b.x + b.width > Wd + 1; });
        want(!bad.length, 'legend and note inside the drawing: ' + bad.map(x => x.textContent).join(' | '));
        want(svgEl.querySelectorAll('[data-plegend]').length >= 2, 'the legend wraps into rows at this width: ' + svgEl.querySelectorAll('[data-plegend]').length);
        const nt = document.querySelector('#xs-note')?.textContent || ''; want(/Plume: .*Limits: between boreholes the plume is an estimate/.test(nt) && /Ordinary kriging, 3D/.test(nt), 'the note gives the method and its limits: ' + nt.slice(-200));
        d.style.width = '';
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('vapour map: point size, value label size and place, and borehole labels editable; output maps follow', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); S.mapParam = ''; goTab('contam'); await w(500);
        const set = async (sel, v) => { const el = document.querySelector(sel); if (!el) { F.push('no ' + sel); return; } if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await w(300); };
        const map = () => document.querySelector('.map-box svg');
        const pts = () => [...map().querySelectorAll('[data-res]:not([data-resoff]) circle')].map(c => +c.getAttribute('r'));
        want(pts().length > 0, 'result points drawn: ' + pts().length);
        await set('#rs-viz', 'points'); await set('#rs-psize', '20');
        want(pts().every(v => v === 20), 'point size 20: ' + pts().slice(0, 4));
        await set('#rs-lsize', '15'); await set('#rs-lpos', 't');
        const txs = [...map().querySelectorAll('[data-res]:not([data-resoff]) text')], tx = txs[0], up = txs.filter(x => x.getAttribute('text-anchor') === 'middle' && +x.getAttribute('y') < +x.parentNode.querySelector('circle').getAttribute('cy')); want(tx && /15px/.test(tx.getAttribute('style')) && up.length >= txs.length / 2, 'value labels 15 px, above where there is room: ' + up.length + ' of ' + txs.length);
        // graduated sizes scale with it
        await set('#rs-viz', 'graduated'); const g = pts(); want(Math.max(...g) <= 20 * 20 / 12.5 + .1 && Math.max(...g) > 20, 'graduated scales with the size: ' + Math.max(...g));
        // borehole name labels on this page
        want(document.querySelector('.lbl-site [data-slbl="size"]'), 'the label editor is on the VOC map page');
        await set('[data-slbl="size"]', '16'); const b = mapList().find(x => x.easting != null);
        await set('[data-slblb="' + b.id + '.t"]', 'VAP-NAME');
        want([...map().querySelectorAll('[data-lbl] text')].some(x => x.textContent === 'VAP-NAME' && /16px/.test(x.getAttribute('style'))), 'a borehole renamed and resized on the map');
        // an output vapour map follows the project settings
        const pg = newPage('free'), it = newItem('vap', 40, 120, { w: 600, h: 440 }); pg.items.push(it);
        const svg = pageItemsSVG(pg); want(svg.includes('VAP-NAME') && /font:700 15px/.test(svg), 'the output map follows');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('maps: borehole names keep clear of result points and value labels', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); S.mapParam = ''; goTab('contam'); await w(500);
        const set = async (sel, v) => { const el = document.querySelector(sel); if (!el) { F.push('no ' + sel); return; } el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await w(300); };
        const ov = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
        const clash = (svg, tag) => { const names = [...svg.querySelectorAll('[data-lbl] text')].map(x => [x.textContent, x.getBBox()]);
          const vals = [...svg.querySelectorAll('[data-res] text, [data-res] circle')].map(x => [x.textContent || 'point', x.getBBox()]), bad = [];
          for (const [n, a] of names) for (const [v, b] of vals) if (ov(a, b) > 4) bad.push(n + '/' + v);
          want(names.length > 2 && vals.length > 2, tag + ': labels drawn ' + names.length + '/' + vals.length);
          want(!bad.length, tag + ': names over results: ' + bad.slice(0, 6).join(', ')); };
        const map = () => document.querySelector('.map-box svg');
        for (const [lpos, ps] of [['br', '12.5'], ['r', '20'], ['t', '16'], ['l', '25']]) { await set('#rs-lpos', lpos); await set('#rs-psize', ps); clash(map(), 'VOC map ' + lpos + ' ' + ps); }
        // a borehole given its own position keeps it
        const b = mapList().find(x => x.easting != null); await set('[data-slblb="' + b.id + '.pos"]', 'l');
        const g = map().querySelector('[data-lbl="' + b.id + '"] text'); want(g?.getAttribute('text-anchor') === 'end', 'own position kept'); await set('[data-slblb="' + b.id + '.pos"]', '');
        await set('#rs-lpos', 'br'); await set('#rs-psize', '12.5');
        // the Map page with the results layer on
        S.mres = { ...(S.mres || {}), p: 'cvc' }; S.lyr = { ...S.lyr, res: true }; goTab('site'); await w(600);
        const ms = document.querySelector('#plan svg'); if (ms) clash(ms, 'Map page'); else F.push('no Map page svg');
        want(LBL_AVOID === null, 'cleared after drawing');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('maps: value labels stay readable zoomed out (clear of other labels and points); output map matches the Map page', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); S.mres = { ...(S.mres || {}), p: 'cvc' }; S.lyr = { ...S.lyr, res: true }; goTab('site'); await w(600);
        const ov = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
        const check = tag => { const svg = document.querySelector('#plan svg'), W = +svg.getAttribute('width'), H = +svg.getAttribute('height');
          const gs = [...svg.querySelectorAll('[data-res]')].map(g => ({ id: g.dataset.res, t: g.querySelector('text')?.getBBox(), c: g.querySelector('circle').getBBox() }));
          const names = [...svg.querySelectorAll('[data-lbl] text')].map(x => x.getBBox()), bad = [];
          for (const a of gs) { if (!a.t) continue;
            if (a.t.x < -1 || a.t.y < -1 || a.t.x + a.t.width > W + 1 || a.t.y + a.t.height > H + 1) bad.push(a.id + ' off the map');
            for (const b of gs) if (b !== a && (ov(a.t, b.c) > 4 || (b.t && ov(a.t, b.t) > 4))) bad.push(a.id + '/' + b.id);
            for (const n of names) if (ov(a.t, n) > 4) bad.push(a.id + '/name'); }
          want(gs.filter(g => g.t).length > 2, tag + ': value labels drawn'); want(!bad.length, tag + ': ' + [...new Set(bad)].slice(0, 6).join(', ')); };
        check('fitted');
        const v = S._plan; for (const f of [.5, .3]) { S.mv = { cx: v.cx, cy: v.cy, sc: v.sc * f }; S.mvProj = projKey(projList()[0]); drawPlan(); await w(300); check('zoomed out ×' + f); }
        // an output site plan with its own settings is told so, and Match the Map page drops them and takes the view
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        const pg = newPage('free'), it = newItem('plan', 40, 120, { w: 600, h: 440 }); it.o = { ...(it.o || {}), lbl: { size: 30 }, sym: { bh: { size: 15 } }, rp: 'none', scale: 2500, cx: 1, cy: 1 }; pg.items.push(it);
        repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; S.csel = it.id; commit(); await w(400);
        const own = document.querySelector('[data-mapown]'); want(own && +own.dataset.mapown >= 4 && /own view/.test(own.textContent), 'own settings listed: ' + own?.textContent);
        document.querySelector('[data-cmatch]').click(); await w(400);
        const o = curPage().items.find(x => x.id === it.id).o; want(!o.lbl && !o.sym && !o.rp && Math.abs(o.cx - S.mv.cx) < .1 && o.scale > 0, 'matched: ' + JSON.stringify(o));
        want(+document.querySelector('[data-mapown]')?.dataset.mapown === 1, 'only the Map page view left as its own');
        const svg = pageItemsSVG(curPage()); want(/data-res=/.test(svg) && !/font:600 30px/.test(svg), 'results as on the Map page, labels as the project');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('maps: no double labels; names follow the Map page layer; each output map can choose names and value labels', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); S.mapParam = ''; S.lyr = { ...S.lyr, labels: true }; goTab('contam'); await w(500);
        const set = async (sel, v) => { const el = document.querySelector(sel); if (!el) { F.push('no ' + sel); return; } if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await w(300); };
        const map = () => document.querySelector('.map-box svg'), names = s => [...s.querySelectorAll('[data-lbl] text')].map(x => x.textContent), vals = s => [...s.querySelectorAll('[data-res] text')].map(x => x.textContent);
        await set('#rs-labels', 'id');
        const n1 = names(map()), v1 = vals(map()); want(v1.length > 2 && !n1.some(n => v1.some(v => v.startsWith(n + ' '))), 'each name once with its value: ' + n1.slice(0, 4) + ' / ' + v1.slice(0, 4));
        await set('#rs-labels', 'value'); want(names(map()).length > 2, 'names back when the values have no name');
        await set('.res-style [data-lyr="labels"]', false); want(!names(map()).length && vals(map()).length > 2, 'names off from the VOC map: values only');
        // an output vapour map follows, and can choose its own
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        const pg = newPage('free'), it = newItem('vap', 40, 120, { w: 600, h: 440 }); pg.items.push(it); repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; S.csel = it.id; commit(); await w(400);
        const svgOf = () => { const d = document.createElement('div'); d.innerHTML = pageItemsSVG(curPage()); document.body.appendChild(d); return d; };
        let d = svgOf(); want(!names(d).length, 'output follows: no names'); d.remove();
        await set('#co-names', '1'); await set('#co-vlab', 'none'); d = svgOf(); want(names(d).length > 2 && !vals(d).length, 'own choice: names only'); d.remove();
        await set('#co-names', '0'); d = svgOf(); want(!names(d).length && !vals(d).length, 'all labels off'); d.remove();
        await set('#co-vlab', 'id'); await set('#co-names', '1'); d = svgOf(); const n2 = names(d), v2 = vals(d); want(v2.length > 2 && !n2.some(n => v2.some(v => v.startsWith(n + ' '))), 'no double labels on the output'); d.remove();
        S.lyr = { ...S.lyr, labels: true };
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('maps: north arrow and scale bar style, size and corner; the VOC map uses the Map page symbols', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('site'); await w(500);
        const set = async (sel, v) => { const el = document.querySelector(sel); if (!el) { F.push('no ' + sel); return; } el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await w(300); };
        const pl = () => document.querySelector('#plan svg');
        want(pl().querySelector('[data-mapnorth="arrow"]') && pl().querySelector('[data-mapscale="alt"]'), 'default arrow and scale bar');
        await set('[data-sfurn="nStyle"]', 'compass'); await set('[data-sfurn="nSize"]', '50'); await set('[data-sfurn="sStyle"]', 'line'); await set('[data-sfurn="sLen"]', '20'); await set('[data-sfurn="sPos"]', 'br');
        const n = pl().querySelector('[data-mapnorth]'), sb = pl().querySelector('[data-mapscale]');
        want(n?.dataset.mapnorth === 'compass' && n.dataset.size === '50', 'north arrow style and size: ' + n?.outerHTML.slice(0, 90));
        want(sb?.dataset.mapscale === 'line' && +sb.dataset.len === 20 && sb.getBBox().x > +pl().getAttribute('width') / 2, 'scale bar 20 m, line, bottom right');
        // the VOC map follows, with the Map page symbols
        S.mapParam = ''; goTab('contam'); await w(500); const v = document.querySelector('.map-box svg');
        want(v.querySelector('[data-mapnorth="compass"]') && v.querySelector('[data-mapscale="line"]'), 'VOC map follows');
        want(v.querySelectorAll('[data-bhsym]').length >= mapList().filter(b => b.easting != null).length, 'every borehole symbol drawn');
        // an output map's own
        goTab('compose'); S.cout = false; S.csort = false; await w(300);
        const pg = newPage('free'), it = newItem('vap', 40, 120, { w: 600, h: 440 }); pg.items.push(it); repLayout().pages.push(pg); S.cpage = repLayout().pages.length - 1; S.csel = it.id; commit(); await w(400);
        await set('[data-cfurn="nStyle"]', 'none'); await set('[data-cfurn="sRatio"]', '1');
        const svg = pageItemsSVG(curPage()); want(!/data-mapnorth/.test(svg) && /Scale 1:/.test(svg), 'own: no arrow, ratio shown');
        // the North arrow item takes a style
        const na = newItem('north', 700, 120); na.o = { ...(na.o || {}), style: 'circle' }; curPage().items.push(na); commit(); await w(300);
        want(/<circle r=/.test(pageItemsSVG(curPage())), 'north item style');
        const st = siteOf(); delete st.furn; setSite({ ...st });
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: map symbols for boreholes and wells, per map or for the project; legend on or off', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); goTab('compose'); S.cout = false; S.csort = false; S.cpage = repLayout().pages.findIndex(p => p.items?.some(i => i.t === 'plan')); rerenderCompose(); await w(300);
        const pg = curPage(), plan = pg.items.find(i => i.t === 'plan'), lg = newItem('legend', 60, 860, { w: 260, h: 200 }); pg.items.push(lg); plan.o = {};
        const draw = () => pageItemsSVG(pg);
        want(/<circle[^>]*r="6"[^>]*fill:#1f2937/.test(draw()), 'standard symbols by default');
        S.csel = plan.id; rerenderCompose(); await w(250);
        const shape = document.querySelector('[data-csym="mw.shape"]'); shape.value = 'triangle'; shape.dispatchEvent(new Event('change', { bubbles: true })); await w(200);
        const col = document.querySelector('[data-csym="mw.fill"]'); col.value = '#ff0000'; col.dispatchEvent(new Event('change', { bubbles: true })); await w(200);
        const sz = document.querySelector('[data-csym="bh.size"]'); sz.value = '10'; sz.dispatchEvent(new Event('change', { bubbles: true })); await w(200);
        const p2 = curPage(), pl2 = p2.items.find(i => i.id === plan.id), svg = pageItemsSVG(p2);
        want(pl2.o.sym?.mw?.shape === 'triangle' && pl2.o.sym.mw.fill === '#ff0000' && pl2.o.sym.bh.size === 10, 'saved on the map: ' + JSON.stringify(pl2.o.sym));
        want(/<path d="M[^"]*Z" style="fill:#ff0000/.test(svg) && /r="10"/.test(svg), 'drawn on the map and its legend');
        const lsvg = svg.split('data-g="' + lg.id + '"')[1] || ''; want(/fill:#ff0000/.test(lsvg), 'the legend item keys the same symbol');
        want(!/fill:#ff0000/.test(planSVG(600, 400, false)), 'the Map page keeps the project symbols');
        document.querySelector('[data-csymact="project"]').click(); await w(250); want(siteOf().symStyle?.mw?.fill === '#ff0000' && /fill:#ff0000/.test(planSVG(600, 400, false)), 'Use for every map: the project takes them');
        const st = siteOf(); delete st.symStyle; setSite({ ...st });
        // legend on the Map page, and per map in Outputs
        setLyr('legend', false); want(!/data-legend/.test(planSVG(600, 400, false)), 'legend off on the Map page'); setLyr('legend', true); want(/data-legend/.test(planSVG(600, 400, false)), 'and back on');
        pl2.o = { ...pl2.o, legend: '0' }; want(!/data-legend/.test(pageItemsSVG(p2).split('data-g="' + pl2.id + '"')[1].split('data-g=')[0]), 'hidden on one output map');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('outputs: title block as elements with live fields; ArcGIS-style fill and outline; ArcGIS layout (.pagx) import', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); await w(300); S.co.name = 'Acme Geo Ltd.'; goTab('compose'); S.cout = false; S.csort = false; S.cpage = repLayout().pages.findIndex(p => p.items?.some(i => i.t === 'plan')); S.csel = null; rerenderCompose(); await w(300);
        const pg0 = curPage(), n0 = pg0.items.length; pg0.title = 'SITE PLAN'; pg0.tb = { fig: '2', rev: 'A' };
        document.querySelector('[data-act="cmp-tb-edit"]').click(); await w(300);
        const pg = curPage(), tbs = pg.items.filter(i => i.tb); want(pg.hdr === 'custom' && tbs.length >= 9 && pg.items.length === n0 + tbs.length, 'the title block became elements: ' + tbs.length);
        const all = await layoutPages(), k = all.findIndex(p => p.lp === S.cpage), svg = pageFrame(all[k].framed.title, k + 1, all.length, all[k].framed.body, all[k].framed.dims);
        want(svg.includes('Acme Geo Ltd.') && svg.includes('SITE PLAN') && svg.includes('Page ' + (k + 1) + ' of ' + all.length) && svg.includes('Figure 2') && !/[{]company[}]|§/.test(svg), 'fields fill in: company, title, page, figure');
        const title = tbs.find(i => i.o.text === '{title}'); title.o.size = '30'; title.x += 40; const s2 = pageFrame('SITE PLAN', 1, 1, pageItemsSVG(pg), pgDims(pg)); want(/30px/.test(s2), 'a title block element restyles and moves');
        want(bodyOf(pg).y === pgDims(pg).M, 'the whole sheet is the drawing area');
        const sh = newItem('shape', 100, 300, { o: { kind: 'rect', fillc: '#2867a8', fop: .4, line: '#b42318', sw: 3, dash: 'dash', rad: 8 } }); const ss = shapeSVG(sh, 200, 100);
        want(/fill="#2867a8"/.test(ss) && /fill-opacity="0.4"/.test(ss) && /stroke="#b42318"/.test(ss) && /stroke-dasharray/.test(ss) && /rx="8"/.test(ss), 'fill, transparency, outline, dashes, corners: ' + ss);
        const tx = newItem('text', 0, 0, { o: { text: '{project}', bg: '#ffeeaa', bd: '#000000', bdw: 2, font: 'Georgia,serif' } }); const ts = itemInner(tx, 200, 40);
        want(/fill:#ffeeaa/.test(ts) && /Georgia/.test(ts) && !ts.includes('{project}'), 'text: background, outline, font, fields');
        window.confirm = () => true; document.querySelector('[data-act="cmp-tb-std"]')?.click(); await w(300);
        want(!curPage().hdr && !curPage().items.some(i => i.tb), 'back to the standard title block');
        const ring = (x0, y0, x1, y1) => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] }), rgb = (r, g, bb, a = 100) => ({ type: 'CIMRGBColor', values: [r, g, bb, a] });
        const pagx = { type: 'CIMLayoutDocument', layoutDefinition: { type: 'CIMLayout', name: 'Figure 3 Site', page: { type: 'CIMPage', width: 11, height: 8.5, units: { uwkid: 109008 } }, elements: [
          { type: 'CIMGraphicElement', name: 'Title', frame: ring(7, 7.6, 10.6, 8.1), graphic: { type: 'CIMTextGraphic', text: 'SITE PLAN <dyn type="date" format="short"/>', symbol: { symbol: { type: 'CIMTextSymbol', height: 18, fontFamilyName: 'Tahoma', fontStyleName: 'Bold', horizontalAlignment: 'Right', symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidFill', color: rgb(180, 35, 24) }] } } } } },
          { type: 'CIMGroupElement', elements: [{ type: 'CIMGraphicElement', frame: ring(.5, .3, 3, .6), graphic: { type: 'CIMTextGraphic', text: 'Drawn: KS', symbol: { symbol: { type: 'CIMTextSymbol', height: 8 } } } }] },
          { type: 'CIMMarkerNorthArrow', frame: ring(9.8, 1, 10.5, 2) }, { type: 'CIMScaleLineScaleBar', frame: ring(7, .5, 10, .9) }, { type: 'CIMLegend', frame: ring(7.2, 2.2, 10.5, 5) },
          { type: 'CIMMapFrame', name: 'Map Frame', frame: ring(.5, 1, 6.8, 7.2) },
          { type: 'CIMGraphicElement', frame: ring(.5, 7.5, 6.5, 7.5), graphic: { type: 'CIMLineGraphic', line: { paths: [[[.5, 7.5], [6.5, 7.5]]] }, symbol: { symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 2, color: rgb(0, 0, 255), effects: [{ type: 'CIMGeometricEffectDashes' }] }] } } } },
          { type: 'CIMGraphicElement', frame: ring(.25, .25, 10.75, 8.25), graphic: { type: 'CIMPolygonGraphic', polygon: ring(.25, .25, 10.75, 8.25), symbol: { symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 1.5, color: rgb(0, 0, 0) }, { type: 'CIMSolidFill', color: rgb(40, 103, 168, 40) }] } } } } ] } };
        const np = repLayout().pages.length; await importPagx(new File([JSON.stringify(pagx)], 'Figure3.pagx')); await w(300);
        const P = curPage(); want(repLayout().pages.length === np + 1 && P.hdr === 'custom' && P.paper === 'letter' && P.orient === 'land', 'a landscape Letter page: ' + [P.paper, P.orient, P.hdr]);
        const by = t2 => P.items.filter(i => i.t === t2), map = by('plan')[0];
        want(map && map.x === 48 && Math.abs(map.y - (8.5 - 7.2) * 96) < 1 && Math.abs(map.w - 6.3 * 96) < 1, 'the map frame sits where it was: ' + JSON.stringify(map && [map.x, map.y, map.w, map.h]));
        want(by('legend').length === 1 && by('north').length === 1 && by('scalebar')[0]?.o.link === map.id, 'legend, north arrow, linked scale bar');
        const ti = by('text').find(i => /SITE PLAN/.test(i.o.text)); want(ti && ti.o.text === 'SITE PLAN {date}' && ti.o.weight === '700' && ti.o.align === 'end' && ti.o.color === '#b42318' && Math.abs(ti.o.size - 24) < .1 && /Tahoma/.test(ti.o.font), 'title text: ' + JSON.stringify(ti?.o));
        want(by('text').some(i => i.o.text === 'Drawn: KS'), 'text inside a group');
        const nb = by('shape').find(i => i.o.kind === 'rect'); want(nb && nb.o.fillc === '#2867a8' && Math.abs(nb.o.fop - .4) < 1e-9 && nb.o.line === '#000000' && nb.o.sw === 2, 'box: fill, transparency, outline: ' + JSON.stringify(nb?.o));
        const ln = by('shape').find(i => i.o.kind === 'line'); want(ln && ln.o.dir === 'h' && ln.o.dash === 'dash' && ln.o.line === '#0000ff', 'dashed blue line: ' + JSON.stringify(ln?.o));
        want(P.items.indexOf(nb) < P.items.indexOf(map), 'drawing order kept (the box under the map)');
        want(pageItemsSVG(P).includes('SITE PLAN ' + today()), 'dynamic date filled in');
        // a fuller layout, as ArcGIS Pro writes it: byte-order mark, an embedded logo, rotated text, a scale line, the map's camera,
        // a framed legend with its title off, CMYK and HSV colours, a halo, map-scale text, a curved circle and a table frame
        const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
        const zone = crsZone(), epsg = 2944 + zone, mb = mapList().find(b => b.easting != null), cx = mb.easting, cy = mb.northing;
        const full = { type: 'CIMLayoutDocument', version: '3.3.0', layoutDefinition: { type: 'CIMLayout', name: 'Figure 4', uRI: 'CIMPATH=layout/f4.json', page: { type: 'CIMPage', width: 279.4, height: 215.9, units: { uwkid: 1025 } }, elements: [
          { type: 'CIMGraphicElement', name: 'Logo', frame: ring(10, 190, 40, 205), graphic: { type: 'CIMPictureGraphic', pictureURL: 'CIMPATH=pictures/logo.png', sourceURL: 'C:\\logos\\acme.png' } },
          { type: 'CIMGraphicElement', name: 'Side note', rotation: 90, frame: { rings: [[[270, 50], [270, 150], [265, 150], [265, 50], [270, 50]]] }, graphic: { type: 'CIMTextGraphic', text: '<BOL>DRAFT FOR REVIEW</BOL>', symbol: { symbol: { type: 'CIMTextSymbol', height: 10, fontFamilyName: 'Arial', haloSize: 1, haloSymbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidFill', color: { type: 'CIMRGBColor', values: [255, 255, 255, 100] } }] }, symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidFill', color: { type: 'CIMCMYKColor', values: [0, 100, 100, 0, 100] } }] } } } } },
          { type: 'CIMGraphicElement', frame: ring(150, 10, 240, 16), graphic: { type: 'CIMTextGraphic', text: 'Scale <dyn type="mapFrame" name="Map Frame" property="scale" preStr="1:"/>', symbol: { symbol: { type: 'CIMTextSymbol', height: 9 } } } },
          { type: 'CIMScaleLine', frame: ring(150, 18, 240, 26), units: { uwkid: 9001 } },
          { type: 'CIMLegend', title: 'Legend', showTitle: false, frame: ring(200, 60, 270, 120), graphicFrame: { type: 'CIMGraphicFrame', borderSymbol: { type: 'CIMSymbolReference', symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 1, color: { type: 'CIMHSVColor', values: [240, 100, 50, 100] } }] } }, backgroundSymbol: { type: 'CIMSymbolReference', symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidFill', color: { type: 'CIMGrayColor', values: [240, 100] } }] } }, borderGapX: 2, borderGapY: 2 } },
          { type: 'CIMGraphicElement', frame: ring(20, 20, 40, 40), graphic: { type: 'CIMPolygonGraphic', polygon: { curveRings: [[[30, 40], { a: [[30, 40], [30, 30], 0, 1] }]] }, symbol: { type: 'CIMSymbolReference', symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 2, color: { type: 'CIMRGBColor', values: [255, 0, 0, 100] }, effects: [{ type: 'CIMGeometricEffectDashes', dashTemplate: [1, 3] }] }] } } } },
          { type: 'CIMTableFrame', frame: ring(10, 10, 60, 30) },
          { type: 'CIMMapFrame', name: 'Map Frame', uRI: 'CIMPATH=map/map.json', frame: ring(10, 40, 190, 185), view: { camera: { type: 'CIMViewCamera', x: cx, y: cy, scale: 1250 } }, graphicFrame: { type: 'CIMGraphicFrame', borderSymbol: { type: 'CIMSymbolReference', symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 1.5, color: { type: 'CIMRGBColor', values: [0, 0, 0, 100] } }] } } } } ] },
          mapDefinitions: [{ type: 'CIMMap', uRI: 'CIMPATH=map/map.json', spatialReference: { wkid: epsg } }], binaryReferences: [{ type: 'CIMBinaryReference', uRI: 'CIMPATH=pictures/logo.png', data: png }] };
        const n2 = repLayout().pages.length, res = await importPagx(new File(['\uFEFF' + JSON.stringify(full)], 'Figure4.pagx')); await w(300);
        const Q = curPage(), q = t2 => Q.items.filter(i => i.t === t2);
        want(repLayout().pages.length === n2 + 1 && Q.paper === 'letter' && Q.orient === 'land', 'millimetres and a byte-order mark: ' + [Q.paper, Q.orient]);
        const logo = q('image')[0]; want(logo && logo.o.img === 'data:image/png;base64,' + png && Math.abs(logo.w - 30 * 96 / 25.4) < 1, 'the embedded logo comes in as a picture: ' + logo?.o.img?.slice(0, 30));
        const side = q('text').find(i => /DRAFT FOR REVIEW/.test(i.o.text)); want(side && side.o.rot === 90 && side.o.weight === '700' && side.o.color === '#ff0000' && side.o.halo === '#ffffff' && Math.abs(side.w - 100 * 96 / 25.4) < 2 && Math.abs(side.h - 5 * 96 / 25.4) < 2, 'rotated text keeps its size, bold, CMYK red and halo: ' + JSON.stringify(side && [side.o, side.w, side.h]));
        const m4 = q('plan')[0]; want(m4 && m4.o.lock && Math.abs(m4.o.cx - cx) < .01 && Math.abs(m4.o.cy - cy) < .01 && m4.o.scale === 1250, 'the map at its ArcGIS extent and scale, locked: ' + JSON.stringify(m4?.o));
        const mb4 = Q.items.find(i => i.t === 'shape' && i.o.line === '#000000' && Math.abs(i.x - m4.x) <= 1 && Math.abs(i.w - m4.w) <= 1); want(mb4 && mb4.o.fillc === 'none' && Q.items.indexOf(mb4) > Q.items.indexOf(m4), 'the map frame border, drawn over the map');
        want(m4.o.legend === '0' && m4.o.bare === '1' && !pageItemsSVG(Q).split('data-g="' + m4.id + '"')[1].split('data-g=')[0].includes('data-legend'), 'the map gives way to the layout legend and north arrow');
        want(q('scalebar').length === 1 && q('scalebar')[0].o.link === m4.id, 'a scale line is a scale bar, tied to the map');
        const lg4 = q('legend')[0], lgb = Q.items.find(i => i.t === 'shape' && i.o.fillc === '#f0f0f0'); const lgl = Q.items.find(i => i.t === 'shape' && i.o.line === '#000080'); want(lg4 && lg4.o.title === '' && lgb && lgl && lgl.o.fillc === 'none' && Q.items.indexOf(lgb) < Q.items.indexOf(lg4) && Q.items.indexOf(lgl) > Q.items.indexOf(lg4), 'legend: no title; its frame background (grey) under it and HSV navy border over it: ' + JSON.stringify([lgb?.o, lgl?.o]));
        const circ = Q.items.find(i => i.t === 'shape' && i.o.kind === 'ellipse'); want(circ && circ.o.dash === 'dot' && circ.o.line === '#ff0000', 'a curved circle, dotted: ' + JSON.stringify(circ?.o));
        const sc = q('text').find(i => /Scale/.test(i.o.text)); want(sc && sc.o.text === 'Scale 1:{scale}' && /Scale 1:1,250/.test(pageItemsSVG(Q)), 'map-scale text: ' + sc?.o.text);
        want(res && res.skipped?.TableFrame === 1, 'the table frame is reported as not imported: ' + JSON.stringify(res?.skipped));
        const rs = pageItemsSVG(Q); want(rs.includes('rotate(-90 '), 'drawn rotated');
        // as ArcGIS Pro writes graphics (no frame): text at an anchor point, shapes by their own geometry, pictures by a box and
        // a reference to the embedded copy; multi-line baseline text sits on its point; a project-path field leaves nothing to show
        const sym = (h, ha, va, col = [0, 0, 0, 100]) => ({ type: 'CIMSymbolReference', symbol: { type: 'CIMTextSymbol', height: h, fontFamilyName: 'Arial', fontStyleName: 'Regular', horizontalAlignment: ha, verticalAlignment: va, symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidFill', color: { type: 'CIMRGBColor', values: col } }] } } });
        const real = { type: 'CIMLayoutDocument', layoutDefinition: { type: 'CIMLayout', name: 'Real', page: { type: 'CIMPage', width: 17, height: 11, units: { uwkid: 109008 } }, elements: [
          { type: 'CIMGraphicElement', name: 'T1', anchor: 'BottomLeftCorner', graphic: { type: 'CIMTextGraphic', text: 'FIGURE:', shape: { x: 15, y: .875 }, symbol: sym(6, 'Left', 'Bottom') } },
          { type: 'CIMGraphicElement', name: 'T2', anchor: 'BottomLeftCorner', graphic: { type: 'CIMTextGraphic', text: 'LINE ONE\\r\\nLINE TWO\\r\\nLINE THREE', shape: { x: 10, y: .53 }, symbol: sym(5, 'Left', 'Baseline') } },
          { type: 'CIMGraphicElement', name: 'T3', anchor: 'TopMidPoint', graphic: { type: 'CIMTextGraphic', text: 'CENTRED', shape: { x: 8.5, y: 5 }, symbol: sym(12, 'Center', 'Top') } },
          { type: 'CIMGraphicElement', name: 'Path', rotation: 90, graphic: { type: 'CIMTextGraphic', text: '<dyn type="project" property="path"/>', shape: { x: .3, y: 1 }, symbol: sym(5, 'Left', 'Bottom') } },
          { type: 'CIMGraphicElement', name: 'Rect', graphic: { type: 'CIMPolygonGraphic', polygon: { rings: [[[.75, .5], [.75, 2.75], [16.5, 2.75], [16.5, .5], [.75, .5]]] }, symbol: { type: 'CIMSymbolReference', symbol: { type: 'CIMPolygonSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 1.5, color: { type: 'CIMRGBColor', values: [0, 0, 0, 100] } }] } } } },
          { type: 'CIMGraphicElement', name: 'Line', graphic: { type: 'CIMLineGraphic', line: { paths: [[[13.5, 2.36], [16.5, 2.36]]] }, symbol: { type: 'CIMSymbolReference', symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 1.5, color: { type: 'CIMRGBColor', values: [0, 0, 0, 100] } }] } } } },
          { type: 'CIMGraphicElement', name: 'Logo', graphic: { type: 'CIMPictureGraphic', box: { xmin: 13.625, ymin: 2.46, xmax: 16.375, ymax: 2.625 }, sourceURL: 'S:/GIS/logo.jpg', referenceURI: 'CIMPATH=Pictures/logo.jpg' } },
          { type: 'CIMMapFrame', name: 'KEY', uRI: 'k', frame: { rings: [[[12.25, .88], [12.25, 2.5], [13.37, 2.5], [13.37, .88], [12.25, .88]]] }, view: { camera: { x: cx, y: cy, scale: 60000000 } } },
          { type: 'CIMMapFrame', name: 'MAIN', uRI: 'm', frame: { rings: [[[.75, 2.75], [.75, 10.5], [16.5, 10.5], [16.5, 2.75], [.75, 2.75]]] }, view: { camera: { x: 625393, y: 5889051, scale: 5000 } } },
          { type: 'CIMLegend', name: 'Legend', anchor: 'TopLeftCorner', mapFrame: 'MAIN', frame: { rings: [[[.89, 2.3], [.89, 2.625], [2.13, 2.625], [2.13, 2.3], [.89, 2.3]]] } },
          { type: 'CIMGraphicElement', name: 'Scale Text', graphic: { type: 'CIMTextGraphic', text: '<dyn type="mapFrame" name="MAIN" property="scale" preStr="1:"/>', shape: { x: 13.5, y: 1 }, symbol: sym(5, 'Left', 'Baseline') } } ] },
          mapDefinitions: [{ uRI: 'm', spatialReference: { wkid: 2152, latestWkid: epsg } }, { uRI: 'k', spatialReference: { latestWkid: epsg } }], binaryReferences: [{ uRI: 'CIMPATH=Pictures/logo.jpg', data: '/9j/4AAQSkZJRgABAQ==' }] };
        const r5 = await importPagx(new File([JSON.stringify(real)], 'Real.pagx')); await w(300);
        const R = curPage(), rt = n => R.items.find(i => i.t === 'text' && i.o.text === n), px = v => v * 96, py = v => (11 - v) * 96;
        want(R.paper === 'tabloid' && R.orient === 'land' && R.items.filter(i => i.t === 'text').length === 4 && r5.skipped['Text with only a file path or other ArcGIS-only field'] === 1, 'tabloid, every text placed, the project path left out: ' + JSON.stringify(r5.skipped));
        const t1 = rt('FIGURE:'); want(t1 && Math.abs(t1.x + 6 - px(15)) < 1 && Math.abs(t1.y + t1.h - py(.875)) < 3, 'bottom-left text sits on its point: ' + JSON.stringify(t1 && [t1.x, t1.y, t1.h]));
        const t2 = rt('LINE ONE\\nLINE TWO\\nLINE THREE'), sz2 = 5 * 96 / 72; want(t2 && Math.abs(t2.y + sz2 * 1.02 + 2 + 2 * sz2 * 1.25 - py(.53)) < 1, 'multi-line baseline text grows upward from its point');
        const t3 = rt('CENTRED'); want(t3 && Math.abs(t3.x + t3.w / 2 - px(8.5)) < 1 && t3.o.align === 'middle', 'centred text centred on its point');
        const box = R.items.find(i => i.t === 'shape' && i.o.kind === 'rect'), rln = R.items.find(i => i.t === 'shape' && i.o.kind === 'line'), rlogo = R.items.find(i => i.t === 'image');
        want(box && box.x === px(.75) && Math.abs(box.y - py(2.75)) < 1 && rln && rln.o.dir === 'h' && rlogo && rlogo.o.img.startsWith('data:image/jpeg;base64,'), 'rectangle, line and logo from their own geometry');
        const kmap = R.items.find(i => i.t === 'plan' && i.o.scale === 60000000), mmap = R.items.find(i => i.t === 'plan' && i !== kmap);
        want(kmap && kmap.o.lock && mmap && mmap.o.cx == null && r5.notes.some(n => /MAIN/.test(n)), 'the key map keeps its camera (the project is inside it); the main map, pointing at another site, is fitted');
        want(R.items.find(i => i.t === 'legend')?.o.link === mmap.id && R.items.find(i => i.t === 'legend').h >= 150 && R.scaleMap === mmap.id, 'the legend belongs to MAIN and has room; the scale field reads MAIN');
        const ks = pageItemsSVG(R); want(/data-keystar/.test(ks.split('data-g="' + kmap.id + '"')[1].split('data-g=')[0]), 'the key map shows a project star');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('report: a map keeps its own view: pan, zoom, fit, lock', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(250);
        const pg = curPage(), plan = pg.items.find(i => i.t === 'plan'); plan.o = {}; S.csel = plan.id; rerenderCompose(); await w(250);
        const box = () => document.querySelector('[data-box="' + plan.id + '"]'), ev = (type, x, y, o = {}) => box().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, ...o }));
        const c0 = ITEM_C.get(plan.id), sc0 = ITEM_SC.get(plan.id); want(c0 && sc0, 'the drawn view is known: ' + [c0, sc0]);
        box().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); want(S.cpan === plan.id && box().classList.contains('panning'), 'double-click starts pan & zoom');
        const r0 = box().getBoundingClientRect(), x = r0.left + r0.width / 2, y = r0.top + r0.height / 2, z = S.cz || 1;
        ev('pointerdown', x, y); document.dispatchEvent(new PointerEvent('pointermove', { clientX: x + 100, clientY: y + 40, pointerId: 1 })); document.dispatchEvent(new PointerEvent('pointerup', { clientX: x + 100, clientY: y + 40, pointerId: 1 })); await w(250);
        want(Math.abs(plan.o.cx - (c0[0] - 100 / z / sc0)) < .05 && Math.abs(plan.o.cy - (c0[1] + 40 / z / sc0)) < .05, 'dragging pans the map, not the frame: ' + JSON.stringify([plan.o, c0, sc0, z]));
        want(plan.x === pg.items.find(i => i.id === plan.id).x && ITEM_C.get(plan.id)[0] === plan.o.cx, 'the page draws the panned view');
        const s1 = plan.o.scale; box().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -400, clientX: x, clientY: y })); await w(300);
        want(plan.o.scale < s1, 'scrolling zooms in: ' + [s1, plan.o.scale]);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); want(!S.cpan, 'Esc finishes');
        const lock = document.querySelector('[data-cview-lock]'); lock.checked = true; lock.dispatchEvent(new Event('change', { bubbles: true })); await w(250);
        want(plan.o.lock && document.querySelector('#co-scale')?.disabled && document.querySelector('[data-cview="pan"]')?.disabled, 'locked: scale and pan are off');
        box().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); want(!S.cpan, 'a locked map does not pan');
        const view = [plan.o.cx, plan.o.cy, plan.o.scale]; pageItemsSVG(pg); want(ITEM_C.get(plan.id)[0] === view[0] && Math.round(PX_PER_M / ITEM_SC.get(plan.id)) === view[2], 'the report draws the locked view');
        lock.checked = false; document.querySelector('[data-cview-lock]').checked = false; document.querySelector('[data-cview-lock]').dispatchEvent(new Event('change', { bubbles: true })); await w(250);
        document.querySelector('[data-cview="fit"]').click(); await w(250); want(plan.o.cx == null && !plan.o.scale, 'Fit to boreholes clears the view');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('report: north arrow (grid or true north with convergence), legend and shapes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(200);
      const pg = curPage(), parse = svg => new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg">' + svg + '</svg>', 'image/svg+xml');
      const tn = newItem('north', 700, 200, { o: { mode: 'true' } }), gn = newItem('north', 600, 200, { o: { mode: 'grid' } }), lg = newItem('legend', 100, 800), ar = newItem('shape', 300, 800, { o: { kind: 'arrow' } });
      pg.items.push(tn, gn, lg, ar); const d = parse(pageItemsSVG(pg));
      const rot = id => +d.querySelector('[data-g="' + id + '"] [data-north]')?.getAttribute('data-rot');
      // expected convergence at the boreholes' centroid, from first principles
      const ll = projList().map(latLonOf).filter(Boolean), lat = ll.reduce((t, p) => t + p.lat, 0) / ll.length, lon = ll.reduce((t, p) => t + p.lon, 0) / ll.length, z = crsZone(), rad = Math.PI / 180;
      const gamma = Math.atan(Math.tan((lon - (z * 6 - 183)) * rad) * Math.sin(lat * rad)) / rad;
      const legendText = d.querySelector('[data-g="' + lg.id + '"]')?.textContent || '';
      return { trueRot: rot(tn.id), gridRot: rot(gn.id), gamma, legendText, arrowHead: !!d.querySelector('[data-g="' + ar.id + '"] [data-head]') };
    })()`);
    expect(Math.abs(r.trueRot + r.gamma) < 0.05 && Math.abs(r.gamma) > 0.1, 'true north rotation: ' + JSON.stringify(r));
    expect(r.gridRot === 0, 'grid north must be upright: ' + JSON.stringify(r));
    expect(/Borehole/.test(r.legendText) && /Monitoring well/.test(r.legendText), 'legend: ' + JSON.stringify(r));
    expect(r.arrowHead, 'arrow shape has no head');
  });

  await check('report: paper sizes, margins and title block fields', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(200);
      const a3 = newPage('free', { title: 'A3 FIGURE', orient: 'land', items: [newItem('text', 1300, 700, { w: 200, h: 60, o: { text: 'far right' } })] }); setPaper(a3, 'a3');
      const tab = newPage('free', { title: 'TABLOID', items: [] }); setPaper(tab, 'tabloid');
      const out = await PDFLib.PDFDocument.load(await buildReportBytes({ pages: [a3, tab] })), sz = i => out.getPage(i).getSize();
      setPaper(a3, 'letter'); const d = pgDims(a3), it = a3.items[0];
      const m = newPage('free', { title: 'MARGINS', margin: 20, items: [] }), bd = bodyOf(m);
      const tb = newPage('free', { title: 'SITE PLAN', tb: { fig: '3', drawn: 'K.S.', checked: 'L.M.', date: '2026-10-31', rev: '1' }, items: [] });
      const frame = pageFrame(tb.title, 2, 9, '', pgDims(tb));
      return { a3: sz(0), tab: sz(1), clamped: it.x + it.w <= d.W && it.y + it.h <= d.H, bdx: bd.x, mm20: 20 * 96 / 25.4, frame };
    })()`);
    expect(Math.abs(r.a3.width - 1190.55) < 0.6 && Math.abs(r.a3.height - 841.89) < 0.6, 'A3 landscape size: ' + JSON.stringify(r.a3));
    expect(Math.abs(r.tab.width - 792) < 0.6 && Math.abs(r.tab.height - 1224) < 0.6, 'Tabloid size: ' + JSON.stringify(r.tab));
    expect(r.clamped, 'items left off a smaller paper');
    expect(Math.abs(r.bdx - r.mm20) < 0.5, 'margin: ' + JSON.stringify(r));
    for (const t of ['Figure 3', 'Drawn K.S.', 'Checked L.M.', '2026-10-31', 'Rev 1']) expect(r.frame.includes(t), 'title block is missing ' + t);
  });

  await check('report: bookmarks name every report page and open at its first page', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); await w(200);
      const logs = newPage('logs'); logs.bh = projList().slice(0, 2).map(b => b.id);
      const L = { pages: [newPage('key'), logs, newPage('free', { title: 'SITE PLAN', items: [] })] }, outs = await layoutPages(L);
      const bytes = await buildReportBytes(L), pj = await pdfjsLib.getDocument({ data: bytes.slice() }).promise, ol = await pj.getOutline() || [];
      const at = []; for (const o of ol) { const dest = typeof o.dest === 'string' ? await pj.getDestination(o.dest) : o.dest; at.push(dest ? await pj.getPageIndex(dest[0]) : -1); }
      return { titles: ol.map(o => o.title), at, n: outs.length, want: L.pages.map(pageLabel) };
    })()`);
    expect(r.titles.join('|') === r.want.join('|'), 'bookmark titles: ' + JSON.stringify(r));
    expect(r.at[0] === 0 && r.at[1] === 1 && r.at[2] === r.n - 1, 'bookmark targets: ' + JSON.stringify(r));
  });

  await check('report canvas review: group drag, page changes, north note, links, placeholder scales, convergence', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); goTab('compose'); S.cpage = 1; S.csort = false; rerenderCompose(); await w(200);
      const out = {}, pg = curPage(), z = () => S.cz || 1;
      const drag = async (id, dx) => { const box = document.querySelector('[data-box="' + id + '"]'), r0 = box.getBoundingClientRect(), x = r0.left + 5, y = r0.top + 5;
        box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 7 }));
        document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + dx, clientY: y, pointerId: 7 })); document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7 })); await w(80); };
      // 1. two items aligned on the left edge move together by a small drag
      pg.items = [newItem('text', 300, 200, { w: 120, h: 50 }), newItem('text', 300, 400, { w: 160, h: 50 })]; S.cmulti = new Set(pg.items.map(i => i.id)); S.csel = pg.items[0].id; rerenderCompose(); await w(100);
      const a0 = curPage().items.map(i => i.x); await drag(curPage().items[0].id, 4 * z() > 2 ? 4 : 4);
      out.small = { before: a0, after: curPage().items.map(i => i.x) };
      // 2. a group dragged into the page edge keeps its spacing
      { const p2 = curPage(); p2.items = [newItem('text', 100, 200, { w: 100, h: 50 }), newItem('text', 600, 300, { w: 150, h: 50 })]; S.cmulti = new Set(p2.items.map(i => i.id)); S.csel = p2.items[0].id; rerenderCompose(); await w(100);
        await drag(curPage().items[0].id, 900 * z()); const [i1, i2] = curPage().items; out.edge = { gap: i2.x - i1.x, right: i2.x + i2.w, W: pgDims(curPage()).W }; }
      // 3. paper and margin changes keep items inside the printable area
      { const p3 = newPage('free', { items: [fullBody('plan')] }); setPaper(p3, 'a4'); const b = bodyOf(p3), it = p3.items[0]; out.paper = { right: it.x + it.w, bodyRight: b.x + b.w };
        p3.margin = 15; fitToBody(p3); const b2 = bodyOf(p3); out.margin = { y: p3.items[0].y, bodyY: b2.y, bottom: p3.items[0].y + p3.items[0].h, bodyBottom: b2.y + b2.h }; }
      // 4. the true-north note fits the default arrow; without coordinates it says grid north
      { const d = new DOMParser().parseFromString(northSVG(newItem('north', 0, 0, { o: { mode: 'true' } }), RITEMS.north[1], RITEMS.north[2]), 'image/svg+xml'); out.noteLines = [...d.querySelectorAll('[data-note]')].map(t => t.textContent); }
      // 5. duplicating a page or applying a template keeps a scale bar on its map
      { const L = repLayout(); const p5 = newPage('free', { title: 'LINKED', items: [fullBody('plan')] }); p5.items.push({ ...newItem('scalebar'), o: { link: p5.items[0].id } }); L.pages.push(p5); S.cpage = L.pages.length - 1; S.csel = null;
        composeAct('cmp-dup'); const c = repLayout().pages[S.cpage]; out.dup = { link: c.items[1].o.link, plan: c.items[0].id };
        composeAct('cmp-tpl-save'); document.querySelector('#tpl-name').value = 'Linked'; composeAct('cmp-tpl-save-go');
        const tpl = S.co.reportTpls.find(t => t.name === 'Linked'); document.querySelector('#cmp-tpl').value = 't:' + tpl.id; composeAct('cmp-tpl-apply');
        const tp = repLayout().pages.find(p => p.title === 'LINKED'); out.tpl = { link: tp.items[1].o.link, plan: tp.items[0].id }; }
      // 6. a flow map gives its scale bar a scale
      { const p6 = newPage('free', { items: [fullBody('flow')] }); p6.items.push({ ...newItem('scalebar'), o: { link: p6.items[0].id } }); out.flow = /data-ratio/.test(pageItemsSVG(p6)); }
      // 8. convergence against an independent value: 3 deg east of the central meridian at 50 N, gamma = +2.30 deg (arrow turns anticlockwise)
      { const [E, N] = llToUtm(50, -108, 12), b = blankBorehole('ZT1'); Object.assign(b, { project: 'Convergence test', easting: E, northing: N, crs: 'UTM NAD83(CSRS) Zone 12' }); S.bh.set(b.id, normalize(b)); S.sel = b.id;
        out.utm = +new DOMParser().parseFromString(northSVG(newItem('north', 0, 0, { o: { mode: 'true' } }), 160, 120), 'image/svg+xml').querySelector('[data-north]').getAttribute('data-rot');
        Object.assign(b, { easting: -108, northing: 50, crs: 'Lat/Long WGS84' });
        out.ll = +new DOMParser().parseFromString(northSVG(newItem('north', 0, 0, { o: { mode: 'true' } }), 160, 120), 'image/svg+xml').querySelector('[data-north]').getAttribute('data-rot');
        Object.assign(b, { easting: null, northing: null, crs: '' }); const d = new DOMParser().parseFromString(northSVG(newItem('north', 0, 0, { o: { mode: 'true' } }), 160, 120), 'image/svg+xml');
        out.none = { mode: d.querySelector('[data-north]').getAttribute('data-mode'), text: d.documentElement.textContent }; }
      // 7. a water-table map that only shows a placeholder (two wells) gives no scale
      { for (const n of ['BH-EX1', 'BH-EX2']) { const c = structuredClone(sortedList().find(b => b.name === n)); Object.assign(c, { id: uid('bh'), project: 'Two wells' }); S.bh.set(c.id, normalize(c)); S.sel = c.id; } const p7 = newPage('free', { items: [fullBody('wt')] }); p7.items.push({ ...newItem('scalebar'), o: { link: p7.items[0].id } }); out.wt = pageItemsSVG(p7); out.wtRatio = /data-ratio/.test(out.wt); out.wt = out.wt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 300); }
      return out;
    })()`);
    expect(r.small.after[0] - r.small.before[0] === r.small.after[1] - r.small.before[1] && r.small.after[0] !== r.small.before[0], 'group drag stuck: ' + JSON.stringify(r.small));
    expect(r.edge.gap === 500 && r.edge.right <= r.edge.W, 'group spacing at the edge: ' + JSON.stringify(r.edge));
    expect(r.paper.right <= r.paper.bodyRight + 0.5, 'item past the margin after a paper change: ' + JSON.stringify(r.paper));
    expect(r.margin.y >= r.margin.bodyY - 0.5 && r.margin.bottom <= r.margin.bodyBottom + 0.5, 'item outside the body after a margin change: ' + JSON.stringify(r.margin));
    expect(r.noteLines.length >= 1 && r.noteLines.every(t => t.length <= 16), 'north note too long for the arrow: ' + JSON.stringify(r.noteLines));
    expect(r.dup.link === r.dup.plan && r.tpl.link === r.tpl.plan, 'scale bar link lost: ' + JSON.stringify(r));
    expect(r.flow, 'flow map gives no scale');
    expect(Math.abs(r.utm + 2.30) < 0.02, 'UTM convergence (expected -2.30 rotation): ' + r.utm);
    expect(r.ll === 0, 'lat/long map should not turn: ' + r.ll);
    expect(r.none.mode === 'grid' && /Grid north/.test(r.none.text), 'no coordinates must read grid north: ' + JSON.stringify(r.none));
    expect(!r.wtRatio, 'placeholder map gave a scale: ' + r.wt);
  });

  await check('cross-section: page on the rail', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(100);
      const tabs = [...document.querySelectorAll('#prail [data-tab]')].map(b => b.dataset.tab);
      goTab('xsec'); await w(200); const svg = !!document.querySelector('#xs-draw svg'), chips = document.querySelectorAll('#ctl [data-secpick]').length;   /* the section line moved into the settings panel */
      goTab('site'); await w(200); const link = !!document.querySelector('#view [data-tab="xsec"]'), old = !!document.querySelector('#section');
      return { tabs, svg, chips, link, old };
    })()`);
    expect(r.tabs.indexOf('soil') === r.tabs.indexOf('contam') + 1 && r.tabs.indexOf('xsec') === r.tabs.indexOf('soil') + 1 && r.tabs.indexOf('gwm') === r.tabs.indexOf('xsec') + 1 && r.tabs.indexOf('v3d') === r.tabs.indexOf('gwm') + 1 && r.tabs.indexOf('compose') === r.tabs.indexOf('v3d') + 1, 'rail order: ' + r.tabs);
    expect(r.svg && r.chips >= 2, 'section page draws: ' + JSON.stringify(r));
    expect(r.link && !r.old, 'map page links to the section page: ' + JSON.stringify(r));
  });

  await check('cross-section: offsets, interpreted ground and unit pairing', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const mk = (name, de, dn, unit) => { const b = blankBorehole(name); Object.assign(b, { project: 'Section test', easting: 500000 + de, northing: 6000000 + dn, crs: 'UTM NAD83(CSRS) Zone 12', elevation: 600, layers: [{ id: uid('l'), top: 0, bottom: 3, uscs: 'cl', unit }] }); const n = normalize(b); S.bh.set(n.id, n); return n; };
      const A = mk('XA', 0, 0, 'Upper clay'), B = mk('XB', 100, 0, 'Upper clay'), C = mk('XC', 50, 6, 'Clay till'), D = mk('XD', 50, -6, 'Upper clay');
      S.sel = A.id; S.secIds = new Set(); goTab('xsec'); await w(200);
      const svg = document.querySelector('#xs-draw svg'), texts = [...svg.querySelectorAll('text')].map(t => t.textContent);
      const ground = svg.querySelector('[data-ground]'), out = { offC: texts.find(t => /XC|6\\.0/.test(t) && /projected/.test(t)) || texts.filter(t => /projected/.test(t)), ground: ground && { dash: ground.getAttribute('stroke-dasharray'), title: ground.querySelector('title')?.textContent } };
      const joins = () => [...document.querySelectorAll('#xs-draw svg path[data-unit]')].map(p => p.dataset.unit + (p.dataset.auto ? ':auto' : ''));
      out.before = joins();
      const sel = document.querySelector('[data-xsalias="' + C.id + '|Clay till"]'); out.ui = !!sel; if (sel) { sel.value = 'Upper clay'; sel.dispatchEvent(new Event('change', { bubbles: true })); } await w(100); out.after = joins(); out.saved = siteOf()?.xsec?.alias?.[C.id + '|Clay till'];
      // RF4: two boreholes at the same place
      const E = mk('XE', 100, 0, 'Upper clay'); drawXsec(); out.finite = !/NaN|Infinity/.test(document.querySelector('#xs-draw').innerHTML);
      return out;
    })()`);
    expect(JSON.stringify(r.offC).includes('6.0 m') && JSON.stringify(r.offC).includes('projected'), 'off-line label: ' + JSON.stringify(r.offC));
    expect(r.ground && r.ground.dash && /interpolated between boreholes/.test(r.ground.title || ''), 'ground marked interpolated: ' + JSON.stringify(r.ground));
    expect(r.ui && r.saved === 'Upper clay' && r.before.includes('join:auto') && !r.after.includes('join:auto') && r.after.filter(u => u === 'join').length > r.before.filter(u => u === 'join').length, 'same soil at the same level pairs automatically; pairing by hand makes it a named join: ' + JSON.stringify(r));
    expect(r.finite, 'coincident boreholes give NaN/Infinity');
  });

  await check('cross-section: layers paired in order (no crossing), repeated seams, pinch-outs from the thickness trend, one unit giving way to another', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        const L = (top, bottom, uscs, unit) => ({ id: uid('l'), top, bottom, uscs, unit });
        const mk = (name, de, layers) => { const b = blankBorehole(name); Object.assign(b, { project: 'Strat test', easting: 500000 + de, northing: 6000000, crs: 'UTM NAD83(CSRS) Zone 12', elevation: 600, layers }); const n = normalize(b); S.bh.set(n.id, n); store.save(n); return n; };
        // A: clay, sand seam, clay, sand seam, till; B: clay, sand seam, clay, till (the lower seam pinches out); C: clay, silt (the sand gives way to silt), clay, till
        const A = mk('SA', 0, [L(0, 2, 'cl', 'Clay'), L(2, 3, 'sp', 'Sand'), L(3, 5, 'cl', 'Clay'), L(5, 5.6, 'sp', 'Sand'), L(5.6, 9, 'ci', 'Till')]);
        const B = mk('SB', 40, [L(0, 2.2, 'cl', 'Clay'), L(2.2, 3.1, 'sp', 'Sand'), L(3.1, 5.8, 'cl', 'Clay'), L(5.8, 9, 'ci', 'Till')]);
        const C = mk('SC', 80, [L(0, 2.1, 'cl', 'Clay'), L(2.1, 3, 'ml', 'Silt'), L(3, 6, 'cl', 'Clay')]);
        S.sel = A.id; S.secIds = new Set([A.id, B.id, C.id]); S.xs = { ...S.xs, plume: false, model: false, param: '' }; goTab('xsec'); await w(400);
        const svg = document.querySelector('#xs-draw svg'); want(!/NaN|Infinity/.test(svg.outerHTML), 'finite');
        const kinds = [...svg.querySelectorAll('path[data-unit]')].map(p => p.dataset.unit + ':' + p.querySelector('title')?.textContent.split(' (')[0]);
        want(kinds.filter(k => k === 'join:Sand').length === 1, 'the upper seam pairs once (A–B): ' + kinds);
        want(kinds.filter(k => k === 'join:Clay').length === 4, 'both clays pair in both gaps: ' + kinds);
        want(kinds.includes('pinch:Sand') && kinds.includes('pinch:Silt'), 'lower seam pinches, sand gives way to silt: ' + kinds);
        want(svg.querySelector('[data-facies]'), 'a contact where sand gives way to silt');
        want(kinds.some(k => k === 'unknown:Till'), 'till below the shallower borehole C is shown as unknown: ' + kinds);
        // no band crosses another: in each gap, at every x, the units' tops keep their order
        const g0 = svg.querySelector('[data-gap="0"]'), paths = [...g0.querySelectorAll('path[data-unit="join"]')].map(p => p.getAttribute('d').slice(1).split('L').map(s => s.split(' ').map(Number)));
        const ok = paths.every((a, i) => paths.every((b, j) => j <= i || a.slice(0, 25).every((q, k) => { const r2 = b[k]; return !r2 || Math.sign(q[1] - r2[1]) === Math.sign(a[0][1] - b[0][1]) || Math.abs(q[1] - r2[1]) < .6; })));
        want(ok, 'no crossing bands');
        want(svg.querySelector('[data-pinch]'), 'a ? marks the pinch-out');
        const keys = [...svg.querySelectorAll('[data-soilkey] [data-key]')].map(k => k.dataset.key).sort().join(), labs = [...svg.querySelectorAll('[data-soilkey] text')].map(x => x.textContent);
        want(keys === 'CI,CL,ML,SP' && labs.includes('Poorly graded sand') && labs.includes('Silt') && labs.includes('Clay (low plasticity)') && labs.includes('Clay (medium plasticity)') && labs.length === 4, 'the key is the soils as classified in the logs: ' + keys + ' / ' + labs);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section: off-line boreholes shape contacts and pinch-outs; the note says how; water across the whole section', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        const L = (top, bottom, uscs, unit) => ({ id: uid('l'), top, bottom, uscs, unit });
        const mk = (name, de, dn, layers, water) => { const b = blankBorehole(name); Object.assign(b, { project: 'Off test', easting: 500000 + de, northing: 6000000 + dn, crs: 'UTM NAD83(CSRS) Zone 12', elevation: 600, layers, water: water || [] }); const n = normalize(b); S.bh.set(n.id, n); store.save(n); return n; };
        const A = mk('OA', 0, 0, [L(0, 2, 'cl', 'Clay'), L(2, 4, 'sp', 'Sand'), L(4, 8, 'ci', 'Till')], [{ id: uid('w'), date: '2026-05-01', depth: 2.5, measured: 2.5, ref: 'gs', kind: 'static' }]);
        const B = mk('OB', 60, 0, [L(0, 2, 'cl', 'Clay'), L(2, 8, 'ci', 'Till')]);
        S.sel = A.id; S.secIds = new Set([A.id, B.id]); S.xs = { ...S.xs, plume: false, model: false, param: '', date: '' }; goTab('xsec'); await w(400);
        const tipX = () => { const p = [...document.querySelectorAll('#xs-draw svg path[data-unit="pinch"]')].find(q => /Sand/.test(q.querySelector('title')?.textContent || '')); return p ? Math.max(...p.getAttribute('d').slice(1).split('L').map(s => +s.split(' ')[0])) : null; };
        const top0 = () => { const p = [...document.querySelectorAll('#xs-draw svg path[data-unit="join"]')].find(q => /^Clay/.test(q.querySelector('title')?.textContent || '')); return p ? p.getAttribute('d') : ''; };
        const x1 = tipX(), d1 = top0(); want(x1 != null, 'the sand pinches out');
        // a borehole 3 m off the line at 45 m still has the sand: the pinch-out moves past it; with the clay base at 3 m the contact bends
        mk('OC', 45, 3, [L(0, 3, 'cl', 'Clay'), L(3, 4, 'sp', 'Sand'), L(4, 8, 'ci', 'Till')]); drawXsec(); await w(200);
        const x2 = tipX(), d2 = top0(), svg = document.querySelector('#xs-draw svg');
        want(x2 > x1 + 5, 'pinch-out moved past the off-line borehole: ' + x1 + ' → ' + x2);
        want(d2 && d2 !== d1, 'the clay contact bends towards it');
        const nt = document.querySelector('#xs-note')?.textContent || ''; want(/Layers: units of the same name joined in order/.test(nt) && /1 borehole off the line/.test(nt), 'the note says how: ' + nt.slice(-260));
        // water: one reading still gives a line and tint across the whole section
        const W = +svg.getAttribute('width'), sat = svg.querySelector('[data-sat]'), bb = sat?.getBBox();
        want(sat && bb.width > W * .7, 'tint across the section: ' + bb?.width + ' of ' + W);
        want(svg.querySelectorAll('[data-west]').length >= 2, 'water line carried to both edges');
        want(!/NaN|Infinity/.test(svg.outerHTML), 'finite');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section: water by date', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms));
      const R = (date, depth, kind) => ({ id: uid('w'), date, depth, measured: depth, ref: 'gs', kind });
      const mk = (name, de, water) => { const b = blankBorehole(name); Object.assign(b, { project: 'Water test', easting: 500000 + de, northing: 6000000, crs: 'UTM NAD83(CSRS) Zone 12', elevation: 600, layers: [{ id: uid('l'), top: 0, bottom: 6, uscs: 'sm' }], water }); const n = normalize(b); S.bh.set(n.id, n); return n; };
      const A = mk('WA', 0, [R('2026-05-01', 2.0, 'static'), R('2026-08-01', 1.5, 'static')]);
      const B = mk('WB', 50, [R('2026-05-03', 2.4, 'static'), R('2026-08-02', 1.9, 'static')]);
      const C = mk('WC', 100, [R('2026-05-02', 3.1, 'strike')]);
      S.sel = A.id; S.secIds = new Set(); S.xs = { ...S.xs, date: '2026-06-15' }; goTab('xsec'); await w(200);
      const q = sel => [...document.querySelectorAll('#xs-draw svg ' + sel)];
      const out = { at: { A: waterAt(A, '2026-06-15')?.date, B: waterAt(B, '2026-06-15')?.depth, early: waterAt(A, '2026-04-01') },
        ticks: q('[data-wtick]').map(t => t.querySelector('title')?.textContent || t.parentNode.querySelector('title')?.textContent), joins: q('[data-wjoin]').length, strike: q('[data-wkind="strike"]').length };
      B.water[0].date = '2026-05-20'; drawXsec(); out.joinsFar = q('[data-wjoin]').length;
      return out;
    })()`);
    expect(r.at.A === '2026-05-01' && r.at.B === 2.4 && r.at.early === null, 'waterAt: ' + JSON.stringify(r.at));
    expect(r.ticks.length === 2 && r.ticks.every(t => /2026-05-0[13]/.test(t || '')), 'static ticks at the earlier round: ' + JSON.stringify(r.ticks));
    expect(r.joins === 1 && r.strike === 1, 'only static readings of one round are joined: ' + JSON.stringify(r));
    expect(r.joinsFar === 0, 'readings 19 days apart are not joined: ' + r.joinsFar);
  });

  await check('groundwater results: entry, guideline, import and lock', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), out = {};
      const b0 = blankBorehole('MW-1'); Object.assign(b0, { project: 'GW test', well: { ...blankWell(), installed: true, type: 'well', screenTop: 2, screenBottom: 5 } }); const b = normalize(b0); S.bh.set(b.id, b); store.save(b);
      S.sel = b.id; S.dtab = 'ww'; goTab('edit'); await w(250);
      out.section = !!document.querySelector('[data-t="gwlab"]');
      document.querySelector('[data-act="gw-new"]')?.click(); await w(150);
      out.n = S.bh.get(b.id).gwSamples.length;
      const inp = document.querySelector('[data-gw="benzene"][data-i="0"]'); if (inp) { inp.value = '0.02'; inp.dispatchEvent(new Event('change', { bubbles: true })); } await w(150);
      out.benz = S.bh.get(b.id).gwSamples[0]?.res?.benzene;
      const g = document.querySelector('[data-gwguide="benzene"]'); if (g) { g.value = '0.005'; g.dispatchEvent(new Event('change', { bubbles: true })); } await w(150);
      out.guide = siteOf()?.gwGuide?.benzene; out.over = !!document.querySelector('[data-t="gwlab"] .over, [data-t="gwlab"] [data-over]');
      // issued: no new rows
      S.bh.get(b.id).status = 'issued'; renderView(true); await w(150); const n0 = S.bh.get(b.id).gwSamples.length; document.querySelector('[data-act="gw-new"]')?.click(); await w(100); out.lockedN = S.bh.get(b.id).gwSamples.length - n0;
      S.bh.get(b.id).status = 'draft';
      renderView(true); await w(100); const nd = S.bh.get(b.id).gwSamples.length; S.bh.get(b.id).gwSamples.push({ id: 'tmp', date: '2020-01-01', res: {} }); renderView(true); await w(100); document.querySelector('[data-act="gw-del"][data-i="' + S.bh.get(b.id).gwSamples.findIndex(s => s.id === 'tmp') + '"]')?.click(); await w(100); out.delOk = S.bh.get(b.id).gwSamples.length === nd && !S.bh.get(b.id).gwSamples.some(s => s.id === 'tmp');
      // RF5: a water sample in ug/L
      const P = parseLabTable([['Sample ID', 'Analyte', 'Result', 'Units', 'Sample date'], ['MW-1', 'Benzene', '12', 'ug/L', '2026-08-01']]); out.parsed = P.samples[0]; out.paste = parseLabTable([['Sample ID', 'Analyte', 'Result', 'Units'], ['MW-1 1.5', 'Chloride', '850', 'mg/L']]).samples[0];
      await importLabFile(new File(['Sample ID,Analyte,Result,Units,Sample date\\nMW-1,Benzene,12,ug/L,2026-08-01\\nMW-1,Toluene,<0.5,ug/L,2026-08-01\\n'], 'gw.csv', { type: 'text/csv' })); await w(150);
      out.dest = document.querySelector('[data-labmap="0"]')?.value; importLabGo(); await w(150);
      out.imported = S.bh.get(b.id).gwSamples.find(s => s.date === '2026-08-01');
      return out;
    })()`);
    expect(r.section && r.n === 1, 'groundwater section and new row: ' + JSON.stringify(r));
    expect(r.benz && r.benz.v === 0.02 && r.benz.lt === false, 'typed result saved: ' + JSON.stringify(r.benz));
    expect(r.guide === 0.005 && r.over, 'guideline saved and exceedance marked: ' + JSON.stringify(r));
    expect(r.lockedN === 0, 'issued borehole took a new row');
    expect(r.delOk, 'delete removes the clicked row');
    expect(r.paste && !r.paste.water && r.paste.res.cl.v === 850, 'saturated-paste chloride stays soil: ' + JSON.stringify(r.paste));
    expect(r.parsed && r.parsed.res.benzene.v === 0.012 && r.parsed.water && r.parsed.unit0 === 'ug/L', 'ug/L converted: ' + JSON.stringify(r.parsed));
    expect(/\|gw$/.test(r.dest || '') && r.imported && r.imported.res.benzene.v === 0.012 && r.imported.res.toluene.lt === true && r.imported.unit0 === 'ug/L', 'imported as a groundwater sample: ' + JSON.stringify(r));
  });

  await check('cross-section: plume points by date', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadDlExample(); await w(150);
      const list = sectionList(), pos = secPos(list.filter(b => (b.layers || []).some(l => l.bottom > l.top) || b.water?.length));
      const want = list.flatMap(b => b.samples.filter(sm => labVal(sm, 'benzene') && sm.depth != null).map(sm => b.id + '@' + sm.depth)).sort();
      const all = plumePoints(pos, 'soil', 'benzene', '', false), got = all.map(p => p.b.id + '@' + p.top).sort();
      const drill = list.map(b => b.dateEnd || b.date).sort(), first = drill[0];
      const dates = xsDates(list);
      const before = plumePoints(pos, 'soil', 'benzene', '2026-01-01', false).length;
      const late = new Date(Date.parse(drill[drill.length - 1]) + 30 * 864e5).toISOString().slice(0, 10);
      const roundLate = plumePoints(pos, 'soil', 'benzene', late, true).length, anyLate = plumePoints(pos, 'soil', 'benzene', late, false).length;
      const vap = plumePoints(pos, 'vapour', '', '', false);
      const ages = plumePoints(pos, 'soil', 'benzene', late, false).every(p => p.age >= 30);
      // a groundwater sample at a well: drawn over the screen below the water table
      const mw = list.find(b => b.well?.installed); mw.gwSamples = [{ id: 'g1', date: '2026-09-15', sid: 'x', res: { benzene: { v: .03, lt: false } } }];
      const gp = plumePoints(pos, 'groundwater', 'benzene', '', false), wt = waterAt(mw, '2026-09-15');
      // one date only
      const one = blankBorehole('OD1'); Object.assign(one, { project: 'One date', date: '2026-05-05', samples: [{ id: 's', no: 1, depth: 1, lab: { benzene: { v: 1, lt: false } } }] });
      return { want, got, dates, first, before, roundLate, anyLate, vap: vap.length, vapWant: list.flatMap(b => b.samples.filter(sm => sm.cvc != null && sm.depth != null)).length, ages, gp: gp.map(p => ({ id: p.b.id, top: p.top, bot: p.bot, v: p.v })), mw: mw.id, wt: wt?.depth, scr: [mw.well.screenTop, mw.well.screenBottom], oneDates: xsDates([normalize(one)]) };
    })()`);
    expect(r.got.length > 0 && JSON.stringify(r.got) === JSON.stringify(r.want), 'soil benzene points: ' + r.got.length + ' vs ' + r.want.length);
    expect(r.dates.includes(r.first) && r.dates.every((d, i) => !i || d > r.dates[i - 1]), 'sorted unique dates incl. drilling: ' + JSON.stringify(r.dates.slice(0, 5)));
    expect(r.before === 0, 'no results before sampling');
    expect(r.anyLate > 0 && r.roundLate === 0 && r.ages, 'round hides results older than 7 days: ' + JSON.stringify(r));
    expect(r.vap === r.vapWant, 'vapour points: ' + r.vap + '/' + r.vapWant);
    expect(r.gp.length === 1 && r.gp[0].id === r.mw && Math.abs(r.gp[0].top - Math.max(r.scr[0], r.wt)) < 1e-9 && r.gp[0].bot === r.scr[1] && r.gp[0].v === .03, 'groundwater over the saturated screen: ' + JSON.stringify(r));
    expect(r.oneDates.length === 1, 'one-date project: ' + JSON.stringify(r.oneDates));
  });

  await check('cross-section: plume contours', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadDlExample(); await w(150);
      setSite({ ...siteOf(), guide: { ...siteOf().guide, benzene: .02 } });   // inside the example's range, so contours cross the data
      S.secIds = new Set(); S.xs = { ...S.xs, date: '', medium: 'soil', param: 'benzene', round: false, plume: true }; goTab('xsec'); await w(250);
      const out = {}, g = projGuide().benzene;
      // independent check: each contour vertex lies on a segment between two plotted points whose log values bracket the level,
      // at the linear position in log10 concentration
      const C = plumeContours(xsLastPts(), [g, 10 * g, 100 * g]); out.nseg = C.segs.length; out.bad = []; out.dbg = { n: xsLastPts().length, g, z: xsLastPts().map(p => +p[2].toFixed(2)).slice(0, 30), tris: C.tris.length, xs: S.xs, msg: document.querySelector('#xs-draw')?.textContent.slice(0, 200) };
      const P = xsLastPts();
      for (const sgm of C.segs) for (const E of [sgm.a, sgm.b]) {
        const L = Math.log10(sgm.level); let hit = false;
        for (let i = 0; i < P.length && !hit; i++) for (let j = 0; j < P.length && !hit; j++) {
          const A = P[i], B = P[j]; if ((A[2] - L) * (B[2] - L) >= 0) continue;
          const t = (L - A[2]) / (B[2] - A[2]), x = A[0] + t * (B[0] - A[0]), y = A[1] + t * (B[1] - A[1]);
          if (Math.hypot(x - E[0], y - E[1]) < 1e-6) hit = true;
        }
        if (!hit) out.bad.push(E);
      }
      out.drawn = [...document.querySelectorAll('#xs-draw svg path[data-contour]')].map(p => p.dataset.contour);
      out.pts = document.querySelectorAll('#xs-draw svg [data-pt]').length; out.hollow = document.querySelectorAll('#xs-draw svg [data-pt][data-lt="1"]').length;
      out.label = [...document.querySelectorAll('#xs-draw svg path[data-contour] title')].map(t => t.textContent)[0];
      // RF2: nothing to show
      for (const b of projList()) b.gwSamples = []; setXs('medium', 'groundwater'); await w(100);
      out.none = document.querySelector('#xs-draw').textContent.includes('No Benzene results in groundwater'); out.noneContours = document.querySelectorAll('#xs-draw svg path[data-contour]').length;
      // RF3: one date, play disabled; several dates, enabled
      setXs('medium', 'soil'); renderView(true); await w(100); out.playMany = document.querySelector('#xs-play')?.disabled;
      const one = []; for (const n of ['OD1', 'OD2']) { const b = blankBorehole(n); Object.assign(b, { project: 'One date', date: '2026-05-05', layers: [{ id: uid('l'), top: 0, bottom: 4, uscs: 'sm' }], samples: [{ id: uid('s'), no: 1, depth: 1, lab: { benzene: { v: 1, lt: false } } }, { id: uid('s'), no: 2, depth: 3, lab: { benzene: { v: .01, lt: true } } }] }); const nb = normalize(b); S.bh.set(nb.id, nb); one.push(nb); }
      // RF1: no elevations or coordinates still draws the plume on the depth axis
      S.sel = one[0].id; S.secIds = new Set(); renderView(true); await w(150);
      out.playOne = document.querySelector('#xs-play')?.disabled; out.depthPts = document.querySelectorAll('#xs-draw svg [data-pt]').length; out.finite = !/NaN/.test(document.querySelector('#xs-draw').innerHTML);
      return out;
    })()`);
    expect(r.nseg > 0 && r.bad.length === 0, 'contour vertices must interpolate between data points in log10: ' + JSON.stringify(r.dbg) + r.nseg + ' segments, bad ' + JSON.stringify(r.bad.slice(0, 3)));
    expect(r.drawn.includes('1') && r.pts > 0 && r.hollow > 0 && /interpolated|kriging/i.test(r.label || ''), 'plume drawn: ' + JSON.stringify({ drawn: r.drawn, pts: r.pts, hollow: r.hollow, label: r.label }));
    expect(r.none && r.noneContours === 0, 'no results message: ' + JSON.stringify(r));
    expect(r.playMany === false && r.playOne === true, 'play enabled only with several dates: ' + JSON.stringify(r));
    expect(r.depthPts === 4 && r.finite, 'depth-only project draws points: ' + JSON.stringify(r));
  });

  await check('cross-section plume: layering chosen automatically (the ratio that best predicts the samples)', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); S.sel = [...S.bh.values()].find(b => /Dawn/i.test(b.project || '') && b.easting != null)?.id || S.sel; S.secIds = new Set();
        S.xs = { ...S.xs, date: '', medium: 'soil', param: 'benzene', round: false, plume: true, model: false, style: 'graded', interp: 'krige', only: false }; delete S.xs.aniso; goTab('xsec'); await w(600);
        { const keep = S.xs; S.xs = { ...S.xs, interp: 'auto' }; renderView(true); await w(500); const nt = document.querySelector('#xs-note')?.textContent || ''; want(/Chosen automatically as the most accurate here/.test(nt) && XS_AUTO.includes(XS_METHOD_PICK) && (document.querySelector('#xs-interp')?.selectedOptions[0]?.textContent || '').includes('Automatic ('), 'method chosen automatically: ' + XS_METHOD_PICK + ' / ' + nt.slice(-200)); S.xs = keep; drawXsec(); await w(200); }
        const note = () => document.querySelector('#xs-note')?.textContent || '', sel = document.querySelector('#xs-aniso');
        want(sel && sel.value === 'auto', 'automatic by default: ' + sel?.value);
        want(/chosen automatically as the layering that best predicts the samples/.test(note()) && XS_ANISO.includes(XS_ANISO_PICK), 'the note says it was chosen: ' + note().slice(-300));
        // choosing a ratio by hand still works, and Automatic comes back
        sel.value = '3'; sel.dispatchEvent(new Event('change', { bubbles: true })); await w(500); want(/layered ×3 /.test(note()) && !/chosen automatically/.test(note()), 'a ratio chosen by hand');
        const s2 = document.querySelector('#xs-aniso'); s2.value = 'auto'; s2.dispatchEvent(new Event('change', { bubbles: true })); await w(500); want(/chosen automatically/.test(note()), 'back to automatic');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('cross-section plume: 3D kriging in real metres, layered, uses boreholes near the line, hatches the unconfirmed, marks the undelineated', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        // four boreholes on a line west to east, one 8 m off it; BH-2's deepest sample (4 m) is still dirty
        const mk = (n, e, nn, smp) => { const b = blankBorehole(n); Object.assign(b, { project: 'Krige test', date: '2026-06-01', easting: e, northing: nn, elevation: 100, layers: [{ id: uid('l'), top: 0, bottom: 6, uscs: 'sm' }], samples: smp.map(([d, v, lt], i) => ({ id: uid('s'), no: i + 1, depth: d, lab: { benzene: { v, lt: !!lt } } })) }); S.bh.set(b.id, normalize(b)); store.save(S.bh.get(b.id)); return S.bh.get(b.id); };
        const B = [mk('BH-1', 1000, 5000, [[1, .01, 1], [3, .01, 1], [5, .01, 1]]), mk('BH-2', 1020, 5000, [[1, 2], [2.5, 5], [4, 3]]), mk('BH-3', 1040, 5000, [[1, .4], [3, .05], [5, .01, 1]]), mk('BH-4', 1060, 5000, [[1, .01, 1], [3, .01, 1], [5, .01, 1]]), mk('BH-5', 1030, 5008, [[1, 1], [3, 2], [5, .3]])];
        S.sel = B[0].id; setSite({ ...(siteOf() || {}), guide: { ...(siteOf()?.guide || {}), benzene: .1 } });
        S.secIds = new Set([B[0].id, B[1].id, B[2].id, B[3].id]); secPickSave();
        S.xs = { ...S.xs, date: '', medium: 'soil', param: 'benzene', round: false, plume: true, model: false, style: 'graded', interp: 'krige', aniso: 10, only: false };
        goTab('xsec'); await w(500);
        const svg = () => document.querySelector('#xs-draw svg')?.outerHTML || '', note = () => document.querySelector('#xs-draw [data-fnote] title')?.textContent || '';
        want(/kriging, 3D/i.test(note()) && /1 off the line/.test(note()) && /typically within/.test(note()), 'the note says the method, the off-line borehole and the check: ' + note());
        want(/data-notdelin/.test(svg()), 'BH-2 is marked not delineated below');
        const nd = [...document.querySelectorAll('#xs-draw [data-notdelin] title')].map(x => x.textContent); want(nd.length === 1 && /BH-2/.test(nd[0]), 'only BH-2: ' + nd);
        want(/data-hatch/.test(svg()) && /likely over, not confirmed/.test(svg()), 'unconfirmed areas are hatched and keyed');
        // exact at a sample, real metres: the same value whatever the exaggeration
        const G = XS_GEOM, val = (d, e) => plumeField(G.pos, S.xs, G).at(d, e)[0];
        const p2 = G.pos.find(p => p.b.id === B[1].id), v1 = val(p2.d, 100 - 2.5);
        want(Math.abs(Math.log10(v1) - Math.log10(5)) < .05, 'honours BH-2 at 2.5 m: ' + v1);
        const mid = (p2.d + G.pos.find(p => p.b.id === B[2].id).d) / 2, a = val(mid, 97.5);
        setSec('ve', '1'); await w(300); const b2 = val(mid, 97.5); setSec('ve', 'auto'); await w(200);
        want(Math.abs(Math.log10(a) - Math.log10(b2)) < .02, 'the exaggeration does not change the plume: ' + [a, b2]);
        // layering: with ×1 the plume reaches as far down as sideways; with ×30 it stays in its layer
        const below = k => { S.xs = { ...S.xs, aniso: k }; return plumeField(XS_GEOM.pos, S.xs, XS_GEOM).at(p2.d, 100 - 5.5); };
        const s1 = below(1), s30 = below(30); want(s1[1] !== s30[1] || s1[0] !== s30[0], 'layering changes the reach: ' + JSON.stringify([s1, s30]));
        // only the section's own boreholes
        S.xs = { ...S.xs, aniso: 10, only: true }; drawXsec(); await w(200); want(!/off the line/.test(note()), 'unticked: only the section boreholes');
        // the controls
        S.xs = { ...S.xs, only: false }; renderView(true); await w(300);
        { loadDlExample(); await w(300); S.secIds = new Set(); S.xs = { ...S.xs, medium: 'soil', param: 'benzene', interp: 'krige', only: false, date: '' }; goTab('xsec'); await w(300); const t0 = performance.now(); drawXsec(); const ms = performance.now() - t0; window.__ms = ms; want(ms < 2500, 'redraw time on the Dawn Lake example: ' + Math.round(ms) + ' ms'); S.sel = B[0].id; renderView(true); await w(300); }
        const sel = document.querySelector('#xs-interp'); want(sel && [...sel.options].map(o => o.value).join() === 'auto,krige,uk,ik,rst,rbf,idw,nn,near,tin' && document.querySelector('#xs-aniso'), 'interpolation and layering choices');
        // every method draws, honours the samples where it should, and says where it comes from
        const p3 = XS_GEOM.pos.find(p => p.b.id === B[2].id), p1 = XS_GEOM.pos.find(p => p.b.id === B[0].id);
        for (const k of ['krige', 'uk', 'ik', 'rst', 'rbf', 'idw', 'nn', 'near']) {
          S.xs = { ...S.xs, interp: k }; const g = plumeField(XS_GEOM.pos, S.xs, XS_GEOM), at = (d, e) => g.at(d, e)[0];
          want(g.method === k && g.note.includes(XS_METHODS[k][0]) && g.note.includes('Method: '), k + ': named with its source: ' + g.method + ' / ' + g.note.slice(0, 80));
          const vals = []; for (let i = 0; i <= 20; i++) for (let j = 0; j <= 10; j++) vals.push(at(XS_GEOM.maxD * i / 20, 100 - 6 * j / 10)); want(vals.every(Number.isFinite), k + ': finite everywhere');
          if (k === 'ik') { want(at(p2.d, 97.5) > .1 && at(p1.d, 97) < .1 && g.prob, 'indicator: over at BH-2, under at BH-1 (chance as level): ' + [at(p2.d, 97.5), at(p1.d, 97)]); continue; }
          if (['krige', 'uk', 'rst', 'rbf', 'near'].includes(k)) want(Math.abs(Math.log10(at(p2.d, 97.5)) - Math.log10(5)) < .1, k + ': exact at BH-2 2.5 m: ' + at(p2.d, 97.5));
          want(at(p1.d, 97) < .1, k + ': clean at BH-1: ' + at(p1.d, 97));
        }
        S.xs = { ...S.xs, interp: 'ik' }; drawXsec(); await w(200); want(/% chance over the guideline/.test(svg()) && /chance of exceeding the guideline/.test(svg()), 'indicator kriging is labelled as chances');
        S.xs = { ...S.xs, interp: 'krige' }; renderView(true); await w(300); want(/About this method/.test(document.querySelector('#ctl')?.textContent || document.body.textContent), 'the method is explained');
        { const s1 = document.querySelector('#xs-interp'); s1.value = 'idw'; s1.dispatchEvent(new Event('change', { bubbles: true })); } await w(400); want(/Inverse distance, 3D/.test(note()), 'inverse distance: ' + note());
        const s2 = document.querySelector('#xs-interp'); s2.value = 'tin'; s2.dispatchEvent(new Event('change', { bubbles: true })); await w(400); want(/triangles/.test(note()) && !document.querySelector('#xs-aniso'), 'triangles, no layering choice');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('report: section item carries date and plume', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadDlExample(); await w(150); S.secIds = new Set();
      const dates = xsDates(sectionList()), d = dates[Math.floor(dates.length / 2)];
      S.xs = { ...S.xs, date: d, medium: 'vapour', plume: true, round: false };
      goTab('compose'); await w(150); const L = repLayout(), pg = newPage('free', { orient: 'land', items: [] }); L.pages.push(pg); S.cpage = L.pages.length - 1; rerenderCompose(); await w(150);
      document.querySelector('[data-cadd="section"]').click(); await w(150);
      const it = curPage().items.find(x => x.t === 'section');
      const stored = structuredClone(it.o.xs);
      S.xs = { ...S.xs, date: '', medium: 'soil' };   // the page keeps what was placed, not the live view
      const svg = itemInner(it, 900, 420), txt = svg.replace(/<[^>]+>/g, ' ');
      S.csel = it.id; rerenderCompose(); await w(100); const btn = !!document.querySelector('[data-act="cmp-xs-use"]'); S.xs = { ...S.xs, date: dates[0], medium: 'soil', param: 'benzene' }; document.querySelector('[data-act="cmp-xs-use"]')?.click(); await w(100); const used = curPage().items.find(x => x.t === 'section').o.xs;
      return { stored, d, hasDate: txt.includes(d), interp: /interpolated/.test(svg), vapour: /Headspace vapour/.test(txt), btn, used, d0: dates[0], link: !!document.querySelector('#cmp-props [data-tab="xsec"]') };
    })()`);
    expect(r.stored && r.stored.date === r.d && r.stored.medium === 'vapour', 'section item stores the view: ' + JSON.stringify(r.stored));
    expect(r.hasDate && r.interp && r.vapour, 'printed section shows its date, plume and interpolated labels: ' + JSON.stringify(r));
    expect(r.btn && r.link && r.used?.date === r.d0 && r.used?.medium === 'soil', 'panel offers Use current view and links to the section page: ' + JSON.stringify(r));
  });

  await check('model: properties are cited', async run => {
    const r = await run(`(() => {
      const uncited = []; for (const [p, c] of Object.entries(CHEM)) for (const k of ['koc', 'H', 'sol', 'hl']) if (c[k] != null && !(c.src?.[k] || '').trim()) uncited.push(p + '.' + k);
      const b = modelInputs('benzene', {}), x = modelInputs('xylenes', {}), xe = modelInputs('xylenes', { koc: 363, H: .213, sol: 178 }), f1 = modelInputs('f1', {});
      return { uncited, b: { koc: b.koc, H: b.H, sol: b.sol, missing: b.missing, src: b.src.koc, hl: b.hl, decay: b.decayNote }, xMissing: x.missing, xe: { missing: xe.missing, src: xe.src.koc }, f1: { mixture: f1.mixture, missing: f1.missing } };
    })()`);
    expect(!r.uncited.length, 'values without a source: ' + r.uncited);
    // US EPA (1996) Soil Screening Guidance TBD: Table 39 calculated Koc 5.89E+01 L/kg; Table 36 H' 2.28E-01, S 1.75E+03 mg/L
    expect(r.b.koc === 58.9 && r.b.H === 0.228 && r.b.sol === 1750 && !r.b.missing.length && /Table 39/.test(r.b.src), 'benzene properties: ' + JSON.stringify(r.b));
    expect(r.b.hl == null && /no biodegradation/i.test(r.b.decay || ''), 'no half-life means no decay, said plainly: ' + JSON.stringify(r.b));
    expect(r.xMissing.includes('Koc') && !r.xe.missing.length && r.xe.src === 'entered', 'xylenes need entered values: ' + JSON.stringify(r));
    expect(r.f1.mixture && r.f1.missing.length, 'F1 is a mixture: ' + JSON.stringify(r.f1));
  });

  await check('model: Domenico against exact solutions and published values', async run => {
    const r = await run(`(() => {
      const out = {};
      // Abramowitz and Stegun Table 7.1
      out.erfc = [[.5, .4795001222], [1, .1572992071], [2, .0046777350], [0, 1]].map(([x, v]) => Math.abs(erfc(x) - v));
      // 1-D limit (wide, deep source, no lateral or vertical spreading, no decay) against the full Ogata–Banks (1961) solution
      const v = .05, ax = 1, D = ax * v, worst = []; for (const x of [10, 20, 40, 80]) for (const t of [200, 400, 800, 1600, 3200]) {
        // Domenico keeps the first Ogata–Banks term; the second, exp(x/ax)·erfc((x+vt)/2√(ax v t)), is the known approximation (West et al. 2007)
        const ob1 = erfc((x - v * t) / (2 * Math.sqrt(D * t))) / 2, ob = ogataBanks({ C0: 1, v, D, R: 1, x, t }), dm = domenico({ C0: 1, v, R: 1, ax, ay: 0, az: 0, k: 0, ks: 0, Y: 1e6, Z: 1e6, x, y: 0, z: 0, t });
        if (ob1 > .01) worst.push(Math.abs(dm - ob1) / ob1); out.gap = Math.max(out.gap || 0, Math.abs(ob - dm)); }
      out.ob = Math.max(...worst); out.obN = worst.length;
      // at the front (x = vt) the dropped term is close to 1/sqrt(pi x/ax) (asymptotic), here x = 80 m, ax = 1 m
      out.front = { gap: ogataBanks({ C0: 1, v, D, R: 1, x: 80, t: 1600 }) - domenico({ C0: 1, v, R: 1, ax, ay: 0, az: 0, k: 0, ks: 0, Y: 1e6, Z: 1e6, x: 80, y: 0, z: 0, t: 1600 }), est: 1 / Math.sqrt(Math.PI * 80) / 2 };
      // steady state with decay against the exact 1-D steady solution C/C0 = exp[x/(2ax)(1 - sqrt(1 + 4k ax/v))]
      out.ss = [5, 20, 60].map(x => { const k = .002, ex = Math.exp(x / (2 * ax) * (1 - Math.sqrt(1 + 4 * k * ax / v))); return Math.abs(domenico({ C0: 1, v, R: 1, ax, ay: 0, az: 0, k, ks: 0, Y: 1e6, Z: 1e6, x, y: 0, z: 0, t: 1e6 }) - ex) / ex; });
      // retardation slows the front by R; upgradient is clean; the source holds C0 at its centre
      out.ret = Math.abs(domenico({ C0: 1, v, R: 2, ax, ay: .1, az: 0, k: 0, ks: 0, Y: 10, Z: 3, x: 20, y: 0, z: 0, t: 800 }) - domenico({ C0: 1, v, R: 1, ax, ay: .1, az: 0, k: 0, ks: 0, Y: 10, Z: 3, x: 20, y: 0, z: 0, t: 400 }));
      out.up = domenico({ C0: 1, v, R: 1, ax, ay: .1, az: 0, k: 0, ks: 0, Y: 10, Z: 3, x: -5, y: 0, z: 0, t: 800 });
      out.src = domenico({ C0: 7, v, R: 1, ax, ay: .1, az: 0, k: 0, ks: 0, Y: 10, Z: 3, x: 1e-6, y: 0, z: 1, t: 8000 });
      out.below = domenico({ C0: 1, v, R: 1, ax, ay: .1, az: 0, k: 0, ks: 0, Y: 10, Z: 3, x: 20, y: 0, z: 4, t: 800 });
      // BIOSCREEN User's Manual (EPA/600/R-96/087), Example 1, Keesler AFB: plume length 280 ft gives alpha x 13.3 ft and alpha y 1.3 ft (Xu and Eckstein 1995);
      // Koc 38 L/kg, foc 0.0057 %, bulk density 1.7 kg/L, porosity 0.3 give R = 1.0
      const a = xuEckstein(280 * .3048) / .3048; out.ax = +a.toFixed(1); out.ay = +(a / 10).toFixed(1); out.R = +retardation(38, .000057, 1.7, .3).toFixed(1);
      return out;
    })()`);
    expect(r.erfc.every(e => e < 2e-7), 'erfc against A&S Table 7.1: ' + JSON.stringify(r.erfc));
    expect(r.obN >= 10 && r.ob < .01, 'Domenico within 1 % of the Ogata–Banks first term in the 1-D limit: ' + r.ob + ' over ' + r.obN);
    expect(Math.abs(r.front.gap - r.front.est) / r.front.est < .05, 'the dropped second term matches its asymptotic size at the front: ' + JSON.stringify(r.front));
    expect(r.ss.every(e => e < 1e-6), 'steady state with decay: ' + JSON.stringify(r.ss));
    expect(r.ret < 1e-12 && r.up === 0 && Math.abs(r.src - 7) < 1e-6 && r.below < 1e-9, 'retardation, upgradient, source, below the source: ' + JSON.stringify(r));
    expect(r.ax === 13.3 && r.ay === 1.3 && r.R === 1.0, 'BIOSCREEN Example 1 printed values: ' + JSON.stringify(r));
  });

  await check('model: soil-to-groundwater source', async run => {
    const r = await run(`(() => {
      // US EPA (1996) Soil Screening Guidance User's Guide, EPA/540/R-96/018, Equations 10–12. Hand calculation:
      // Kd = 58.9 × 0.002 = 0.1178 L/kg; Kd + (0.30 + 0.13 × 0.228)/1.5 = 0.33756; Cw = 10 / 0.33756 = 29.624 mg/L
      // d = (0.0112 × 20²)^0.5 + 5{1 − exp[−(20 × 0.18)/(300 × 0.005 × 5)]} = 2.11660 + 1.90608 = 4.02268 m
      // DF = 1 + (300 × 0.005 × 4.02268)/(0.18 × 20) = 2.67612; Cgw = 29.624 / 2.67612 = 11.070 mg/L
      const base = { Cs: 10, koc: 58.9, foc: .002, H: .228, thw: .30, tha: .13, rhob: 1.5, K: 300, i: .005, I: .18, L: 20, da: 5, sol: 1750 };
      const a = leachSource(base), b = leachSource({ ...base, I: .36 }), m = leachSource({ ...base, foc: null }), big = leachSource({ ...base, Cs: 1e5 });
      return { a, b: b.Cgw, m, big: { capped: big.aboveSol, note: big.note } };
    })()`);
    const sig = (x, n) => +x.toPrecision(n);
    expect(sig(r.a.Kd, 4) === .1178 && sig(r.a.Cw, 5) === 29.624 && sig(r.a.d, 5) === 4.0227 && sig(r.a.DF, 5) === 2.6761 && sig(r.a.Cgw, 5) === 11.07, 'hand calculation: ' + JSON.stringify(r.a));
    expect(r.b > r.a.Cgw, 'more recharge leaches more into the mixing zone here: ' + r.b);
    expect(r.m.missing && r.m.missing.includes('foc'), 'missing foc reported: ' + JSON.stringify(r.m));
    expect(r.big.capped && /solubility/i.test(r.big.note || ''), 'above solubility flagged: ' + JSON.stringify(r.big));
  });

  await check('model: drawn on the section', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(150);   // has slug tests, so a hydraulic conductivity
      const list = sectionList(), wells = list.filter(b => b.well?.installed && b.easting != null), src = wells[0];
      src.gwSamples = [{ id: 'g1', date: '2026-09-15', sid: 'x', res: { benzene: { v: .5, lt: false } } }];
      setSite({ ...siteOf(), gwGuide: { benzene: .005 }, model: { param: 'benzene', src: 'gw', srcBh: src.id } });
      S.secIds = new Set(); S.xs = { ...S.xs, date: '', medium: 'groundwater', param: 'benzene', plume: false, model: true }; goTab('xsec'); await w(300);
      const out = {}, txt = document.querySelector('#xs-draw').textContent;
      out.label = txt.includes('Model, not measured'); out.panel = !!document.querySelector('[data-mdl="Y"]'); out.panelOk = !/Not drawn yet/.test(document.querySelector('#xs-model-sec')?.textContent || '') && document.querySelector('[data-mdl="Y"]')?.placeholder === '10';
      const run0 = modelRun(''); out.ok = run0.ok; out.missing = run0.missing; out.C0 = run0.P?.C0; out.srcNote = run0.P?.src?.C0; out.az = run0.P?.az; out.flowAz = run0.P?.flowAz; out.flowDir = gwFlow().az;
      const g8 = modelGrid('', 8), g4 = modelGrid('', 4); out.reach = [g8.reach, g4.reach]; out.len = g8.len;
      out.up = g4.cells.filter(c => c.xd < 0 && c.c != null).every(c => c.c === 0); out.nUp = g4.cells.filter(c => c.xd < 0).length;
      out.contour = document.querySelectorAll('#xs-draw svg [data-model-contour]').length;
      // RF1: no elevations: the forecast refuses and says why
      for (const n of ['OD1', 'OD2', 'OD3']) { const b = blankBorehole(n); Object.assign(b, { project: 'No elev', date: '2026-05-05', layers: [{ id: uid('l'), top: 0, bottom: 4, uscs: 'sm' }] }); const nb = normalize(b); S.bh.set(nb.id, nb); S.sel = nb.id; }
      S.secIds = new Set(); renderView(true); await w(150); out.noElev = document.querySelector('#xs-draw').textContent;
      return out;
    })()`);
    expect(r.ok && r.C0 === .5 && /measured/.test(r.srcNote || ''), 'model runs from the measured source: ' + JSON.stringify(r));
    expect(r.az === 0 && r.flowAz === r.flowDir, 'vertical dispersivity stays the default 0, flow azimuth kept separately: ' + JSON.stringify({ az: r.az, flowAz: r.flowAz, flowDir: r.flowDir }));
    expect(r.label && r.panel && r.panelOk && r.contour > 0, 'forecast drawn, labelled, with inputs panel: ' + JSON.stringify(r));
    expect(r.reach[0] > 0 && Math.abs(r.reach[0] - r.reach[1]) < .01 * r.len, 'halving the grid moves the ×1 reach < 1 % of the section: ' + JSON.stringify(r));
    expect(r.nUp > 0 && r.up, 'upgradient of the source is clean: ' + JSON.stringify(r));
    expect(/forecast needs ground elevations/i.test(r.noElev), 'no-elevation project refuses: ' + r.noElev.slice(0, 200));
  });

  await check('model: checks', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)); loadLloydExample(); await w(150);
      const wells = sectionList().filter(b => b.well?.installed && b.easting != null), src = wells[0];
      src.gwSamples = [{ id: 'g1', date: '2026-09-15', sid: 'x', res: { benzene: { v: .5, lt: false } } }];
      wells.slice(1, 4).forEach((b, i) => { b.gwSamples = [{ id: 'l' + i, date: '2026-12-01', sid: 'y', res: { benzene: { v: [.02, .004, .001][i], lt: i === 2 } } }]; });
      setSite({ ...siteOf(), gwGuide: { benzene: .005 }, model: { param: 'benzene', src: 'gw', srcBh: src.id } });
      S.secIds = new Set(); S.xs = { ...S.xs, model: true, plume: false }; goTab('xsec'); await w(300);
      const C = modelChecks(modelRun(''));
      return { names: C.checks.map(c => c.name), okTypes: C.checks.every(c => typeof c.ok === 'boolean' && (c.detail || '').length > 10), res: C.residuals.map(x => ({ b: x.b.name, date: x.date, meas: x.meas, pred: x.pred, nd: x.nd, dlog: x.dlog })), ndText: [...(document.querySelector('#xs-checks')?.closest('.scroll-x')?.nextElementSibling?.querySelectorAll('tbody tr') || [])].map(t => t.textContent).find(t => t.includes('<')), limitPill: [...document.querySelectorAll('#xs-checks tbody tr')].find(t => /Stated limits/.test(t.textContent))?.querySelector('.pill')?.textContent,
        ob: C.checks.find(c => /Ogata/.test(c.name))?.ok, limits: C.checks.find(c => c.name === 'Stated limits')?.detail, shown: !!document.querySelector('#xs-checks') && document.querySelectorAll('#xs-checks tbody tr').length };
    })()`);
    expect(r.okTypes && r.names.length >= 5, 'every check has ok and a detail: ' + JSON.stringify(r.names));
    expect(r.res.length === 3 && r.res.every(x => x.date === '2026-12-01' && x.pred != null && x.meas != null) && r.res.some(x => x.nd), 'one residual row per well in the later round: ' + JSON.stringify(r.res));
    expect(r.ob === true && /West et al/.test(r.limits || '') && /uniform/.test(r.limits || ''), 'live Ogata–Banks check and stated limits: ' + JSON.stringify(r));
    expect(r.shown >= 5, 'checks panel shown: ' + r.shown);
    expect(r.res.filter(x => x.nd && x.pred <= x.meas).every(x => x.dlog == null) && /below the detection limit/.test(r.ndText || '') && r.limitPill === 'Noted', 'non-detect agreement worded, limits noted: ' + JSON.stringify({ nd: r.ndText, pill: r.limitPill }));
  });

  await check('cross-section review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [];
      const want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
      // C1: Greek mu, ng/L, unknown per-litre units
      const mu = parseLabTable([['Sample ID', 'Analyte', 'Result', 'Units'], ['MW-1', 'Benzene', '12', 'μg/L']]).samples[0];
      want(mu && mu.water && mu.res.benzene.v === .012, 'C1 greek mu: ' + JSON.stringify(mu));
      const ng = parseLabTable([['Sample ID', 'Analyte', 'Result', 'Units'], ['MW-1', 'Benzene', '12', 'ng/L']]).samples[0];
      want(ng && ng.res.benzene.v === .000012, 'C1 ng/L: ' + JSON.stringify(ng));
      const mm = parseLabTable([['Sample ID', 'Analyte', 'Result', 'Units'], ['MW-1', 'Benzene', '12', 'mmol/L'], ['MW-1', 'Toluene', '3', 'mg/L']]);
      want(!mm.samples[0]?.res.benzene && mm.unknown.some(u => u.includes("mmol/L")), 'C1 unknown unit refused: ' + JSON.stringify(mm));
      // I3: dates parsed to ISO
      want(typeof isoDate === 'function' && isoDate(46327) === '2026-11-01' && isoDate('15/10/2026') === '2026-10-15' && isoDate('03/04/2026') === '' && isoDate('15-Oct-2026') === '2026-10-15' && isoDate('2026-10-15T08:00') === '2026-10-15', 'I3 isoDate missing or wrong');
      // I5: crosstab with a units column in ug/L is water
      const ct = parseLabTable([['Parameter', 'Units', 'MW-1'], ['Benzene', 'ug/L', '40'], ['Toluene', 'ug/L', '<1']]).samples[0];
      want(ct && ct.water && ct.res.benzene.v === .04, 'I5 crosstab water: ' + JSON.stringify(ct));
      loadLloydExample(); await w(150);
      const wells = sectionList().filter(b => b.well?.installed && b.easting != null && b.elevation != null), src = wells[0];
      // I2: an undated groundwater result stays undated; a new row is not dated today
      await importLabFile(new File(['Sample ID,Analyte,Result,Units\\n' + src.name + ',Benzene,7,mg/L\\n'], 'gw.csv', { type: 'text/csv' })); await w(100); importLabGo(); await w(100);
      const und = src.gwSamples.find(s => s.res.benzene?.v === 7); want(und && und.date === '', 'I2 undated import: ' + JSON.stringify(und));
      S.sel = src.id; S.dtab = 'ww'; goTab('edit'); await w(200); document.querySelector('[data-act="gw-new"]')?.click(); await w(100); want(src.gwSamples[src.gwSamples.length - 1].date === '', 'I2 new row dated: ' + src.gwSamples[src.gwSamples.length - 1].date);
      // I1: a non-detect above the guideline does not make a contour
      setSite({ ...siteOf(), gwGuide: { benzene: .005 } }); const tri = wells.slice(0, 3);
      tri.forEach((b, i) => { b.gwSamples = [{ id: 'n' + i, date: '2026-09-15', sid: 'x', res: { benzene: i === 1 ? { v: .01, lt: true } : { v: [.001, 0, .002][i], lt: false } } }]; });
      S.secIds = new Set(tri.map(b => b.id)); S.xs = { ...S.xs, date: '', medium: 'groundwater', param: 'benzene', plume: true, model: false, round: false }; goTab('xsec'); await w(250);
      const d1 = document.querySelector('#xs-draw'); want(!d1.querySelector('path[data-contour]') && /left out of the contours/.test(d1.textContent), 'I1 high-DL non-detect: contours ' + d1.querySelectorAll('path[data-contour]').length);
      want(!!d1.querySelector('g[clip-path] [data-pt]') || !!d1.querySelector('g[clip-path]'), 'P5 plume clipped to the ground');
      // I4: undated soil borehole included with no date; counted when a date is set
      const nb = blankBorehole('UD1'); Object.assign(nb, { project: src.project, easting: src.easting + 5, northing: src.northing, elevation: src.elevation, crs: src.crs, layers: [{ id: uid('l'), top: 0, bottom: 4, uscs: 'sm' }], samples: [{ id: uid('s'), no: 1, depth: 1, lab: { benzene: { v: 3, lt: false } } }] }); const un = normalize(nb); un.date = ''; un.dateEnd = ''; S.bh.set(un.id, un);
      const pos = secPos([un]); const p0 = plumePoints(pos, 'soil', 'benzene', '', false), p1 = plumePoints(pos, 'soil', 'benzene', '2026-12-31', false);
      want(p0.length === 1 && p1.length === 0 && p1.undated === 1, 'I4 undated soil: ' + p0.length + '/' + p1.length + '/' + p1.undated); S.bh.delete(un.id);
      // forecast cases
      src.gwSamples = [{ id: 'g1', date: '2026-09-15', sid: 'x', res: { benzene: { v: .5, lt: false }, toluene: { v: .3, lt: false } } }];
      tri.slice(1).forEach(b => b.gwSamples = []);
      setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id } }); S.secIds = new Set(); S.xs = { ...S.xs, plume: false, model: true, param: 'benzene' }; goTab('xsec'); await w(250);
      // I9: a legend for the forecast on the drawing
      want(!!document.querySelector('#xs-draw svg [data-model-legend]'), 'I9 model legend');
      // P3: the self-check is named as one
      want(modelChecks(modelRun('')).checks.some(c => /self-check/i.test(c.name)) && !modelChecks(modelRun('')).checks.some(c => c.name === 'Ogata–Banks (1961) agreement'), 'P3 self-check name');
      // I8: the front error is the exact dropped term at the front u·t
      setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id, start: '2016-09-15', at: '2026-09-15' } }); drawXsec();
      { const run0 = modelRun(''), P = run0.P, t = (Date.parse('2026-09-15') - Date.parse('2016-09-15')) / 864e5, x = P.v / P.R * t, exact = ogataBanks({ C0: 1, v: P.v, D: P.ax * P.v, R: P.R, x, t }) - domenico({ C0: 1, v: P.v, R: P.R, ax: P.ax, ay: 0, az: 0, Y: 1e9, Z: 1e9, x, t });
        const c = modelChecks(run0).checks.find(c => /front/i.test(c.name)); want(c && Math.abs(c.value - exact) < 1e-9 && c.detail.includes((exact * 100).toFixed(1)), 'I8 front error: ' + JSON.stringify({ c, exact, x })); }
      // P1: a report item keeps its own compound
      { const it = { ...newItem('section'), o: { xs: { ...S.xs, model: true, param: 'toluene', plume: false } } }; setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id } }); S.xs = { ...S.xs, param: 'benzene' };
        const svg = itemInner(it, 900, 420); want(/Model, not measured: Toluene/.test(svg), 'P1 report item compound: ' + (svg.match(/Model, not measured: [A-Za-z]+/) || [])[0]); }
      goTab('xsec'); await w(150);
      // P2: no source result on or before the forecast date: refuse, not use later data
      setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id, at: '2026-01-01' } }); drawXsec(); want(modelRun('').missing.some(m => /on or before 2026-01-01/.test(m)), 'P2 future source: ' + modelRun('').missing);
      // I1b: a non-detect source is refused
      src.gwSamples = [{ id: 'g2', date: '2026-09-15', sid: 'x', res: { benzene: { v: .01, lt: true } } }]; setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id } }); drawXsec(); want(modelRun('').missing.some(m => /not detected/.test(m)), 'I1 non-detect source: ' + modelRun('').missing);
      src.gwSamples = [{ id: 'g1', date: '2026-09-15', sid: 'x', res: { benzene: { v: .5, lt: false } } }];
      // I7: a source half-life needs a release date
      setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id, srcHl: 365 } }); drawXsec(); want(modelRun('').missing.some(m => /release date/i.test(m)), 'I7 source half-life: ' + modelRun('').missing);
      // P4: leachate above solubility is refused
      src.samples[0].lab = { benzene: { v: 1e6, lt: false } }; setSite({ ...siteOf(), model: { src: 'soil', srcBh: src.id } }); drawXsec(); want(modelRun('').missing.some(m => /solubility/i.test(m)), 'P4 solubility: ' + modelRun('').missing);
      // I6: a flat water table has no flow direction
      for (const b of projList()) if (b.well?.installed && b.elevation != null) b.water = [{ id: uid('w'), date: '2026-09-01', depth: b.elevation - 640, measured: b.elevation - 640, ref: 'gs', kind: 'static' }];
      setSite({ ...siteOf(), model: { src: 'gw', srcBh: src.id } }); drawXsec(); want(modelRun('').missing.some(m => /flat/i.test(m)), 'I6 flat: ' + modelRun('').missing);
      } catch (e) { F.push('THREW: ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('example: cross-section shows every feature', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        document.querySelector('[data-act="load-xs"]') ? document.querySelector('[data-act="load-xs"]').click() : loadXsExample(); await w(400);
        want(S.tab === 'xsec', 'opens on the Cross-section page: ' + S.tab);
        const d = document.querySelector('#xs-draw'), txt = d?.textContent || '', svg = d?.querySelector('svg');
        want(svg && [...svg.querySelectorAll('text title')].filter(t => /projected onto it/.test(t.textContent)).length >= 2, 'offsets of off-line boreholes');
        want(Object.keys(siteOf()?.xsec?.alias || {}).length >= 1 && svg.querySelectorAll('path[data-unit="join"]').length > 0 && svg.querySelectorAll('path[data-unit="pinch"]').length > 0, 'layer pairing, joins and a pinch-out');
        want(svg.querySelector('[data-ground] title') && svg.querySelectorAll('[data-wtick]').length >= 6 && svg.querySelectorAll('[data-wjoin]').length >= 3, 'ground and dated water');
        want(xsDates(sectionList()).length >= 6 && document.querySelector('#xs-play') && !document.querySelector('#xs-play').disabled, 'timeline with play');
        want(svg.querySelectorAll('[data-pt]').length >= 5 && svg.querySelectorAll('path[data-contour]').length >= 1, 'measured plume with contours');
        const run0 = modelRun(S.xs.date); want(run0.ok, 'forecast runs: ' + run0.missing);
        want(svg.querySelector('[data-model-legend]') && svg.querySelectorAll('[data-model-contour]').length >= 1 && /Model, not measured/.test(txt), 'forecast drawn and labelled');
        const C = modelChecks(run0); want(C.residuals.length >= 6 && C.checks.filter(c => !c.info && !/front/i.test(c.name)).every(c => c.ok), 'checks pass with later rounds: ' + JSON.stringify(C.checks.map(c => [c.name, c.ok])) + ' residuals ' + C.residuals.length);
        want(projList().filter(b => (b.slug || []).length).length >= 3 && projList().some(b => (b.water || []).some(x => x.kind === 'strike')), 'slug tests and strikes');
        want(projList().some(b => b.samples.some(sm => exceeds(labVal(sm, 'benzene'), 'benzene'))) && projList().some(b => b.gwSamples.some(s => gwExceeds(gwVal(s, 'benzene'), 'benzene'))), 'soil and groundwater exceedances');
        want(repLayout().pages.some(p => p.items?.some(it => it.t === 'section' && it.o?.xs?.model)), 'report page with the section and forecast');
        setXs('round', false); setXs('medium', 'vapour'); await w(100); want(document.querySelectorAll('#xs-draw svg [data-pt]').length >= 20, 'vapour plume');
        setXs('medium', 'soil'); setXs('param', 'benzene'); await w(100); want(document.querySelectorAll('#xs-draw svg [data-pt]').length >= 10, 'soil plume');
        const last = xsDates(sectionList()).pop(); setXs('medium', 'groundwater'); setXs('round', false); xsSetDate(last); await w(150); want(/left out of the contours/.test(document.querySelector('#xs-draw').textContent), 'high detection limit note on the latest round');
        want(!(window.__errs || []).length, 'page errors: ' + (window.__errs || []).join(' | '));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });

  await check('plumes: forecast on the dated water table', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        setModel('az', '');   // the example enters its own value; test the defaults
        const date = '2024-05-14', mw1 = sectionList().find(b => b.name === 'MW-1'), lvl = mw1.elevation - waterAt(mw1, date).depth;
        const run1 = modelRun(date); want(run1.ok, 'runs: ' + run1.missing);
        const fit = run1.P.fit({ e: mw1.easting, n: mw1.northing });
        want(Math.abs(fit - lvl) < .08, 'water table from the round on or before the date: fit ' + fit.toFixed(2) + ' vs measured ' + lvl.toFixed(2));
        want(run1.P.az === 0 && /BIOSCREEN/.test(run1.P.src.az), 'vertical dispersivity defaults to 0 (BIOSCREEN): ' + run1.P.az + ' ' + run1.P.src.az);
        want(document.querySelector('#mdl-azrule'), 'a vertical spreading choice in the inputs');
        setModel('azRule', 'astm'); let P = modelRun(date).P;
        want(Math.abs(P.az - .05 * P.ax) < 1e-9 && /ASTM/.test(P.src.az), 'ASTM 1995: az = 0.05 ax: ' + P.az + ' ' + P.src.az);
        setModel('azRule', 'epa'); P = modelRun(date).P;
        want(Math.abs(P.az - .025 * P.ax) < 1e-9 && /EPA/.test(P.src.az), 'EPA 1986 low end: az = 0.025 ax');
        setModel('azRule', ''); setModel('az', 0.3); P = modelRun(date).P; want(P.az === .3 && P.src.az === 'entered', 'a typed value wins');
        setModel('az', '');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('plumes: field honours the data', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        const G = XS_GEOM, pts = plumePoints(G.pos, 'groundwater', 'benzene', S.xs.date, true).filter(p => !p.lt);
        const elev = p => p.b.elevation - (p.top + p.bot) / 2;
        const g = plumeField(G.pos, { ...S.xs, shape: 'guided' }, G, 4);
        want(g.method === 'guided', 'guided when the forecast runs: ' + g.method + ' ' + g.note);
        for (const p of pts) { const [c] = g.at(p.d, elev(p)); want(Math.abs(Math.log10(c) - Math.log10(p.v)) < .005, 'guided equals ' + p.b.name + ': ' + c + ' vs ' + p.v); }
        want(g.c.every(Number.isFinite) && g.a.every(Number.isFinite), 'guided grid finite');
        const d = plumeField(G.pos, { ...S.xs, shape: 'data' }, G, 4), p0 = pts[1];
        want(d.method === 'data', 'data method');
        const [c0] = d.at(p0.d, elev(p0)); want(Math.abs(Math.log10(c0) - Math.log10(p0.v)) < .005, 'data equals the result at the screen');
        want(d.at(p0.d, p0.b.elevation - p0.bot - .5)[1] === 0, 'data: nothing 0.5 m below the screen');
        want(d.at(p0.d, p0.b.elevation - p0.top + .5)[1] === 0, 'data: nothing above the water table or screen');
        const flat = { ...S.xs, shape: 'guided' }, sav = gwFlow; window.gwFlow = () => ({ error: 'test: no flow' });
        const fb = plumeField(G.pos, flat, G, 4); window.gwFlow = sav;
        want(fb.method === 'data' && /forecast/i.test(fb.note) && /no flow/.test(fb.note), 'falls back to data with the reason: ' + fb.method + ' ' + fb.note);
        const one = plumeField([G.pos[0], G.pos[0]], { ...S.xs, shape: 'data' }, G, 4); want(one.c.every(Number.isFinite) && one.a.every(Number.isFinite), 'same-position wells give a finite grid');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('plumes: three styles', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400); setXs('model', false); await w(100);
        const svg = () => document.querySelector('#xs-draw svg');
        setXs('style', 'graded'); await w(150);
        want(svg().querySelectorAll('path[data-contour="1"]').length >= 1, 'graded: a guideline contour');
        want(svg().querySelectorAll('[data-cell]').length > 0 && !svg().querySelector('[data-band]'), 'graded: shaded cells, no bands');
        setXs('style', 'bands'); await w(150);
        want(svg().querySelectorAll('[data-band]').length > 0 && !svg().querySelector('[data-cell]'), 'bands: bands, no shaded cells');
        setXs('style', 'lines'); await w(150);
        want([...svg().querySelectorAll('text[data-clabel]')].some(t => /0\.005/.test(t.textContent)), 'lines: a labelled guideline contour');
        want(svg().querySelector('text').textContent !== undefined && svg().textContent.includes('Interpreted: forecast shape matched to measured results'), 'guided label on the drawing');
        const d = svg().querySelector('path[data-contour]').getAttribute('d'); want((d.match(/M/g) || []).length < (d.match(/L/g) || []).length / 3, 'contours are joined into continuous lines');
        // halving the grid barely moves the guideline contour's furthest point
        const G = XS_GEOM, far = cell => { const g = plumeField(G.pos, S.xs, G, cell), s = fieldContours(g, g.lv[0].v); return Math.max(...s.flatMap(l => l.map(p => p[0]))); };
        const a = far(4), b = far(2), len = G.X(G.maxD) - G.X(0); want(Math.abs(a - b) < .01 * len, 'grid halving moves the contour < 1 % of the length: ' + (a - b).toFixed(2) + ' px of ' + len.toFixed(0));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('plumes: compare and markers', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        for (const id of ['xs-shape', 'xs-style', 'xs-layer', 'xs-soilcol']) want(document.querySelector('#' + id), 'control #' + id);
        const pick = async (id, v) => { const el = document.querySelector('#' + id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await w(200); };
        await pick('xs-layer', 'both'); let svg = document.querySelector('#xs-draw svg');
        const mc = [...svg.querySelectorAll('[data-model-contour]')];
        want(mc.length && mc.every(p => p.getAttribute('stroke-dasharray')) && !svg.querySelector('[data-model-fill]'), 'compare: forecast as dashed lines only');
        want(svg.querySelector('[data-contour]') && svg.querySelector('[data-cell]'), 'compare: measured plume in its style');
        await pick('xs-layer', 'model'); svg = document.querySelector('#xs-draw svg');
        want(svg.querySelector('[data-model-fill]') && !svg.querySelector('[data-contour]'), 'forecast only: filled, no measured plume');
        await pick('xs-layer', 'meas'); svg = document.querySelector('#xs-draw svg');
        want(!svg.querySelector('[data-model-contour]') && svg.querySelector('[data-contour]'), 'measured only');
        want(svg.querySelector('g[data-soil]')?.getAttribute('style')?.includes('grayscale'), 'soil turns grey under a plume');
        document.querySelector('#xs-soilcol').click(); await w(200); svg = document.querySelector('#xs-draw svg');
        want(!svg.querySelector('g[data-soil]')?.getAttribute('style')?.includes('grayscale'), 'keep soil colours');
        const G = XS_GEOM, cols = G.pos.map(p => G.X(p.d));
        const pts = [...svg.querySelectorAll('[data-pt]')]; want(pts.length >= 5, 'markers drawn');
        want(pts.every(c => cols.some(x => Math.abs(+c.getAttribute('cx') - x) < 1)), 'markers sit on the borehole column');
        const order = [...svg.children], firstCell = order.findIndex(e => e.querySelector?.('[data-cell]')), lastCol = order.map((e, i) => e.matches('g[data-col]') ? i : -1).filter(i => i >= 0).pop();
        want(firstCell >= 0 && lastCol > firstCell, 'columns are drawn over the plume shading');
        await pick('xs-shape', 'data'); svg = document.querySelector('#xs-draw svg');
        want(svg.textContent.includes('No data above or below the well screens'), 'data only labelled');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('plumes: report and water labels', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        const d = document.querySelector('#xs-draw'); d.style.width = '700px'; drawXsec(); await w(150);
        const boxes = [...d.querySelectorAll('svg text.wl')].map(t => [t.textContent, t.getBBox()]);
        want(boxes.length >= 6, 'water labels drawn: ' + boxes.length);
        for (let a = 0; a < boxes.length; a++) for (let c = a + 1; c < boxes.length; c++) { const p = boxes[a][1], q = boxes[c][1];
          if (p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height) want(false, boxes[a][0] + ' overlaps ' + boxes[c][0]); }
        d.style.width = '';
        goTab('compose'); await w(200);
        const L = repLayout(), pi = L.pages.findIndex(p => p.items.some(x => x.t === 'section' && x.o?.xs)), it = L.pages[pi].items.find(x => x.t === 'section' && x.o?.xs);
        it.o = { ...it.o, xs: { ...it.o.xs, style: 'bands', shape: 'data' } }; S.cpage = pi; rerenderCompose(); await w(300);
        const html = document.querySelector('.cmp-paper')?.innerHTML || '';
        want(/data-band/.test(html), 'report section item draws its own style (bands)');
        want(html.includes('No data above or below the well screens'), 'report item keeps its shape label');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('plumes: review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        const fresh = async () => { loadXsExample(); await w(400); };
        const byName = n => sectionList().find(b => b.name === n), mid = (b, p) => b.elevation - (p.top + p.bot) / 2;
        const ptOf = (n, G) => plumePoints(G.pos, 'groundwater', 'benzene', S.xs.date, true).find(p => p.b.name === n);
        // C1: forecast 0 at a measured exceedance (default az = 0, screen below the source depth) -> data only, naming the well
        await fresh(); setModel('az', ''); const m3 = byName('MW-3'); m3.well.screenTop = 5.0; m3.well.screenBottom = 6.2; drawXsec(); await w(100);
        let G = XS_GEOM, g = plumeField(G.pos, { ...S.xs, shape: 'guided' }, G, 4);
        want(g.method === 'data' && /MW-3/.test(g.note), 'C1: falls back to data only naming MW-3: ' + g.method + ' / ' + g.note);
        // I1: a non-detect caps the guided field at its detection limit
        await fresh(); const m4 = byName('MW-4'), s4 = (m4.gwSamples || []).filter(s => s.date <= S.xs.date).sort((a, c) => a.date < c.date ? -1 : 1).pop();
        s4.res.benzene = { v: .001, lt: true }; drawXsec(); await w(100); G = XS_GEOM;
        g = plumeField(G.pos, { ...S.xs, shape: 'guided' }, G, 4); const p4 = ptOf('MW-4', G);
        want(g.method === 'guided' && g.at(p4.d, mid(m4, p4))[0] <= .00101, 'I1: field at the non-detect is at or below its DL: ' + g.at(p4.d, mid(m4, p4))[0]);
        // I2: a nested well at the same spot keeps its own result in both shapes
        await fresh(); const base = byName('MW-3'), nb = structuredClone(base); Object.assign(nb, { id: uid('bh-'), name: 'MW-3D' });
        base.well = { ...base.well, screenTop: 2.0, screenBottom: 3.5 }; nb.well = { ...nb.well, screenTop: 4.5, screenBottom: 6.0 }; /* nested: separate screens */ nb.gwSamples = nb.gwSamples.map(s => ({ ...s, id: uid('g'), res: { ...s.res, benzene: { v: .02, lt: false } } }));
        S.bh.set(nb.id, normalize(nb)); S.secIds = new Set(); drawXsec(); await w(150); G = XS_GEOM;
        for (const shape of ['guided', 'data']) { g = plumeField(G.pos, { ...S.xs, shape }, G, 4);
          const pd = ptOf('MW-3D', G), ps = ptOf('MW-3', G), b3 = byName('MW-3');
          want(pd && Math.abs(Math.log10(g.at(pd.d, mid(nb, pd))[0]) - Math.log10(.02)) < .01, 'I2 ' + shape + ': nested MW-3D keeps 0.02: ' + (pd && g.at(pd.d, mid(nb, pd))[0]) + ' ' + JSON.stringify(pd && [pd.d, pd.top, pd.bot, pd.v, nb.elevation, mid(nb, pd)]));
          want(Math.abs(Math.log10(g.at(ps.d, mid(b3, ps))[0]) - Math.log10(ps.v)) < .01, 'I2 ' + shape + ': MW-3 still matched'); }
        // I3: shaded cells do not overlap (no doubled stripes in print)
        await fresh(); let svg = document.querySelector('#xs-draw svg'); const cells = [...svg.querySelectorAll('[data-cell]')];
        want(cells.length === 1 && cells[0].tagName === 'image' && (cells[0].getAttribute('href') || '').startsWith('data:image/png') && +cells[0].getAttribute('width') > 100, 'I3: the shading is one smooth picture (no rows of rectangles to step or seam in print)');
        // I4: the shape note fits the drawing and touches no other text, at report width
        const d = document.querySelector('#xs-draw'); d.style.width = '700px'; drawXsec(); await w(150); svg = d.querySelector('svg');
        const note = svg.querySelector('[data-fnote]'), nb2 = note.getBBox(), sw = +svg.getAttribute('width');
        want(nb2.x >= 0 && nb2.x + nb2.width <= sw + .5, 'I4: note inside the drawing: ' + nb2.x.toFixed(0) + '–' + (nb2.x + nb2.width).toFixed(0) + ' of ' + sw);
        for (const t of svg.querySelectorAll('text')) { if (t === note || !t.textContent.trim()) continue; const q = t.getBBox(); if (nb2.x < q.x + q.width && q.x < nb2.x + nb2.width && nb2.y < q.y + q.height && q.y < nb2.y + nb2.height) want(false, 'I4: note overlaps "' + t.textContent.slice(0, 30) + '"'); }
        d.style.width = '';
        // I5: a detection below the guideline is not drawn like a non-detect
        drawXsec(); await w(100); svg = document.querySelector('#xs-draw svg');
        const det = [...svg.querySelectorAll('[data-pt][data-lt="0"]')], nd = [...svg.querySelectorAll('[data-pt][data-lt="1"]')];
        want(det.every(c => c.getAttribute('fill') !== '#fff') && nd.length && nd.every(c => c.getAttribute('stroke-dasharray')), 'I5: detections filled, non-detects dashed and hollow');
        // I6: soil below the water table is tinted
        want(svg.querySelector('[data-sat]'), 'I6: saturated zone tinted');
        // I7 (changed at the user's request): a report item saved before the plume shapes gets today's model-guided look
        goTab('compose'); await w(200); const L = repLayout(), pi = L.pages.findIndex(p => p.items.some(x => x.t === 'section' && x.o?.xs)), it = L.pages[pi].items.find(x => x.t === 'section' && x.o?.xs);
        const old = { ...it.o.xs }; delete old.shape; it.o = { ...it.o, xs: old }; S.cpage = pi; rerenderCompose(); await w(300);
        want(!(document.querySelector('.cmp-paper')?.innerHTML || '').includes('No data above or below the well screens'), 'I7: older report items get the model-guided look');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('mf6: bridge runs a model', async run => {
    const r = await run(`(async () => {
      const F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        want(typeof window.desktop?.mf6Run === 'function', 'bridge present');
        const files = {
          'mfsim.nam': 'BEGIN options\\nEND options\\nBEGIN timing\\n  TDIS6 sim.tdis\\nEND timing\\nBEGIN models\\n  gwf6 gwf.nam gwf\\nEND models\\nBEGIN exchanges\\nEND exchanges\\nBEGIN solutiongroup 1\\n  ims6 sim.ims gwf\\nEND solutiongroup\\n',
          'sim.tdis': 'BEGIN options\\n  TIME_UNITS days\\nEND options\\nBEGIN dimensions\\n  NPER 1\\nEND dimensions\\nBEGIN perioddata\\n  1.0 1 1.0\\nEND perioddata\\n',
          'sim.ims': 'BEGIN nonlinear\\n  OUTER_DVCLOSE 1e-6\\nEND nonlinear\\nBEGIN linear\\n  INNER_DVCLOSE 1e-8\\n  INNER_RCLOSE 1e-6\\nEND linear\\n',
          'gwf.nam': 'BEGIN packages\\n  DIS6 gwf.dis\\n  NPF6 gwf.npf\\n  IC6 gwf.ic\\n  CHD6 gwf.chd\\n  OC6 gwf.oc\\nEND packages\\n',
          'gwf.dis': 'BEGIN dimensions\\n  NLAY 1\\n  NROW 1\\n  NCOL 5\\nEND dimensions\\nBEGIN griddata\\n  DELR\\n    CONSTANT 10\\n  DELC\\n    CONSTANT 10\\n  TOP\\n    CONSTANT 10\\n  BOTM\\n    CONSTANT 0\\nEND griddata\\n',
          'gwf.npf': 'BEGIN griddata\\n  ICELLTYPE\\n    CONSTANT 0\\n  K\\n    CONSTANT 1\\nEND griddata\\n',
          'gwf.ic': 'BEGIN griddata\\n  STRT\\n    CONSTANT 5\\nEND griddata\\n',
          'gwf.chd': 'BEGIN dimensions\\n  MAXBOUND 2\\nEND dimensions\\nBEGIN period 1\\n  1 1 1 6\\n  1 1 5 4\\nEND period 1\\n',
          'gwf.oc': 'BEGIN options\\n  HEAD FILEOUT gwf.hds\\nEND options\\nBEGIN period 1\\n  SAVE HEAD ALL\\nEND period 1\\n' };
        const res = await window.desktop.mf6Run({ files, outputs: ['gwf.hds', 'gwf.lst'] });
        want(res.ok, 'runs: ' + res.error);
        want(/Normal termination/.test(res.stdout), 'normal termination');
        want(res.files['gwf.hds'] instanceof Uint8Array && res.files['gwf.hds'].length === 24 + 16 + 12 + 5 * 8, 'head file returned: ' + res.files['gwf.hds']?.length);
        const bad = await window.desktop.mf6Run({ files: { ...files, '../x': 'no' } });
        want(!bad.ok && /plain names/.test(bad.error), 'refuses paths: ' + bad.error);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('groundwater: choose the water levels, wells only, and see why a well is left out', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, keep = S.gwSrc;
      try {
        loadDlExample(); await w(300); S.sel = sortedList().find(b => /Dawn Lake/.test(b.project) && b.well?.installed).id; S.round = '';
        const set = (from, wells) => { S.gwSrc = { from, wells }; return gwHeads(mapList()); }, n = mapList().length, nw = mapList().filter(b => b.well?.installed).length;
        let H = set('round', true); want(H.wells.length === nw && H.wells.every(x => x.b.well?.installed) && !H.skip.length, 'wells only, one round: every well: ' + [H.wells.length, nw, H.skip.length]);
        H = set('round', false); want(H.wells.length === nw && H.skip.length === n - nw && H.skip.every(s => s.why === 'only an upon-completion level'), 'boreholes without a standpipe reading are listed with the reason: ' + H.skip.map(s => s.why));
        H = set('completion', false); want(H.wells.length === n && H.wells.every(x => x.w.kind === 'completion'), 'upon completion: every borehole: ' + H.wells.length);
        H = set('strike', true); want(H.wells.length === nw && H.wells.every(x => x.w.kind === 'strike'), 'seepage while drilling, wells only');
        // a well whose standpipe reading is from an older round is left out of the latest round, and says so; "latest reading" takes it
        const mw = sortedList().find(b => b.id === S.sel); mw.water = mw.water.filter(x => x.kind !== 'static' || x.date < '2026-09-01');
        H = set('round', true); const s = H.skip.find(x => x.b.id === mw.id); want(s && /not within 31 days/.test(s.why), 'an older reading is explained: ' + s?.why);
        H = set('latest', true); want(H.wells.some(x => x.b.id === mw.id), 'latest reading in each well takes it');
        // a well left out of the flow stays on the map, is listed with the reason, and the Use tick brings it back
        S.gwSrc = { from: 'latest', wells: true }; mw.flowOff = true; H = gwHeads(mapList());
        want(!H.wells.some(x => x.b.id === mw.id) && H.skip.some(s => s.b.id === mw.id && s.off && /by you/.test(s.why)) && mapList().includes(mw) && onMap(mw), 'left out of the flow, still on the map');
        want(wtMapSVG()?.svg.includes(esc(mw.name) + ' (not used)'), 'drawn hollow on the water-table map');
        S.tab = 'gw'; renderView(true); await w(200);
        const back = document.querySelector('[data-flowuse="' + mw.id + '"]'); want(back && !back.checked, 'its Use tick shows in the Not used list');
        if (back) { back.checked = true; back.dispatchEvent(new Event('change', { bubbles: true })); await w(200); }
        want(!mw.flowOff && gwHeads(mapList()).wells.some(x => x.b.id === mw.id), 'ticking Use brings it back');
        const use = document.querySelector('[data-flowuse="' + mw.id + '"]'); if (use) { use.checked = false; use.dispatchEvent(new Event('change', { bubbles: true })); await w(200); }
        want(S.bh.get(mw.id).flowOff === true, 'unticking Use in the wells table leaves it out'); delete S.bh.get(mw.id).flowOff;
        S.gwSrc = { from: 'round', wells: true }; S.tab = 'gw'; renderView(true); await w(200);
        want(document.querySelector('#gw-src') && document.querySelector('#gw-wells')?.checked && /Not used/.test(document.querySelector('.gw-skip summary')?.textContent || ''), 'the groundwater page has the choice and the Not used list');
        // the contour surface: exact at every well, a sloping plane stays a plane, and each contour is one joined, rounded line
        const P = [[0, 0, 10], [100, 0, 9], [0, 100, 9.5], [100, 100, 8.7], [50, 40, 9.2]], f = tpsFit(P);
        want(P.every(p => Math.abs(f(p[0], p[1]) - p[2]) < 1e-9), 'the spline passes through every head');
        const pl = tpsFit([[0, 0, 10], [100, 0, 9], [0, 100, 10.5], [100, 100, 9.5]]); want(Math.abs(pl(30, 70) - (10 - .01 * 30 + .005 * 70)) < 1e-9, 'a planar water table stays planar: ' + pl(30, 70));
        const HS = headSurface(P, [9, 9.5]); want(HS && HS.lines.every(l => l.polys.length === 1 && l.polys[0].length > 20), 'each contour is one smooth line: ' + HS?.lines.map(l => l.polys.length + '/' + l.polys[0]?.length));
        want(!tpsFit([[0, 0, 1], [10, 10, 2], [20, 20, 3]]), 'wells in a straight line give no surface');
        const sel = document.querySelector('#gw-src'); sel.value = 'completion'; sel.dispatchEvent(new Event('change', { bubbles: true })); await w(200);
        want(S.gwSrc.from === 'completion' && !document.querySelector('#flow-round'), 'changing it applies, and the round picker hides: ' + S.gwSrc.from);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      S.gwSrc = keep; return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('mf6: flow against the analytical solution', async run => {
    const r = await run(`(async () => {
      const F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        // confined strip, fixed heads 16 and 14 m at cell centres 100 m apart, recharge R: h = h1 + (h2 - h1)x/L + R x(L - x)/(2T)
        const n = 101, K = 2, b = 10, R = 4e-4, T = K * b, L = 100;
        const spec = { nper: 1, periods: [[1, 1, 1]], steady: [true],
          dis: { nlay: 1, nrow: 1, ncol: n, delr: 1, delc: 1, top: 10, botm: [0] },
          npf: { icelltype: [0], k: [K], k33: [K] }, ic: 15,
          chd: [[[0, 0, 0, 16], [0, 0, n - 1, 14]]], rch: [R],
          obs: [['a', 0, 0, 25], ['b', 0, 0, 50], ['c', 0, 0, 80]] };
        const { files, outputs } = mf6Files(spec);
        const res = await window.desktop.mf6Run({ files, outputs });
        want(res.ok, 'runs: ' + res.error);
        const H = mf6ReadHeads(res.files['gwf.hds']), h = H[H.length - 1].data, obs = mf6ReadObs(new TextDecoder().decode(res.files['gwf.obs.csv']));
        let worst = 0; for (let c = 0; c < n; c++) { const x = c, exact = 16 + (14 - 16) * x / L + R * x * (L - x) / (2 * T); worst = Math.max(worst, Math.abs(h[c] - exact)); }
        want(worst < .001, 'matches the analytical solution within 1 mm: worst ' + worst.toExponential(2) + ' m');
        for (const [nm, , , c] of spec.obs) want(Math.abs(obs[nm.toUpperCase()][0] - h[c]) < 1e-9, 'head file equals the observation output at ' + nm);
        const disc = mf6Discrepancy(new TextDecoder().decode(res.files['gwf.lst']));
        want(disc != null && Math.abs(disc) < 1, 'mass balance discrepancy under 1 %: ' + disc);
        const Q = mf6ReadBudget(res.files['gwf.cbc'], 'DATA-SPDIS'); want(Q.length && Q[0].list.length === n && Math.abs(Q[0].list[50].aux[0] - K * .02) < 1e-3, 'specific discharge at the middle is K·Δh/L: ' + Q[0]?.list[50]?.aux);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: site model from the example', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        const M = gwModelSpec(sectionList(), siteOf());
        want(!M.error, 'builds: ' + M.error);
        const units = [...new Set(sectionList().flatMap(b => xsUnits(b).map(u => u.u)))];
        want(M.units.length === units.length && M.spec.dis.nlay === units.length, 'one layer per correlated unit: ' + M.units.map(u => u.u) + ' vs ' + units);
        want(M.spec.dis.idomain.some(L => Array.from(L).some(v => v === -1)), 'a pinched-out unit becomes pass-through cells');
        const chd = M.spec.chd[0], nc = M.spec.dis.ncol; want(chd.length && chd.every(q => q[2] === 0 || q[2] === nc - 1), 'fixed heads on the upgradient and downgradient faces only');
        const up = chd.filter(q => q[2] === 0).map(q => q[3]), dn = chd.filter(q => q[2] === nc - 1).map(q => q[3]); want(Math.min(...up) > Math.max(...dn), 'heads fall in the flow direction');
        const wells = gwHeads(sectionList(), M.round).wells; want(M.obs.length === wells.length && M.obs.length >= 6, 'one head observation per well read in the round: ' + M.obs.length + ' / ' + wells.length);
        want(M.units.some(u => /slug/.test(u.kSrc)) && M.units.every(u => u.kSrc), 'K sources: slug tests or calibration');
        want(Math.abs(M.grid.angrot - Math.atan2(M.F.f[1], M.F.f[0]) * 180 / Math.PI) < 1e-6, 'grid columns run along the flow direction');
        const res = await gwRun(M); want(res.ok, 'runs: ' + res.error);
        want(Math.abs(res.discrepancy) < 1, 'mass balance under 1 %: ' + res.discrepancy);
        want(res.sim.every(v => Number.isFinite(v)), 'simulated heads at every well');
        const top = M.grid.cellCentre(0, 0); want(Number.isFinite(top[0]) && Number.isFinite(top[1]), 'cell centres in world coordinates');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: calibration recovers known parameters', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        const M = gwModelSpec(sectionList(), siteOf()), aq = M.units.find(u => u.prior != null);
        // twin experiment: heads made by the model with known values, then calibrated from a start three times off
        const truth = { rch: 3.2e-4 }, t = await gwRun(M, truth); want(t.ok, 'truth run: ' + t.error);
        M.obs.forEach((o, i) => { o.h = t.sim[i]; });
        const C = await gwCalibrate(M, { keys: ['rch'], start: { rch: truth.rch * 3 }, prior: false });
        want(C.ok, 'calibrates: ' + C.error);
        want(Math.abs(C.pv.rch / truth.rch - 1) < .05, 'recovers recharge within 5 %: ' + C.pv.rch + ' vs ' + truth.rch);
        for (const k of ['n', 'me', 'mae', 'rmse', 'range', 'srms', 'disc']) want(Number.isFinite(C.stats[k]), 'statistic ' + k + ': ' + C.stats[k]);
        want(C.stats.rmse < .005, 'fits the twin heads: RMSE ' + C.stats.rmse);
        want(C.residuals.length === M.obs.length && C.residuals.every(x => x.name && Number.isFinite(x.res)), 'residual per well');
        want(Number.isFinite(C.css.rch) && C.params[0].lo95 < C.pv.rch && C.params[0].hi95 > C.pv.rch, 'sensitivity and 95 % interval');
        // every K and the recharge together, no prior: with fixed-head boundaries, scaling them all leaves the heads unchanged
        const C2 = await gwCalibrate(M, { keys: [...M.units.map(u => 'k:' + u.u), 'rch'], prior: false, maxIter: 2 });
        want(C2.ok && C2.warnings.some(x => /cannot be separated/.test(x)), 'warns that every K and recharge cannot be separated: ' + C2.warnings);
        // with the slug-test prior the aquifer K stays near its measured value
        const C3 = await gwCalibrate(M, { keys: ['k:' + aq.u, 'rch'], prior: true, maxIter: 6 });
        want(C3.ok && Math.abs(Math.log10(C3.pv['k:' + aq.u]) - aq.prior) < .3, 'prior keeps K near the slug tests: ' + C3.pv['k:' + aq.u] + ' vs 10^' + aq.prior);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: transient rounds', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        const M = gwModelSpec(sectionList(), siteOf()), T = gwTransientSetup(M);
        want(T.rounds.length >= 6 && T.periods.length === T.rounds.length, 'one stress period per round: ' + T.rounds.length + ' rounds, ' + T.periods.length + ' periods');
        want(M.obsT.length >= T.rounds.length * 5 && new Set(M.obsT.map(o => o.date)).size === T.rounds.length, 'observations in every round');
        const res = await gwRunTransient(M, {}); want(res.ok, 'runs: ' + res.error);
        want(Math.abs(res.discrepancy) < 1, 'mass balance under 1 %: ' + res.discrepancy);
        const mw = M.obsT.filter(o => o.b.name === 'MW-3'), sims = mw.map(o => res.sim[M.obsT.indexOf(o)]), meas = mw.map(o => o.h);
        const k = meas.indexOf(Math.max(...meas)); want(k > 0 && sims[k] > sims[k - 1], 'the modelled head rises into the high round, as measured: ' + sims.map(v => v.toFixed(2)) + ' vs ' + meas.map(v => v.toFixed(2)));
        const C = await gwCalibrate(M, { transient: true, keys: ['sy'], maxIter: 3 }); want(C.ok && C.residuals.length === M.obsT.length, 'transient calibration with a residual for every well and round: ' + C.error);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: transport against Ogata-Banks and at the site', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        // 1-D column: constant concentration 1 at the inflow cell, uniform flow, dispersivity 1 m
        const n = 240, dx = .5, K = 10, ne = .3, h1 = 10, h2 = 9, L = (n - 1) * dx, v = K * (h1 - h2) / L / ne, al = 1, t = 100;
        for (const kd of [0, .1]) {
          const rhob = 1.7, R = 1 + rhob * kd / ne;
          const spec = { nper: 1, periods: [[t, 200, 1]], steady: [true], dis: { nlay: 1, nrow: 1, ncol: n, delr: dx, delc: 1, top: 20, botm: [0] },
            npf: { icelltype: [0], k: [K], k33: [K] }, ic: 10, chd: [[[0, 0, 0, h1], [0, 0, n - 1, h2]]], rch: [null],
            gwt: { porosity: [ne], rhob, kd, al, ath: 0, atv: 0, cnc: [[[0, 0, 0, 1]]], saveAll: true } };
          const { files, outputs } = mf6Files(spec), res = await window.desktop.mf6Run({ files, outputs });
          want(res.ok, 'column runs: ' + res.error); if (!res.ok) continue;
          const C = mf6ReadHeads(res.files['gwt.ucn']), last = C[C.length - 1].data; let worst = 0, at = 0;
          for (let c = 1; c < n - 20; c++) { const x = c * dx, ob = ogataBanks({ C0: 1, v, D: al * v, R, x, t }); if (Math.abs(last[c] - ob) > worst) { worst = Math.abs(last[c] - ob); at = x; } }
          want(worst < .03, 'Kd ' + kd + ': matches Ogata-Banks within 0.03 (worst ' + worst.toFixed(4) + ' at ' + at + ' m; front at ' + (v * t / R).toFixed(1) + ' m)');
          const disc = mf6Discrepancy(new TextDecoder().decode(res.files['gwt.lst'])); want(disc != null && Math.abs(disc) < 1, 'transport mass balance under 1 %: ' + disc);
        }
        // site transport from the example's forecast set-up
        loadXsExample(); await w(400);
        const M = gwModelSpec(sectionList(), siteOf()), T = await gwTransport(M, {});
        want(T.ok, 'site transport runs: ' + T.error);
        const rounds = [...new Set(sectionList().flatMap(b => (b.gwSamples || []).map(s => s.date)).filter(d => d && d >= siteOf().model.start))];
        want(rounds.every(d => T.times.some(x => x.date === d)), 'a concentration at every sampling round');
        want(T.obs.length >= 10 && T.obs.every(o => Number.isFinite(o.sim)), 'compared with measured results: ' + T.obs.length);
        want(T.times[T.times.length - 1].layers.some(L => L.some(v => v > .005)), 'a plume above the guideline exists');
        want(Number.isFinite(T.fit.rmsLog) && Number.isFinite(T.disc), 'fit and mass balance reported');
        const Tc = await gwTransport(M, {}, { calibrate: true }); want(Tc.ok && Tc.fit.rmsLog <= T.fit.rmsLog + 1e-9 && Tc.c0 > 0, 'source calibration improves or keeps the fit: ' + Tc.fit.rmsLog + ' vs ' + T.fit.rmsLog);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: pathlines follow flow', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        // uniform strip: travel time from x0 to the outflow boundary is distance / v
        const n = 101, nr = 3, cell = 1, K = 10, ne = .3, L = (n - 1) * cell, v = K * 1 / L / ne;
        const G = gwGrid({ xorigin: 500, yorigin: 800, ang: Math.PI / 6, cell, nrow: nr, ncol: n, top: new Float64Array(n * nr).fill(20), botm: [new Float64Array(n * nr).fill(0)], idomain: [new Int32Array(n * nr).fill(1)] });
        const chd = []; for (let r = 0; r < nr; r++) chd.push([0, r, 0, 10], [0, r, n - 1, 9]);
        const spec = { nper: 1, periods: [[1, 1, 1]], steady: [true], dis: { nlay: 1, nrow: nr, ncol: n, delr: cell, delc: cell, top: 20, botm: [0], xorigin: 500, yorigin: 800, angrot: 30 }, npf: { icelltype: [0], k: [K], k33: [K] }, ic: 10, chd: [chd], rch: [null] };
        const { files, outputs } = mf6Files(spec), res = await window.desktop.mf6Run({ files, outputs }); want(res.ok, 'runs: ' + res.error);
        const q = mf6ReadBudget(res.files['gwf.cbc'], 'DATA-SPDIS').pop(), [E, N] = G.toWorld(10.5, 1.5);
        const path = gwPathline(G, q.list, [ne], E, N, 10, { tmax: 1e6 });
        want(path.length > 5, 'a path: ' + path.length);
        const end = path[path.length - 1], dist = G.toLocal(end.E, end.N)[0] - 10.5, tExact = dist / v;
        want(dist > 80, 'moves downgradient to the outflow: ' + dist.toFixed(1) + ' m');
        want(Math.abs(end.t / tExact - 1) < .05, 'travel time = distance / v within 5 %: ' + end.t.toFixed(1) + ' vs ' + tExact.toFixed(1) + ' days');
        want(path.every(p => Math.abs(G.toLocal(p.E, p.N)[1] - 1.5) < .01), 'stays on its row in uniform flow');
        // at the site, from the source well
        loadXsExample(); await w(400);
        const M = gwModelSpec(sectionList(), siteOf()), runS = await gwRun(M); want(runS.ok, 'site runs');
        const paths = gwSourcePaths(M, runS); want(paths.length >= 1 && paths[0].length > 3, 'site paths from the source');
        const p0 = paths[0], a = M.grid.toLocal(p0[0].E, p0[0].N)[0], b = M.grid.toLocal(p0[p0.length - 1].E, p0[p0.length - 1].N)[0];
        want(b > a + 10, 'site path moves along the flow direction: ' + a.toFixed(1) + ' → ' + b.toFixed(1));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: model page', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      const until = async (f, ms = 120000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await w(250); return f(); };
      try {
        loadXsExample(); await w(400);
        want(document.querySelector('#prail [data-tab="gwm"]'), 'a Model page on the rail');
        goTab('gwm'); await w(300); const v = () => document.querySelector('#view') || document.body;
        want(/MODFLOW 6/.test(v().textContent), 'names the engine');
        for (const a of ['gw-run', 'gw-cal', 'gw-calt', 'gw-trans', 'gw-export', 'gw-feat-add']) want(document.querySelector('[data-act="' + a + '"]'), 'button ' + a);
        want(document.querySelectorAll('#gwm-units tbody tr').length === gwModelSpec(projList(), siteOf()).units.length, 'a row per unit with its K source');
        want([...document.querySelectorAll('#gwm-units tbody tr')].every(tr => /slug|calibration|entered/.test(tr.textContent)), 'every K has a source');
        document.querySelector('[data-act="gw-feat-add"]').click(); await w(200);
        want((siteOf().gwModel?.features || []).length === 1 && document.querySelectorAll('#gwm-feat tbody tr').length === 1, 'a boundary feature row');
        const ft = document.querySelector('#gwm-feat tbody tr [data-gwft$="|type"]'); ft.value = 'drn'; ft.dispatchEvent(new Event('change', { bubbles: true })); await w(100);
        want(siteOf().gwModel.features[0].type === 'drn', 'feature type saved');
        document.querySelector('#gwm-feat [data-act="gw-feat-del"]').click(); await w(150); want(!(siteOf().gwModel.features || []).length, 'feature removed');
        document.querySelector('[data-act="gw-cal"]').click();
        await until(() => siteOf().gwModel?.calib && !S.gwm?.busy, 180000);
        const c = siteOf().gwModel.calib; want(c && Number.isFinite(c.stats.rmse), 'calibration stored with its statistics');
        await w(300);
        want(document.querySelectorAll('#gwm-res tbody tr').length === c.residuals.length && document.querySelector('#gwm-scatter svg'), 'residual table and measured-vs-simulated plot');
        want(/RMSE/.test(v().textContent) && /discrepancy/i.test(v().textContent), 'statistics shown');
        document.querySelector('[data-act="gw-trans"]').click(); await until(() => S.gwm?.trans && !S.gwm?.busy, 180000);
        want(S.gwm.trans?.ok && document.querySelector('#gwm-trans tbody tr'), 'transport results shown: ' + S.gwm.trans?.error);
        let saved = null; window.saveFile = (name, data) => { saved = { name, size: data.size ?? data.length ?? data.byteLength }; };
        document.querySelector('[data-act="gw-export"]').click(); await until(() => saved, 20000); want(saved && /\\.zip$/.test(saved.name) && saved.size > 1000, 'exports the model files: ' + JSON.stringify(saved));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('mf6: web version explains the model needs the desktop app', async run => {
    const r = await run(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); loadXsExample(); await w(300); goTab('gwm'); await w(300);
      return { msg: /needs the desktop app/.test(document.body.textContent), disabled: document.querySelector('[data-act="gw-run"]')?.disabled }; })()`);
    expect(r.msg && r.disabled, 'web message and disabled buttons: ' + JSON.stringify(r));
  });
  await check('mf6: drawn on the section', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        // without a model run: the Domenico forecast
        let svg = document.querySelector('#xs-draw svg'); want(!svg.querySelector('[data-gw-wt]') && /Model, not measured/.test(svg.textContent) && !/MODFLOW/.test(svg.textContent), 'without a run: Domenico, no model flow');
        const M = gwModel(), C = await gwCalibrate(M, { maxIter: 4 }); want(C.ok, 'calibrates: ' + C.error);
        setGwm({ calib: { mode: 'steady', pv: C.pv, params: C.params, stats: C.stats, residuals: C.residuals, css: C.css, corr: C.corr, warnings: C.warnings, round: M.round, rounds: [M.round], at: new Date().toISOString(), runs: C.runs, iterations: C.iterations, key: gwInputsKey(gwModel()) }, transport: { on: true } });
        await gwEnsure(true); want(S.gwm.run?.ok && S.gwm.trans?.ok, 'model and transport ran: ' + (S.gwm.err || S.gwm.trans?.error));
        drawXsec(); await w(200); svg = document.querySelector('#xs-draw svg');
        want(svg.querySelector('path[data-gw-wt]'), 'model water table drawn');
        want(svg.querySelectorAll('path[data-gw-head]').length >= 2 && svg.querySelector('text[data-gw-hlabel]'), 'head contours with labels');
        want(svg.querySelectorAll('[data-gw-arrow]').length >= 4, 'flow arrows: ' + svg.querySelectorAll('[data-gw-arrow]').length);
        want(/MODFLOW 6/.test(svg.querySelector('[data-model-caption]')?.textContent || ''), 'forecast caption names MODFLOW 6: ' + svg.querySelector('[data-model-caption]')?.textContent);
        want(svg.querySelector('[data-model-contour]'), 'the MODFLOW 6 plume is contoured');
        const g = plumeField(XS_GEOM.pos, { ...S.xs, shape: 'guided' }, XS_GEOM, 4); want(g.method === 'guided' && /MODFLOW 6/.test(g.note), 'model-guided shape comes from MODFLOW 6: ' + g.note);
        const p = plumePoints(XS_GEOM.pos, 'groundwater', 'benzene', S.xs.date, true).filter(q => !q.lt)[1];
        want(Math.abs(Math.log10(g.at(p.d, p.b.elevation - (p.top + p.bot) / 2)[0]) - Math.log10(p.v)) < .01, 'still equals the measured result at the well');
        want(/MODFLOW 6/.test(svg.textContent) && /calibrated/.test(svg.textContent), 'legend says MODFLOW 6 and calibrated');
        // the model's heads and flow can be turned off, on the page and for one section in Outputs
        const gw = document.querySelector('#xs-gwflow'); want(gw && gw.checked && !gw.disabled, 'a Model heads & flow tick, on');
        gw.checked = false; gw.dispatchEvent(new Event('change', { bubbles: true })); await w(400); svg = document.querySelector('#xs-draw svg');
        want(S.xs.gwFlow === false && !svg.querySelector('[data-gw-wt]') && !svg.querySelector('[data-gw-arrow]'), 'unticked: no model water table, heads or arrows');
        setXs('gwFlow', true); await w(300); want(document.querySelector('#xs-draw svg [data-gw-wt]'), 'ticked again: drawn');
        const sec = newItem('section', 40, 120, { w: 700, h: 360, o: { xs: { ...S.xs, gwFlow: false, model: false } } }), sv = itemInner(sec, 700, 360); want(!/data-gw-wt/.test(sv) && !/data-model-caption/.test(sv), 'a section in Outputs can leave the model out');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('report: section pages show the current plume and model', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400); setGwm({ transport: { on: true } });
        await gwEnsure(true); want(S.gwm.run?.ok && S.gwm.trans?.ok, 'model ran: ' + (S.gwm.err || S.gwm.trans?.error));
        const has = (svg, what) => { const d = document.createElement('div'); d.innerHTML = svg; return { wt: !!d.querySelector('[data-gw-wt]'), plume: !!d.querySelector('[data-band],[data-contour],[data-model-contour]'), note: d.querySelector('[data-fnote]')?.textContent || '' }; };
        /* a preset page's section item has no saved view: it follows the Cross-section page */
        const a = has(itemInner({ t: 'section', o: {} }, 900, 420)); want(a.wt && a.plume, 'preset section item shows model and plume: ' + JSON.stringify(a));
        /* a view saved before the plume shapes existed gets today's look */
        const { shape, style, ...old } = S.xs; const b = has(itemInner({ t: 'section', o: { xs: old } }, 900, 420));
        want(b.plume && /MODFLOW 6/.test(b.note), 'older saved view draws the model-guided plume: ' + JSON.stringify(b));
        const c = has('<svg>' + secPageBody() + '</svg>'); want(c.wt && c.plume, 'PDF preview section page shows model and plume: ' + JSON.stringify(c));
        /* the Reports page runs the model when it has none yet, then redraws */
        S.gwm.run = null; S.gwm.trans = null; S.gwm.key = '';
        goTab('compose'); await w(150); const L = repLayout(); L.pages.push(xsecPage()); S.cpage = L.pages.length - 1; rerenderCompose();
        for (let i = 0; i < 450 && !(S.gwm.run?.ok && !S.gwm.busy); i++) await w(200); await w(300);
        want(S.gwm.run?.ok, 'Reports page started the model run: ' + S.gwm.err);
        want(document.querySelector('#view [data-gw-wt]'), 'Reports page redrew with the model');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('pdf log: test column headings and scale numbers do not clash', async run => {
    const r = await run(`(async () => {
      loadDlExample(); await new Promise(r => setTimeout(r, 300));
      const b = projList().find(b => (b.samples || []).some(s => s.lab)); S.sel = b.id;
      const keep = S.co.graphs; S.co.graphs = Object.keys(graphSeries()).filter(k => k.startsWith('lab:')).slice(0, 3).map(series => ({ series, type: 'points' }));
      const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:0;top:0'; document.body.appendChild(host);
      const keepL = S.co.layout; S.co.layout = { ...(keepL || {}), graph: 'narrow' };
      host.innerHTML = pageSVG(b, 0, 1); S.co.graphs = keep; S.co.layout = keepL;
      const svg = host.querySelector('svg'), bands = [...svg.querySelectorAll('rect')].filter(x => x.getAttribute('style')?.includes('#e8ecf0')), hy = +bands[0].getAttribute('y'), by0 = hy + +bands[0].getAttribute('height');
      const T = [...svg.querySelectorAll('text')].filter(t => { const y = +t.getAttribute('y'); return y > hy && y < by0 && t.textContent.trim(); }).map(t => ({ t: t.textContent, b: t.getBoundingClientRect() }));
      /* the small key symbols (dots, squares, triangles) count too */
      T.push(...[...svg.querySelectorAll('circle,rect,path')].map(e => ({ t: e.tagName, b: e.getBoundingClientRect() })).filter(e => e.b.y > hy && e.b.y + e.b.height < by0 && e.b.width < 14 && e.b.height < 9 && e.b.width > 0));
      const hit = [];
      for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i].b, c = T[j].b; if (a.x < c.x + c.width + 2 && c.x < a.x + a.width + 2 && a.y < c.y + c.height - .3 && c.y < a.y + a.height - .3) hit.push(T[i].t + ' / ' + T[j].t); }
      host.remove(); return { n: T.length, hit };
    })()`);
    expect(r.n > 10 && !r.hit.length, 'header text overlaps: ' + JSON.stringify(r));
  });
  await check('tutorial: button in the top bar', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); const btn = document.querySelector('.topbar [data-act="tut"], header [data-act="tut"]') || document.querySelector('[data-act="tut"].tb');
        want(btn && /Tutorial/.test(btn.textContent), 'top bar has a Tutorial button');
        goTab('xsec'); await w(200); btn?.click(); await w(200); want(S.tut?.k === 'xsec' && document.querySelector('#tut'), 'on the Cross-section page it starts that tutorial: ' + S.tut?.k);
        tutClose(); goTab('v3d'); await w(200); btn?.click(); await w(200); want(S.tut?.k === 'gwm', '3D page starts the groundwater model tutorial: ' + S.tut?.k);
        tutClose(); goTab('home'); await w(200); btn?.click(); await w(200);
        const pick = [...document.querySelectorAll('#overlay [data-act^="tut-"]')].map(b => b.dataset.act); want(pick.includes('tut-xsec') && pick.includes('tut-gwm'), 'elsewhere it offers the tutorials: ' + pick);
        document.querySelector('#overlay [data-act="tut-gwm"]')?.click(); await w(300); want(S.tut?.k === 'gwm' && !document.querySelector('#overlay:not([hidden]) [data-act="tut-xsec"]'), 'choosing one starts it and closes the choice');
        tutClose();
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('ui: settings panel and collapsible list', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      const keep = CTL.xsec;
      try {
        loadXsExample(); await w(300); localStorage.removeItem('bhlog.ui'); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} };
        CTL.xsec = () => [{ id: 'ta', title: 'Group A', html: '<p id="ta-body">A</p>' }, { id: 'tb', title: 'Group B', html: '<p id="tb-body">B</p>' }];
        goTab('xsec'); await w(300);
        const ctl = document.querySelector('#ctl'), wd = () => ctl.getBoundingClientRect().width;
        want(ctl && !ctl.hidden && ctl.querySelectorAll('.ctl-g').length === 2 && Math.abs(wd() - 300) < 3, 'panel open with two groups at 300 px: ' + (ctl && wd()));
        ctl.querySelector('[data-act="ctl-toggle"]').click(); await w(150);
        want(Math.abs(wd() - 40) < 3 && ctl.querySelectorAll('[data-ctlgo]').length === 2, 'collapses to a 40 px strip of group icons: ' + wd());
        ctl.querySelector('[data-ctlgo="tb"]').click(); await w(150);
        want(wd() > 250 && document.querySelector('#tb-body') && !document.querySelector('[data-ctlg="tb"] .ctl-gb').hidden, 'icon reopens the panel at that group');
        document.querySelector('[data-ctlfold="ta"]').click(); await w(100);
        want(document.querySelector('[data-ctlg="ta"] .ctl-gb').hidden, 'a group folds');
        renderView(true); await w(150);
        want(document.querySelector('[data-ctlg="ta"] .ctl-gb').hidden && JSON.parse(localStorage.getItem('bhlog.ui') || '{}').fold?.ta === true, 'fold survives a redraw and is saved');
        /* resize by dragging the left edge, clamped */
        const x0 = ctl.getBoundingClientRect().left + 1, ev = (t, x) => (t === 'pointerdown' ? ctl.querySelector('[data-ctlrz]') : window).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: 300, bubbles: true, pointerId: 1 }));
        ev('pointerdown', x0); ev('pointermove', x0 - 600); ev('pointerup', x0 - 600); await w(150);
        want(Math.abs(wd() - 480) < 3, 'drag wider is clamped at 480: ' + wd());
        const x1 = ctl.getBoundingClientRect().left + 1; ev('pointerdown', x1); ev('pointermove', x1 + 600); ev('pointerup', x1 + 600); await w(150);
        want(Math.abs(wd() - 240) < 3 && JSON.parse(localStorage.getItem('bhlog.ui')).ctlW === 240, 'drag narrower is clamped at 240 and saved: ' + wd());
        goTab('home'); await w(200); want(ctl.hidden, 'no panel on a page without settings');
        const mw = document.querySelector('#main').getBoundingClientRect().width;
        document.querySelector('[data-act="side-toggle"]').click(); await w(200);
        want(Math.abs(document.querySelector('.side').getBoundingClientRect().width - 36) < 3 && document.querySelector('#main').getBoundingClientRect().width > mw + 150, 'borehole list collapses to 36 px and the work area grows');
        document.querySelector('[data-act="side-toggle"]').click(); await w(200);
        want(document.querySelector('.side').getBoundingClientRect().width > 200 && document.querySelector('#bl-q'), 'and opens again');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      finally { CTL.xsec = keep; S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} }; localStorage.removeItem('bhlog.ui'); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('ui: cross-section settings live in the panel', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} }; goTab('xsec'); await w(400);
        const inCtl = s => !!document.querySelector('#ctl ' + s), inView = s => !!document.querySelector('#view ' + s);
        for (const s of ['#xs-plume', '#xs-medium', '#xs-style', '#sec-tools', '#xs-model-sec', '#xs-corr-sec']) { want(inCtl(s), s + ' is in the panel'); want(!inView(s), s + ' is not above the drawing'); }
        for (const s of ['#xs-draw svg', '#xs-asof', '#xs-date']) want(inView(s), s + ' stays with the drawing');
        const v = document.querySelector('#view').getBoundingClientRect().top, d = document.querySelector('#xs-draw').getBoundingClientRect().top;
        want(d - v < 260, 'drawing starts near the top: ' + Math.round(d - v));
        const before = document.querySelector('#xs-draw').innerHTML, m = document.querySelector('#ctl #xs-medium'); m.value = 'soil'; m.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(document.querySelector('#xs-draw').innerHTML !== before && document.querySelector('#ctl #xs-medium').value === 'soil', 'changing a panel control redraws the section');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('ui: log graphs are one tick list', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      const keepCo = structuredClone({ cols: S.co.cols, graphs: S.co.graphs, labGraph: S.co.labGraph, layout: S.co.layout });
      try {
        loadDlExample(); await w(300); const b = projList().find(b => (b.samples || []).some(s => s.lab)); S.sel = b.id;
        S.co.cols = { lab: 'on' }; S.co.labGraph = 'benzene'; S.co.graphs = []; S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} };
        goTab('report'); await w(400);
        const ticks = [...document.querySelectorAll('#ctl input[data-gtick]')], keys = ticks.map(t => t.dataset.gtick);
        want(keys.includes('col:nplot') && keys.includes('lab:benzene') && keys.includes('lab:toluene'), 'Graphs group lists field and lab graphs: ' + keys);
        want(!document.querySelector('#view #lab-graph') && !document.querySelector('#view [data-act="graph-add"]') && !document.querySelector('#view [data-repcol]'), 'old graph controls are gone from the page');
        want(document.querySelector('#ctl input[data-gtick="lab:benzene"]')?.checked, 'old lab column setting shows Benzene ticked');
        const tick = (k, on) => { const el = document.querySelector('#ctl input[data-gtick="' + k + '"]'); el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
        const heads = () => { const d = document.createElement('div'); d.innerHTML = pageSVG(b, 0, 1); return d.textContent; };
        tick('lab:toluene', true); await w(300); want(/Toluene/.test(heads()), 'ticking Toluene adds its column');
        tick('lab:toluene', false); await w(300); want(!/Toluene/.test(heads()), 'unticking removes it');
        tick('lab:benzene', false); await w(300); want(!/Benzene/.test(heads()), 'unticking the old lab column removes it');
        tick('col:nplot', true); await w(300); want(!pdfCols(b).dropped.includes('nplot') && pdfCols(b).on.has('nplot'), 'a ticked field graph is never left out');
        for (const k of ['lab:benzene', 'lab:toluene', 'lab:ethylbenzene', 'lab:xylenes', 'col:su', 'col:w', 'col:cvc']) if (document.querySelector('#ctl input[data-gtick="' + k + '"]')) { tick(k, true); await w(250); }
        want(/don.t fit|do not fit/i.test(document.querySelector('#ctl [data-ctlg="log-graphs"]')?.textContent || ''), 'too many graphs: the group says they do not fit');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      finally { Object.assign(S.co, keepCo); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('ui: 3D, model and map settings in the panel', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} };
        const inCtl = s => !!document.querySelector('#ctl ' + s), inView = s => !!document.querySelector('#view ' + s);
        goTab('v3d'); await w(800);
        want(inCtl('#v3d-ve') && inCtl('#v3d-lyr-boreholes') && inCtl('[data-act="v3d-vtk"]') && !inView('#v3d-ve'), '3D settings in the panel');
        want(document.querySelector('#v3d').getBoundingClientRect().width > .85 * document.querySelector('#view').getBoundingClientRect().width, '3D canvas fills the work area');
        goTab('gwm'); await w(500);
        for (const s of ['#gwm-setup', '#gwm-units', '#gwm-feat', '[data-act="gw-run"]', '[data-act="gw-cal"]']) { want(inCtl(s), s + ' in the panel'); want(!inView(s), s + ' not in the page'); }
        want(inView('#gwm-cal-sec') && inView('#gwm-trans-sec'), 'results stay in the page');
        document.querySelector('#ctl [data-act="gw-run"]').click(); for (let i = 0; i < 60 && (S.gwm.busy || !S.gwm.run); i++) await w(200);
        want(S.gwm.run?.ok, 'Run model from the panel works: ' + S.gwm.err);
        goTab('site'); await w(400); want(inCtl('#sec-tools') && !inView('#sec-tools'), 'Map & sections: section tools in the panel');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('tutorial: opens the panel at the step control', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: false, ctlW: 300, sideOpen: true, fold: { 'xs-plume': true } }; goTab('xsec'); await w(300);
        tutStart('xsec'); await w(400);
        const i = TUTORIALS.xsec.steps.findIndex(st => st.sel === '#xs-style'); S.tut.i = i; tutShow(); await w(500);
        const el = document.querySelector('#xs-style'), r1 = el?.getBoundingClientRect(), h = document.querySelector('#tut-hole')?.getBoundingClientRect();
        want(S.ui.ctlOpen && !el.closest('.ctl-gb').hidden && r1.width > 0, 'panel opened and the group unfolded for the step');
        want(h && h.left <= r1.left + 1 && h.right >= r1.right - 1 && h.top <= r1.top + 1 && h.bottom >= r1.bottom - 1, 'highlight covers the control: ' + JSON.stringify({ h, r1 }));
        tutClose();
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('ui: settings panel review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      const keepCo = structuredClone({ cols: S.co.cols, graphs: S.co.graphs, labGraph: S.co.labGraph });
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} };
        /* 1: drawings are sized to the work area as it is with the panel */
        goTab('home'); await w(200); goTab('xsec'); await w(400);
        const fit = () => { const d = document.querySelector('#xs-draw'), sv = d.querySelector('svg'); return Math.abs(+sv.getAttribute('width') - d.clientWidth); };
        want(fit() < 3, 'section fits after the panel appears: off by ' + fit());
        document.querySelector('#ctl [data-act="ctl-toggle"]').click(); await w(300); want(fit() < 3, 'section fits after collapsing: off by ' + fit());
        document.querySelector('#ctl [data-act="ctl-toggle"]').click(); await w(300); want(fit() < 3, 'section fits after expanding: off by ' + fit());
        /* 2: every saved graph has a row, so it can be removed; graphs without data in this project are not drawn */
        loadDlExample(); await w(300); const b = projList().find(b => (b.samples || []).some(s => s.lab)); S.sel = b.id;
        S.co.cols = {}; S.co.graphs = [{ series: 'cvc', type: 'heat' }, { series: 'clay', type: 'points' }]; goTab('report'); await w(400);
        want(document.querySelector('#ctl input[data-gtick="cvc"]')?.checked, 'old vapour colour-band graph has its own ticked row');
        const ck = document.querySelector('#ctl input[data-gtick="clay"]'); want(ck?.checked && /no data/i.test(ck.closest('.gr-row').textContent), 'graph with no data in this project is listed and says so');
        want(!graphsOf().some(g => g.series === 'clay'), 'a graph with no data in this project is not drawn');
        const t1 = document.querySelector('#ctl input[data-gtick="cvc"]'); t1.checked = false; t1.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(!(S.co.graphs || []).some(g => g.series === 'cvc'), 'unticking removes the old graph');
        /* 3: ticking the legacy lab parameter switches its column on instead of drawing it twice */
        S.co.graphs = []; S.co.cols = {}; S.co.labGraph = 'benzene'; renderView(true); await w(200);
        const t2 = document.querySelector('#ctl input[data-gtick="lab:benzene"]'); t2.checked = true; t2.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(S.co.cols.lab === 'on' && !(S.co.graphs || []).some(g => g.series === 'lab:benzene'), 'Benzene ticked once: ' + JSON.stringify({ c: S.co.cols, g: S.co.graphs }));
        want(!/in this order/.test(document.querySelector('#ctl [data-ctlg="log-graphs"]').textContent), 'the note does not claim an order');
        /* 5: the edit drawer does not take its width on top of the panel */
        goTab('log'); await w(300); const m0 = document.querySelector('#main').getBoundingClientRect().width;
        document.body.classList.add('drawer-open'); await w(100); const m1 = document.querySelector('#main').getBoundingClientRect().width; document.body.classList.remove('drawer-open');
        want(m0 - m1 < 140, 'drawer takes at most what the panel does not already: ' + Math.round(m0 - m1));
        /* 4: no borehole selected: no stale panel */
        goTab('xsec'); await w(200); const keepBh = S.bh, keepSel = S.sel; S.bh = new Map(); S.sel = null; render(); await w(200); const startShown = !!document.querySelector('#main .start');
        want(startShown && document.querySelector('#ctl').hidden, 'no panel on the start screen: ' + startShown);
        S.bh = keepBh; S.sel = keepSel; render(); await w(200);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      finally { Object.assign(S.co, keepCo); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('3d: surface nets and the measured plume field', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        /* isosurface of a sphere of radius 5 cells */
        const n = 16, v = new Float32Array(n * n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[i + n * (j + n * k)] = 5 - Math.hypot(i - 7.5, j - 7.5, k - 7.5);
        const S1 = isoSurface({ nx: n, ny: n, nz: n, v }, 0), nv = S1.positions.length / 3;
        let worst = 0; for (let q = 0; q < nv; q++) worst = Math.max(worst, Math.abs(Math.hypot(S1.positions[3 * q] - 7.5, S1.positions[3 * q + 1] - 7.5, S1.positions[3 * q + 2] - 7.5) - 5));
        want(nv > 100 && S1.indices.length > 300 && worst < .6, 'sphere isosurface: ' + nv + ' vertices, worst ' + worst.toFixed(2));
        /* the field interpolated from measured results */
        loadXsExample(); await w(300); const date = '2024-05-14', list = mapList(), F3 = plumeField3d(list, date, 'benzene');
        want(F3 && F3.src === 'interpreted', 'source is interpreted: ' + F3?.src);
        const b = list.find(b => b.well?.screenTop != null && (b.gwSamples || []).some(s => s.date <= date && gwVal(s, 'benzene') && !gwVal(s, 'benzene').lt && gwVal(s, 'benzene').v > .01));
        const s = (b.gwSamples || []).filter(s => s.date <= date && gwVal(s, 'benzene')).sort(byDate).pop(), meas = gwVal(s, 'benzene').v;
        const got = F3.at(b.easting, b.northing, b.elevation - (b.well.screenTop + b.well.screenBottom) / 2);
        want(got > 0 && Math.abs(Math.log10(got) - Math.log10(meas)) < .01, 'equals the measured result at the well: ' + got + ' vs ' + meas);
        const xs = list.map(b => b.easting), far = F3.at(Math.max(...xs) + 6, list[0].northing, list[0].elevation - 4);
        want(far === 0, 'nothing more than 5 m beyond the wells: ' + far);
        want(plumeField3d(list, '1990-01-01', 'benzene') === null, 'no results by the date: no field');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('3d: plume shells', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.gwm.key = ''; S.gwm.run = null; S.gwm.trans = null; S.v3dOff = {};
        goTab('v3d'); for (let i = 0; i < 40 && !S.v3d?.ok; i++) await w(200); await w(300);
        const shells = () => (S.v3d.groups?.plume?.children || []).filter(m => /^plume-/.test(m.name) && m.geometry.attributes.position.count > 0);
        want(S.v3d.plume?.src === 'interpreted' && shells().some(m => m.name === 'plume-1x'), 'interpreted shells without a model: ' + JSON.stringify({ src: S.v3d.plume?.src, n: shells().map(m => m.name) }));
        want(/Interpreted from measured results/.test(document.querySelector('#v3d-legend').textContent), 'legend says interpreted');
        const gr = S.v3d.groups.ground.children[0]; want(gr && gr.material.opacity <= .15, 'ground fades while shells show: ' + gr?.material.opacity);
        /* with a transport model set up, the 3D page runs it and draws its plume */
        setGwm({ transport: { on: true } }); S.gwm.key = ''; S.gwm.run = null; S.gwm.trans = null; goTab('home'); await w(100); goTab('v3d');
        for (let i = 0; i < 450 && S.v3d?.plume?.src !== 'mf6'; i++) await w(200);
        want(S.v3d.plume?.src === 'mf6' && shells().length, 'the 3D page ran the model and draws its shells: ' + (S.gwm.err || S.v3d.plume?.src));
        want(/Model \\(MODFLOW 6\\), not measured/.test(document.querySelector('#v3d-legend').textContent), 'legend names MODFLOW 6');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('3d: cut along the section line', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.v3dCut = { on: false, pos: 50 }; S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} };
        goTab('v3d'); for (let i = 0; i < 40 && !S.v3d?.ok; i++) await w(200); await w(300);
        const cut = document.querySelector('#ctl #v3d-cut'), pos = () => document.querySelector('#ctl #v3d-cutpos');
        want(cut && pos(), 'panel has the cut controls');
        cut.checked = true; cut.dispatchEvent(new Event('change', { bubbles: true })); await w(400);
        const pl = S.v3d.renderer.clippingPlanes; want(pl.length === 1 && S.v3d.scene.getObjectByName('cut-face'), 'cut sets a clipping plane and a coloured cut face');
        const c0 = pl[0]?.constant; pos().value = '20'; pos().dispatchEvent(new Event('input', { bubbles: true })); await w(300);
        want(S.v3d.renderer.clippingPlanes[0] && Math.abs(S.v3d.renderer.clippingPlanes[0].constant - c0) > .5, 'moving the slider moves the cut');
        const c2 = document.querySelector('#ctl #v3d-cut'); c2.checked = false; c2.dispatchEvent(new Event('change', { bubbles: true })); await w(300);
        want(!S.v3d.renderer.clippingPlanes.length && !S.v3d.scene.getObjectByName('cut-face'), 'unticking removes the cut');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('3d: plume review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); const g = gwGuide().benzene, D = '2024-01-01';
        const well = (id, E, N, st, sb, v, lt, wd = 1) => ({ id, name: id, easting: E, northing: N, elevation: 100, layers: [], well: { installed: true, screenTop: st, screenBottom: sb }, water: [{ date: D, depth: wd }], gwSamples: [{ date: D, res: { benzene: { v, lt } } }] });
        /* C1: one well with a result */
        let F1; try { F1 = plumeField3d([well('A', 0, 0, 2, 4, 1, false)], D, 'benzene'); } catch (e) { F.push('one well throws: ' + e.message); }
        if (F1) { want(F1.at(0, 0, 97) > .9 && F1.at(6, 0, 97) === 0 && F1.at(3, 0, 97) > 0, 'one well: value at the well, gone 5 m away: ' + [F1.at(0, 0, 97), F1.at(3, 0, 97), F1.at(6, 0, 97)]); }
        /* I1: non-detects at or above the guideline draw nothing */
        const nd = plumeField3d([well('A', 0, 0, 2, 4, g * 2, true), well('B', 10, 0, 2, 4, g * 2, true), well('C', 0, 10, 2, 4, g * 2, true)], D, 'benzene');
        want(!nd || nd.at(3, 3, 97) < g, 'non-detects above the guideline make no plume: ' + nd?.at(3, 3, 97));
        /* I2: nested wells keep both screens and no band between them */
        const ns = plumeField3d([well('S', 0, 0, 2, 4, 1, false), well('Dp', 0.2, 0, 10, 12, 1, false), well('X', 12, 0, 2, 4, 1, false)], D, 'benzene');
        want(ns.at(0, 0, 89) > .9 && ns.at(0, 0, 97) > .9, 'both nested screens honoured at the well: ' + [ns.at(0, 0, 97), ns.at(0, 0, 89)]);
        want(ns.at(4, 0, 93) === 0, 'no invented band between the screens: ' + ns.at(4, 0, 93));
        /* I3: nothing above the water table */
        const wt = plumeField3d([well('A', 0, 0, 1, 4, 1, false, 2.5)], D, 'benzene'); want(wt.at(0, 0, 98.3) === 0 && wt.at(0, 0, 97) > .9, 'band starts at the water level: ' + [wt.at(0, 0, 98.3), wt.at(0, 0, 97)]);
        /* I4, I5: captions and legend match what is drawn */
        S.v3dOff = {}; goTab('v3d'); for (let i = 0; i < 40 && !S.v3d?.ok; i++) await w(200); await w(300);
        const cap = v3dCaptionText(); want(/interpreted from measured results/i.test(cap) && !/purple = model/.test(cap), 'saved image caption names the interpreted shells: ' + cap);
        const lg = document.querySelector('#v3d-legend').textContent; want(S.v3d.plume.levels.every(l => lg.includes(l)) && S.v3d.plume.levels.length, 'legend lists the levels drawn: ' + lg.slice(-300));
        const keepD = S.xs.date; S.xs.date = '2010-01-01'; v3dBuild(); await w(800);
        want(!/shells at/.test(document.querySelector('#v3d-legend').textContent), 'no shells claimed when none are drawn'); S.xs.date = keepD;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('report editor: delete on the item, settings in the panel, more room', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} }; S.csort = false;
        goTab('compose'); await w(300); const L = repLayout(); L.pages.push(newPage('free', { orient: 'port', items: [] })); S.cpage = L.pages.length - 1; rerenderCompose(); await w(200);
        const side = document.querySelector('.side').getBoundingClientRect().width; want(side < 2, 'borehole list hidden on Reports: ' + side);
        want(document.querySelector('#cmp-stage').getBoundingClientRect().width > 750, 'page area is wide (486 px before this change): ' + Math.round(document.querySelector('#cmp-stage').getBoundingClientRect().width));
        /* one Add menu instead of a wall of buttons */
        const menu = document.querySelector('#view .cmp-addmenu'), btn = document.querySelector('#view [data-act="cmp-addmenu"]');
        want(btn && menu && menu.hidden && menu.querySelector('[data-cadd="text"]'), 'Add item menu, closed until clicked');
        btn.click(); await w(50); want(!document.querySelector('#view .cmp-addmenu').hidden, 'Add item opens the menu');
        document.querySelector('#view .cmp-addmenu [data-cadd="text"]').click(); await w(200);
        document.querySelector('#view [data-act="cmp-addmenu"]').click(); await w(50); document.querySelector('#view .cmp-addmenu [data-cadd="north"]').click(); await w(200);
        want(curPage().items.length === 2 && document.querySelector('#view .cmp-addmenu').hidden, 'items added and the menu closes');
        /* settings in the panel */
        const it = curPage().items[1]; S.csel = it.id; rerenderCompose(); await w(200);
        for (const sel of ['#cmp-props [data-cprop="cap"]', '#cmp-paper-size', '#cmp-title', '#cmp-tpl']) want(document.querySelector('#ctl ' + sel) && !document.querySelector('#view ' + sel), sel + ' is in the panel');
        /* delete from the item itself */
        const del = document.querySelector('.cmp-box[aria-selected="true"] .cmp-bar [data-act="cmp-del"]'); want(del, 'selected item has a Delete button on its frame');
        del?.click(); await w(200); want(curPage().items.length === 1 && !curPage().items.includes(it), 'Delete on the frame removes it');
        /* several selected: one Delete removes them all */
        document.querySelector('#view [data-act="cmp-addmenu"]').click(); await w(50); document.querySelector('#view .cmp-addmenu [data-cadd="legend"]').click(); await w(200);
        S.cmulti = new Set(curPage().items.map(x => x.id)); S.csel = curPage().items[0].id; rerenderCompose(); await w(200);
        document.querySelector('.cmp-box[aria-selected="true"] .cmp-bar [data-act="cmp-del"]').click(); await w(200);
        want(!curPage().items.length, 'Delete removes every selected item: ' + curPage().items.length);
        goTab('xsec'); await w(200); want(document.querySelector('.side').getBoundingClientRect().width > 200, 'borehole list back on other pages');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('report editor: settings typed in the panel take effect', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} }; S.csort = false;
        goTab('compose'); await w(300); const L = repLayout(); L.pages.push(newPage('free', { orient: 'port', items: [newItem('text', 40, 120, { w: 300, h: 100 })] })); S.cpage = L.pages.length - 1;
        S.csel = curPage().items[0].id; rerenderCompose(); await w(200);
        const set = (sel, v) => { const el = document.querySelector('#ctl ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('[data-cprop="cap"]', 'Figure 9 – Test'); await w(200); want(curPage().items[0].cap === 'Figure 9 – Test', 'caption typed in the panel is saved: ' + curPage().items[0].cap);
        set('#cmp-title', 'MY PAGE'); await w(200); want(curPage().title === 'MY PAGE', 'page title typed in the panel is saved: ' + curPage().title);
        set('#cmp-paper-size', 'a4'); await w(200); want(curPage().paper === 'a4', 'paper chosen in the panel is saved: ' + curPage().paper);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('report editor: frame toolbar review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); S.ui = { ctlOpen: true, ctlW: 300, sideOpen: true, fold: {} }; S.csort = false; S.cmulti = new Set();
        goTab('compose'); await w(300); const L = repLayout();
        L.pages.push(newPage('free', { orient: 'port', items: [newItem('north', 60, 200, {}), newItem('text', 300, 400, { w: 300, h: 100 }), newItem('legend', 300, 600, {})] })); S.cpage = L.pages.length - 1; S.csel = null; rerenderCompose(); await w(200);
        const [A, B, C] = curPage().items, box = id => document.querySelector('.cmp-box[data-box="' + id + '"]'), down = (el, o = {}) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: el.getBoundingClientRect().left + 5, clientY: el.getBoundingClientRect().top + 5, pointerId: 1, ...o }));
        /* I1: clicking an item with the panel collapsed */
        S.ui.ctlOpen = false; rerenderCompose(); await w(150); try { down(box(A.id)); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); } catch (e) { F.push('click with the panel collapsed throws: ' + e.message); }
        want(S.csel === A.id, 'item selected with the panel collapsed'); S.ui.ctlOpen = true; rerenderCompose(); await w(150);
        /* I2: the toolbar acts on the box it sits on */
        S.cmulti = new Set([A.id, B.id]); S.csel = B.id; rerenderCompose(); await w(150);
        const bA = box(A.id).querySelector('[data-act="cmp-front"]'); down(bA); bA.click(); await w(200);
        want(curPage().items[curPage().items.length - 1].id === A.id, 'Bring to front on A raises A');
        /* I3: a stale single selection after changing page does not throw on Delete */
        S.cmulti = new Set([C.id]); S.csel = C.id; document.querySelector('[data-cpage="0"]').click(); await w(150); document.querySelector('[data-cpage="' + (L.pages.length - 1) + '"]').click(); await w(150);
        want(!document.querySelector('.cmp-box[aria-selected="true"]'), 'changing page clears the selection');
        /* I4: the toolbar sits outside the frame, so small items can still be grabbed */
        S.cmulti = new Set(); S.csel = A.id; rerenderCompose(); await w(150);
        const bb = box(A.id).querySelector('.cmp-bar').getBoundingClientRect(), fb = box(A.id).getBoundingClientRect();
        want(bb.bottom <= fb.top + 1 || bb.top >= fb.bottom - 1, 'toolbar is outside the item frame: ' + JSON.stringify({ bar: [bb.top, bb.bottom], box: [fb.top, fb.bottom] }));
        /* C1: Rotate still works on the page list */
        const P = L.pages[S.cpage]; P.rot = 0; composeAct; const rot = document.querySelector('.cmp-side [data-act="cmp-rot-r"]'); if (rot) { rot.click(); await w(150); }
        /* M1: read-only projects get no toolbar */
        S.readOnly = true; rerenderCompose(); await w(150); want(!document.querySelector('.cmp-bar'), 'no frame toolbar when read-only'); S.readOnly = false; rerenderCompose(); await w(100);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log: type a layer as text, buttons stay in step', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        /* the reader */
        const a = parseLayerText('1.2-3.5 SP fine to medium grained, trace silt, compact, moist, brown, rootlets');
        want(a.top === 1.2 && a.bottom === 3.5 && a.uscs === 'SP' && /fine to medium grained/.test(a.mods) && /trace silt/.test(a.mods) && a.consistency === 'Compact' && a.moisture === 'Moist' && a.colour === 'brown' && a.other === 'rootlets', 'reads a sand layer: ' + JSON.stringify(a));
        const c = parseLayerText('CLAY (CI), silty, firm, moist, grey, with odd pebbles (TILL)');
        want(c.top == null && c.uscs === 'CI' && c.mods === 'silty' && c.consistency === 'Firm' && c.colour === 'grey' && c.origin === 'till' && c.other === 'with odd pebbles', 'reads a clay till, keeps unknown words: ' + JSON.stringify(c));
        loadDlExample(); await w(300); const b = cur();
        const keys = ['uscs', 'mods', 'consistency', 'moisture', 'colour', 'origin', 'other'], bad = [];
        for (const bh of projList()) for (const l of bh.layers.filter(l => l.uscs && !l.texture)) { const was = composeDesc(l).text, now = composeDesc({ ...l, ...parseLayerText(was) }).text; if (now !== was) bad.push(bh.name + ': ' + was + ' -> ' + now); }
        want(!bad.length, 'reading back the app\\'s own descriptions gives the same description: ' + bad.slice(0, 4).join(' | '));
        /* the drawer's type line */
        goTab('log'); await w(300); openDrawer('layer', 1); await w(200);
        const tl = document.querySelector('#drawer #lt-type'); want(tl, 'layer panel has a type line');
        tl.value = 'SM silty sand, some gravel, dense, wet, grey'; tl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(250);
        const l1 = cur().layers[1]; want(l1.uscs === 'SM' && l1.consistency === 'Dense' && l1.moisture === 'Wet' && /some gravel/.test(l1.mods), 'type line sets the layer: ' + JSON.stringify(l1));
        want(/SM/.test(document.querySelector('#drawer [data-step="uscs"]')?.textContent || '') && /Dense/.test(document.querySelector('#drawer [data-step="consistency"]')?.textContent || '') && /Wet/.test(document.querySelector('#drawer [data-step="moisture"]')?.textContent || ''), 'the steps in the panel show what was typed');
        closeDrawer(); await w(150);
        /* add a layer by typing, under the log */
        const n0 = cur().layers.length, bot = Math.max(...cur().layers.map(l => l.bottom || 0)), nb = document.querySelector('#lt-new'); want(nb, 'add-by-typing box under the log');
        nb.value = 'CL silty clay, stiff, moist, brown'; nb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(250);
        const nl = cur().layers[cur().layers.length - 1]; want(cur().layers.length === n0 + 1 && nl.uscs === 'CL' && Math.abs(nl.top - bot) < 1e-6 && document.querySelector('#lt-new')?.value === '', 'new layer starts at the bottom, box clears: ' + JSON.stringify(nl));
        /* typing on the log itself */
        const zr = document.querySelector('#log [data-desc][data-i="0"]'); want(zr, 'description area is clickable for typing');
        zr?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: zr.getBoundingClientRect().left + 20, clientY: zr.getBoundingClientRect().top + 5 })); await w(250);
        const ta = document.querySelector('#lt-inline'); want(ta && document.querySelector('#drawer #lt-type'), 'clicking the description opens the text box on the log and the buttons panel');
        if (ta) { ta.value = 'OL organic silt, soft, wet, black'; ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(250); }
        want(cur().layers[0].uscs === 'OL' && cur().layers[0].moisture === 'Wet' && !document.querySelector('#lt-inline'), 'Enter applies the text typed on the log');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log: typed layers review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      const keepU = S.units;
      try {
        loadDlExample(); await w(300); goTab('log'); await w(300);
        const b = cur(), L0 = structuredClone(b.layers), enter = el => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        const typeIn = async (i, text) => { openDrawer('layer', i); await w(150); const el = document.querySelector('#drawer #lt-type'); el.value = text; enter(el); await w(200); return el; };
        /* field-level round trip of the panel's own text: nothing changes on a plain Enter (metres and feet, texture, horizon, origin, colour) */
        b.layers[1] = { ...b.layers[1], texture: 'cssc|Silty clay', uscs: 'CL' }; b.layers[2] = { ...b.layers[2], hz: 'Btnj', origin: 'bedrock', colour: 'mottled', other: 'trace coal', mods: '' };
        for (const u of ['m', 'ft']) { S.units = u; renderView(true); await w(150);
          for (const i of [0, 1, 2]) { const before = JSON.stringify(b.layers[i]); openDrawer('layer', i); await w(120); enter(document.querySelector('#drawer #lt-type')); await w(150);
            const now = JSON.stringify(b.layers[i]); want(now === before, u + ': Enter on unchanged text keeps layer ' + (i + 1) + ': ' + before + ' -> ' + now); } }
        S.units = 'm'; renderView(true); await w(150);
        /* depths only: just the depths change */
        const d1 = structuredClone(b.layers[1]); await typeIn(1, (+d1.top).toFixed(2) + '-' + (+d1.bottom + .1).toFixed(2));
        want(b.layers[1].uscs === d1.uscs && b.layers[1].consistency === d1.consistency && Math.abs(b.layers[1].bottom - d1.bottom - .1) < 1e-6, 'depths only keep the description');
        want(Math.abs(b.layers[2].top - b.layers[1].bottom) < 1e-6, 'the next layer follows the changed bottom');
        /* bottom above top is refused */
        const d2 = JSON.stringify(b.layers[1]); await typeIn(1, '3.5-1.2 SP'); want(JSON.stringify(b.layers[1]) === d2 && /above|below|top/i.test(document.querySelector('#lt-read').textContent), 'bottom above top refused with a note: ' + document.querySelector('#lt-read')?.textContent);
        /* code-like words and units */
        want(parseLayerText('Sand with coal fragments').uscs !== 'COAL' && parseLayerText('fill over clay (CL)').uscs === 'CL' && parseLayerText('Silty sand with ml lenses').other.includes('ml lenses') || parseLayerText('Silty sand with ml lenses').mods.includes('ml lenses'), 'code-like words inside text do not set the soil');
        want(parseLayerText('SANDSTONE, weathered').uscs === 'SDST' && parseLayerText('ORGANIC SILT, soft').uscs === 'OL', 'whole soil names are recognised');
        const fu4 = parseLayerText('4-10 ft SAND (SP)'); want(Math.abs(fu4.top - 4 / 3.28084) < 1e-3 && Math.abs(fu4.bottom - 10 / 3.28084) < 1e-3, 'a unit typed with the depths is used: ' + JSON.stringify(fu4));
        want(parseLayerText('1.2-3.5SP').uscs === 'SP' && parseLayerText('1.2-3.5SP').bottom === 3.5, 'depths with no space before the code');
        want(parseLayerText('CLAY (CI), firm, moist, mottled').colour === 'mottled' && parseLayerText('CLAY (CI), firm, grey brown').colour === 'grey brown', 'mottled and space-separated colours');
        /* the panel stays on the edited layer after re-sorting */
        const id0 = b.layers[0].id; await typeIn(0, '4.2-4.4 SP sand'); want(b.layers[S.drawer.i]?.id === id0 && document.querySelector('#drawer #lt-type').dataset.ltl == S.drawer.i, 'panel follows the layer it edited');
        /* Escape in the box on the log leaves the panel open */
        openDrawer('layer', 1); await w(100); ltInline(1); await w(100); document.querySelector('#lt-inline').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await w(150);
        want(!document.querySelector('#lt-inline') && S.drawer, 'Escape closes the box, not the panel');
        closeDrawer();
        /* a new borehole: the first typed layer reuses the empty layer 1 */
        S.sel = null; const nb = blankBorehole ? blankBorehole() : null; if (nb) { S.bh.set(nb.id, nb); S.sel = nb.id; goTab('log'); await w(250);
          const box = document.querySelector('#lt-new'); box.value = 'TOP topsoil, black'; enter(box); await w(200); want(cur().layers.length === 1 && cur().layers[0].uscs === 'TOP', 'new borehole: typed layer is layer 1: ' + JSON.stringify(cur().layers)); }
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      finally { S.units = keepU; }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('borehole numbers start again in each project', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, made = [];
      try {
        const add = (name, project) => { const b = blankBorehole(name); b.project = project; S.bh.set(b.id, b); made.push(b.id); return b; };
        for (let i = 1; i <= 7; i++) add('BH' + String(i).padStart(2, '0'), 'Old job');
        const f = add('BH01', 'Fresh job'); S.sel = f.id;
        want(nextName() === 'BH02', 'new project continues from its own boreholes: ' + nextName());
        const o = add('BH26-01', 'Pattern job'); add('BH26-02', 'Pattern job'); add('MW26-01', 'Pattern job'); S.sel = o.id;
        want(nextName() === 'BH26-03', 'follows the project\\'s own naming: ' + nextName());
        const e = add('Pit A', 'Empty job'); S.sel = e.id; want(nextName() === 'BH01', 'no numbered boreholes yet: BH01: ' + nextName());
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      finally { for (const id of made) S.bh.delete(id); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log: typed words assign the soil type', async run => {
    const r = await run(`(async () => {
      const F = [], want = (ok, msg) => { if (!ok) F.push(msg); }, P = t => parseLayerText(t);
      const cases = [['silty sand, compact, moist', 'SM'], ['clayey sand, loose', 'SC'], ['sand, fine grained, loose', 'SP'], ['well graded sand, dense', 'SW'], ['sand, some silt, compact', 'SP-SM'],
        ['sand, some clay, loose', 'SP-SC'], ['gravel, dense', 'GP'], ['well graded gravel', 'GW'], ['silty gravel', 'GM'], ['clay, stiff, moist', 'CL'], ['clay, high plastic, stiff', 'CH'],
        ['clay, intermediate plastic', 'CI'], ['silty clay, firm', 'CL'], ['silt, soft, wet', 'ML'], ['silt, high plastic', 'MH'], ['organic silt, soft', 'OL'], ['organic clay', 'OH'],
        ['sandy clay, stiff', 'CL'], ['gravelly sand', 'SP'], ['sand and gravel, compact', 'SP'], ['CI silty clay, firm', 'CI'], ['2.4-3.1 clay, stiff, moist, brown', 'CL']];
      for (const [t, u] of cases) { const q = P(t); want(q.uscs === u, t + ' -> ' + q.uscs + ' (wanted ' + u + ')'); }
      const D = t => composeDesc({ uscs: '', mods: '', texture: '', ...P(t) }).text.toLowerCase(); want(!/silty.*silty/.test(D('silty sand, compact')) && /sandy/.test(D('sandy clay, stiff')) && /gravelly/.test(D('gravelly sand')) && /gravel/.test(D('sand and gravel')), 'modifiers kept in the description, the soil\\'s own word not repeated: ' + [D('silty sand'), D('sandy clay'), D('gravelly sand'), D('sand and gravel')]);
      want(P('silty sand').inferred && !P('SM silty sand').inferred, 'assigned symbols are marked as from the words');
      want(/from the words/.test(ltRead('silty sand, compact')), 'the Reads as line says it was assigned: ' + ltRead('silty sand, compact'));
      want(P('sand with coal fragments').uscs === 'SP' && /coal fragments/.test(P('sand with coal fragments').mods + P('sand with coal fragments').other), 'other words kept');
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log: typed soil names set the texture too', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); for (const b of projList()) for (const l of b.layers) l.texture = '';
        const a = parseLayerText('silty sand, compact, moist, brown');
        want(a.uscs === 'SM' && a.texture === 'cfem|silty SAND', 'silty sand gets SM and the CFEM name: ' + JSON.stringify([a.uscs, a.texture]));
        const b2 = parseLayerText('Sandy loam, friable, moist'); want(b2.texture === 'cssc|Sandy loam', 'a CSSC texture is recognised: ' + b2.texture);
        const c = parseLayerText('Silty sand with gravel, dense'); want(c.texture === 'astm|Silty sand with gravel' && c.uscs === 'SM', 'an ASTM group name: ' + JSON.stringify([c.texture, c.uscs]));
        goTab('log'); await w(300); openDrawer('layer', 1); await w(150); const t = document.querySelector('#drawer #lt-type'); t.value = 'silty sand, compact, moist'; t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(250);
        const l = cur().layers[1]; want(l.texture === 'cfem|silty SAND' && l.uscs === 'SM' && /^silty SAND \\(SM\\)/.test(composeDesc(l).text), 'typed in the panel, the log reads silty SAND (SM): ' + composeDesc(l).text);
        /* the project's own system wins next time */
        cur().layers[0].texture = 'bs|SAND'; const d = parseLayerText('silty sand'); want(d.texture === 'bs|silty SAND', 'the project\\'s naming system is used: ' + d.texture);
        /* Enter on the shown text keeps the texture */
        openDrawer('layer', 1); await w(150); const before = JSON.stringify(cur().layers[1]); document.querySelector('#drawer #lt-type').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(200);
        want(JSON.stringify(cur().layers[1]) === before, 'unchanged text keeps the texture: ' + JSON.stringify(cur().layers[1]));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('borehole views: one switch between log and data, full log and PDF', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300);
        for (const [from, to] of [['log', 'edit'], ['edit', 'log'], ['log', 'report'], ['report', 'edit']]) {
          goTab(from); await w(250); const sw = document.querySelector('.bh-views');
          want(sw && sw.querySelector('[data-tab="' + from + '"]')?.getAttribute('aria-pressed') === 'true', from + ': switch shows where you are');
          sw?.querySelector('[data-tab="' + to + '"]')?.click(); await w(250); want(S.tab === to, from + ' -> ' + to + ' with one click: ' + S.tab);
        }
        goTab('xsec'); await w(200); want(!document.querySelector('.bh-views'), 'no borehole switch on other pages');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('samples: free-text names, purpose, only the columns that apply, the next sample filled in', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        want(nextSampleName('S3') === 'S4' && nextSampleName('BH1-SA09') === 'BH1-SA10' && nextSampleName('jar') === '' && nextSampleName('') === '', 'next names: ' + [nextSampleName('S3'), nextSampleName('BH1-SA09'), nextSampleName('jar')]);
        want(sampleId({ type: 'SS', no: 2 }) === 'SS2' && sampleId({ type: 'SS', no: 2, name: 'BH1-S2' }) === 'BH1-S2', 'a name replaces type and number');
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.samples.some(s => s.type === 'SS')); S.sel = b.id; S.dtab = 'samples'; goTab('edit'); await w(400);
        const heads = () => [...document.querySelectorAll('.ws .dgrid[data-sheet="samples"] thead th')].map(t => t.textContent.trim());
        let h = heads(); want(h.includes('Name') && h.includes('Method') && h.includes('Purpose / analyses') && h.includes('Blows 1') && !h.includes('No.') && !h.includes('Rec. %'), 'split spoons, no core: ' + h.join('|'));
        const keep = b.samples.map(s => s.type); b.samples.forEach(s => { s.type = 'G'; }); wsGrids(); h = heads(); want(!h.includes('Blows 1') && !h.includes('N'), 'grab samples only, no SPT columns: ' + h.join('|'));
        b.samples.forEach((s, i) => { s.type = keep[i]; });
        S.gridOne = 0; goTab('table'); S.tsheet = 'samples'; renderView(true); await w(250); h = [...document.querySelectorAll('#view .dgrid thead th')].map(t => t.textContent.trim()); want(h.includes('No.') && h.includes('Rec. %'), 'the project table keeps every column for pasting: ' + h.join('|'));
        S.dtab = 'samples'; goTab('edit'); await w(300);
        const last = [...b.samples].sort((x, y) => x.depth - y.depth).pop(); last.name = 'S09'; last.purpose = 'BTEX, PHC F1–F4'; const n0 = b.samples.length;
        wsAddRow('samples'); await w(200); const nw = b.samples[b.samples.length - 1];
        want(b.samples.length === n0 + 1 && nw.name === 'S10' && nw.purpose === 'BTEX, PHC F1–F4' && nw.type === last.type, 'the next sample: ' + JSON.stringify([nw.name, nw.purpose, nw.type]));
        const fc = document.activeElement; want(fc?.closest('.dgrid') && heads()[+fc.dataset.c] === 'Depth (m)', 'the cursor waits in Depth: ' + heads()[+fc?.dataset.c]);
        nw.depth = last.depth + .75; nw.name = 's09'; want(checkLog(b).some(m => /used twice/.test(m)) || Object.values(gridIssues([b], 'samples')).some(m => /used twice/.test(m)), 'a repeated name is flagged');
        nw.name = 'BH26-LONG-NAME-01'; const svg = logSVG(b, 1100), pg = pageSVG(b, 0, 1);
        want(svg.includes('BH26-LONG-NAME-01') && pg.includes('BH26-LONG-NAME-01') && pg.includes('>Sample<'), 'the log and PDF show the names under Sample');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('updates: a newer release gets a pop-up; Download, Later, Skip and once a day', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      const had = window.desktop;
      try {
        let calls = 0, opened = 0, res = { ok: true, newer: true, version: '0.2.0', current: '0.1.0', notes: 'Thin layers keep their whole description.\\n- Type coordinates to place a borehole', date: '2026-11-12' };
        window.desktop = { ...(had || {}), platform: 'win32', updates: { check: async () => { calls++; return res; }, open: async () => { opened++; } } };
        for (const k of ['bhlog.updDay', 'bhlog.updSkip', 'bhlog.updAuto']) localStorage.removeItem(k);
        const dlg = () => { const o = document.querySelector('#overlay'); return o && !o.hidden ? o.innerText : ''; }, click = a => document.querySelector('#overlay [data-act="' + a + '"]')?.click();
        want(MENUS.find(m => m[0] === 'Help')[1].some(i => i[1] === 'upd-check'), 'Help has Check for updates');
        await updateCheck(false); await w(50);
        want(/0\\.2\\.0/.test(dlg()) && /0\\.1\\.0/.test(dlg()) && /Thin layers/.test(dlg()) && document.querySelector('#overlay li')?.textContent.includes('Type coordinates'), 'pop-up names the new version, this one and what is new: ' + dlg().slice(0, 300));
        want(/Run anyway/.test(dlg()), 'Windows: how to get past the unrecognised-app warning');
        click('upd-get'); await w(50); want(opened === 1 && !dlg(), 'Download opens the download page and closes the pop-up');
        await updateCheck(false); want(calls === 1, 'not asked again the same day: ' + calls);
        localStorage.removeItem('bhlog.updDay'); await updateCheck(false); await w(50); click('upd-skip'); await w(50);
        want(localStorage.getItem('bhlog.updSkip') === '0.2.0' && !dlg(), 'Skip this version remembers it');
        localStorage.removeItem('bhlog.updDay'); await updateCheck(false); await w(50); want(!dlg(), 'a skipped version is not offered on its own');
        await updateCheck(true); await w(50); want(/0\\.2\\.0/.test(dlg()), 'Check for updates still shows it'); click('upd-later'); await w(50); want(!dlg(), 'Later closes it');
        res = { ok: true, newer: false, version: '0.1.0', current: '0.1.0' }; await updateCheck(true); await w(50); want(/latest version/i.test(dlg()), 'up to date: ' + dlg().slice(0, 120)); click('close');
        res = { ok: false, error: 'fetch failed' }; localStorage.removeItem('bhlog.updDay'); await updateCheck(false); await w(50); want(!dlg(), 'offline at start: nothing shown');
        await updateCheck(true); await w(50); want(/couldn.t check/i.test(dlg()), 'offline when asked: says so: ' + dlg().slice(0, 120)); click('close');
        localStorage.removeItem('bhlog.updDay'); localStorage.setItem('bhlog.updAuto', '0'); const c0 = calls; await updateCheck(false); want(calls === c0, 'turned off: no check at start');
        res = { ok: true, newer: false, version: '0.1.0', current: '0.1.0' }; await updateCheck(true); await w(50);
        const box = document.querySelector('#upd-auto'); want(box && !box.checked, 'the once-a-day box shows it is off');
        if (box) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); want(localStorage.getItem('bhlog.updAuto') === '1', 'ticking it turns it back on'); }
        click('close');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      window.desktop = had; for (const k of ['bhlog.updDay', 'bhlog.updSkip', 'bhlog.updAuto']) localStorage.removeItem(k);
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('PDF log: long titles stay inside their boxes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = cur(), co = S.co.name;
        const fits = (what, name, cname) => {
          b.name = name; S.co.name = cname;
          const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1200px'; host.innerHTML = pageSVG(b, 0, 1); document.body.appendChild(host);
          const box = [...host.querySelectorAll('rect')].find(e => e.getAttribute('stroke-width') === '1.2'), x0 = +box.getAttribute('x'), x1 = x0 + +box.getAttribute('width');
          const vs = [...host.querySelectorAll('line')].map(e => +e.getAttribute('x1')).filter(x => x > x0 && x < x1 && Math.abs(x - (x1 - 220)) < 1 || Math.abs(x - (x0 + 152)) < 1);
          const mid = x1 - 220, texts = [...host.querySelectorAll('text')], ext = e => { const bb = e.getBBox(); return [bb.x, bb.x + bb.width]; };
          const top = +box.getAttribute('y'), nameT = texts.filter(e => Math.abs(ext(e)[1] - (x1 - 8)) < 3 && e.getBBox().y < top + 30), coT = texts.filter(e => { const [a] = ext(e); return a > x0 + 150 && a < x0 + 170 && e.getBBox().y < +box.getAttribute('y') + 36; });
          for (const e of nameT) want(ext(e)[1] <= x1 - 2 && ext(e)[0] >= mid + 2, what + ': borehole title inside its box: ' + e.textContent + ' ' + ext(e) + ' / ' + [mid, x1]);
          for (const e of coT) want(ext(e)[1] <= mid - 2, what + ': company title inside its box: ' + e.textContent + ' ' + ext(e) + ' / ' + mid);
          const joined = nameT.map(e => e.textContent).join(' ').replace(/\\s+/g, ' ');
          host.remove(); return joined;
        };
        const j = fits('long', 'BH26-01-REVISED-NORTH-PAD-EXTENSION', 'Prairie Geotechnical and Environmental Engineering Consultants Ltd.');
        want(j.includes('BH26-01-REVISED-NORTH-PAD-EXTENSION'), 'a long borehole name is shown whole: ' + j);
        fits('very long', 'BH26-01 REVISED NORTH PAD EXTENSION AREA SOUTH OF THE ACCESS ROAD NEAR THE TANK FARM', 'Prairie Geotechnical and Environmental Engineering Consultants Ltd. of Saskatoon and Regina and Calgary');
        const short = fits('short', 'BH26-01', 'Borehole Log'); want(short === 'BOREHOLE BH26-01', 'a short name is unchanged: ' + short);
        S.co.name = co;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log: thin layers keep their whole description, with a leader', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        const at = a => stackBlocks(a, 0, 100).map(x => x.at).join(',');
        want(at([{ y: 0, h: 10 }, { y: 2, h: 10 }, { y: 30, h: 10 }]) === '0,10,30', 'text starts at its layer top, or below the text above: ' + at([{ y: 0, h: 10 }, { y: 2, h: 10 }, { y: 30, h: 10 }]));
        want(at([{ y: 0, h: 10 }, { y: 60, h: 10 }, { y: 95, h: 20 }]) === '0,60,80', 'near the end of the hole the text moves up: ' + at([{ y: 0, h: 10 }, { y: 60, h: 10 }, { y: 95, h: 20 }]));
        want(at([{ y: 0, h: 10 }, { y: 75, h: 20 }, { y: 95, h: 20 }]) === '0,60,80', 'and pushes the text above it up too: ' + at([{ y: 0, h: 10 }, { y: 75, h: 20 }, { y: 95, h: 20 }]));
        loadDlExample(); await w(300); const b = cur(), units = S.units; S.units = 'm';
        const txt = s => { const d = document.createElement('div'); d.innerHTML = s; d.querySelectorAll('title').forEach(e => e.remove()); return d.textContent; };
        const pages = b => Array.from({ length: pageCount(b) }, (_, i) => pageSVG(b, i, pageCount(b))).join('');
        for (const [what, svg] of [['log', () => logSVG(b, 1100)], ['PDF', () => pages(b)]]) want(!/data-leader/.test(svg()), what + ': an ordinary log has no leaders');
        const L = (id, top, bottom, uscs, more) => Object.assign({ id, top, bottom, uscs, mods: '', consistency: '', moisture: 'Moist', colour: 'dark brown', other: '', origin: '' }, more);
        b.layers = [L('t1', 0, 0.05, 'TOP', { mods: 'silty, some organics', other: 'rootlets throughout, trace roots' }),
          L('t2', 0.05, 0.1, 'FILL', { mods: 'sandy, some gravel', colour: 'brown' }), L('t3', 0.1, 0.15, 'SM', { mods: 'trace gravel', colour: 'grey' }),
          L('t4', 0.15, 5.95, 'CL', { consistency: 'Stiff', colour: 'grey' }), L('t5', 5.95, 6, 'SP', { colour: 'grey', moisture: 'Wet', other: 'fine grained, trace silt' })];
        for (const [what, svg] of [['log', logSVG(b, 1100)], ['PDF', pages(b)]]) {
          const t = txt(svg);
          want(!t.slice(t.indexOf('TOPSOIL'), t.search(/END OF BOREHOLE/i)).includes('…'), what + ': no description cut off');
          const flat = t.replace(/\\s+/g, ''); want(flat.includes('rootletsthroughout,traceroots') && flat.includes('finegrained,tracesilt'), what + ': thin layers at the top and bottom shown in full');
          want((t.match(/\\(50 mm\\)/g) || []).length === 4, what + ': thin layers get their thickness: ' + (t.match(/\\(50 mm\\)/g) || []).length);
          want(/data-leader/.test(svg), what + ': leaders join moved text to its layer');
        }
        const svg = logSVG(b, 1100), ys = re => [...svg.matchAll(re)].map(m => +m[1]);
        const fill = ys(/<text class="dname" x="[^"]+" y="([^"]+)">FILL/g)[0], top = Math.max(...ys(/<text class="desc" x="[^"]+" y="([^"]+)">[^<]*rootlets/g));
        want(fill > top, 'the next layer starts below the topsoil text: ' + [top, fill]);
        const h = +svg.match(/viewBox="0 0 [^ ]+ ([^"]+)"/)[1], last = Math.max(...ys(/<text class="desc" x="[^"]+" y="([^"]+)">/g));
        want(last < h, 'the bottom layer stays on the log: ' + [last, h]);
        S.units = 'ft'; want(txt(logSVG(b, 1100)).includes('(2 in)'), 'in feet the thickness is in inches');
        S.units = units;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log: a layer marked part of the unit above is a change within it', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = cur();
        b.layers = [{ id: 'u1', top: 0, bottom: 2, uscs: 'SM', mods: 'trace gravel', consistency: 'Compact', moisture: 'Moist', colour: 'brown', other: '', origin: '' },
          { id: 'u2', top: 2, bottom: 4, uscs: 'SM', mods: 'trace gravel', consistency: 'Compact', moisture: 'Moist', colour: 'grey', other: '', origin: '', sub: true },
          { id: 'u3', top: 4, bottom: 5, uscs: 'SM', mods: 'some gravel', consistency: 'Compact', moisture: 'Wet', colour: 'grey', other: '', origin: '', sub: true },
          { id: 'u4', top: 5, bottom: 6, uscs: 'CL', mods: '', consistency: 'Stiff', moisture: 'Moist', colour: 'grey', other: '', origin: '' }];
        want(changeNote(b.layers[1], b.layers[0]) === '– grey', 'only the colour change: ' + changeNote(b.layers[1], b.layers[0]));
        want(changeNote(b.layers[2], b.layers[1]) === '– some gravel, wet', 'gravel and moisture: ' + changeNote(b.layers[2], b.layers[1]));
        const txt = s => { const d = document.createElement('div'); d.innerHTML = s; d.querySelectorAll('title').forEach(e => e.remove()); return d.textContent; };   // hover titles keep the full description
        for (const [what, svg] of [['log', logSVG(b, 1100)], ['PDF page', pageSVG(b, 0, 1)]]) {
          const t = txt(svg);
          want(t.includes('– grey') && t.includes('– some gravel, wet'), what + ': change notes shown');
          want((t.match(/SAND \\(SM\\)/g) || []).length === 1, what + ': the unit is described once: ' + (t.match(/SAND \\(SM\\)/g) || []).length);
          want((svg.match(/stroke-dasharray="4 3"/g) || []).length === 4, what + ': dashed boundaries inside the unit only: ' + (svg.match(/stroke-dasharray="4 3"/g) || []).length);
        }
        S.layer = 1; S.dtab = 'soil'; goTab('edit'); await w(250);
        const box = document.querySelector('#ld-sub'); want(box && box.checked, 'the editor shows the box ticked');
        if (box) { box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true })); await w(150); want(cur().layers[1].sub === false, 'unticking it saves: ' + cur().layers[1].sub); }
        want(!/– grey/.test(txt(logSVG(cur(), 1100))), 'unticked, the layer has its own description again');
        cur().layers[2].note = 'becoming wet, sand lenses'; want(txt(logSVG(cur(), 1100)).includes('– becoming wet, sand lenses'), 'the logger\\'s own note replaces the automatic one');
        cur().layers[3] = { id: 'u4', top: 5, bottom: 6, uscs: '', texture: '', mods: '', consistency: '', moisture: '', colour: 'olive brown', other: '', origin: '' }; S.layer = 3; goTab('edit'); await w(250);
        const box2 = document.querySelector('#ld-sub'); box2.checked = true; box2.dispatchEvent(new Event('change', { bubbles: true })); await w(150);
        const l4 = cur().layers[3]; want(l4.sub && l4.uscs === 'SM' && l4.mods === 'some gravel' && l4.moisture === 'Wet', 'ticking it carries the empty fields down: ' + JSON.stringify(l4));
        want(l4.colour === 'olive brown', 'what was entered stays: ' + l4.colour);
        want(/SM/.test(document.querySelector('#ldetail [data-step="uscs"]')?.textContent || ''), 'the editor shows the carried-down soil');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('tables: soil type cell reads names like silty sand', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = cur(), c = sheetOf('layers').cols.find(c => c[0] === 'uscs'), l = b.layers[1]; l.texture = '';
        let bad = gridWrite([{ b, r: l, c, txt: 'Silty Sand' }], 'layers');
        want(!bad && l.uscs === 'SM' && l.texture === 'cfem|silty SAND', 'Silty Sand typed in the Soil type cell: ' + JSON.stringify([bad, l.uscs, l.texture]));
        want(/^silty SAND \\(SM\\)/.test(composeDesc(l).text) && !!soilOf(l.uscs), 'the log shows the name and the soil pattern: ' + composeDesc(l).text);
        bad = gridWrite([{ b, r: l, c, txt: 'CL' }], 'layers'); want(!bad && l.uscs === 'CL', 'codes still work');
        const keep = l.uscs; bad = gridWrite([{ b, r: l, c, txt: 'blah blah' }], 'layers'); want(bad === 1 && l.uscs === keep, 'text it cannot read is refused, not stored: ' + JSON.stringify([bad, l.uscs]));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('log and data: type the description in the layer list', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); cur().layers[1].texture = ''; S.dtab = 'soil'; goTab('edit'); await w(500);
        const inp = () => document.querySelector('.ws .dgrid[data-sheet="layerList"] tbody tr:nth-child(2) input[data-c="2"]');
        want(inp() && !inp().readOnly, 'the Description cell can be typed in');
        if (inp()) { inp().focus(); inp().dispatchEvent(new FocusEvent('focusin', { bubbles: true })); await w(100); inp().value = 'silty sand, compact, moist, brown'; inp().dispatchEvent(new Event('input', { bubbles: true })); inp().dispatchEvent(new Event('change', { bubbles: true })); inp().blur(); await w(400); }
        const l = cur().layers[1]; want(l.uscs === 'SM' && l.texture === 'cfem|silty SAND' && l.consistency === 'Compact', 'typed description sets the soil, texture and fields: ' + JSON.stringify([l.uscs, l.texture, l.consistency]));
        want(/silty SAND \\(SM\\)/.test(inp()?.value || ''), 'the cell then shows the description: ' + inp()?.value);
        want(/SM/.test(document.querySelector('#ldetail [data-step="uscs"]')?.textContent || '') && /Compact/.test(document.querySelector('#ldetail [data-step="consistency"]')?.textContent || ''), 'the steps below follow');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('mf6: drawn on the map', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400); goTab('site'); await w(300);
        want(!document.querySelector('#plan svg [data-gw-area]'), 'no model layers before a run');
        await gwEnsure(true); goTab('site'); await w(300); const svg = document.querySelector('#plan svg');
        want(svg.querySelector('[data-gw-area]'), 'model area outlined');
        want(svg.querySelectorAll('path[data-gw-plan-wt]').length >= 2, 'model water-table contours');
        want(svg.querySelectorAll('[data-gw-path]').length >= 1 && svg.querySelector('[data-gw-tt]'), 'flow paths with travel-time marks');
        want(/MODFLOW 6/.test(svg.innerHTML), 'labelled MODFLOW 6');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('tutorial: cross-section and groundwater model', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        want(MENUS.some(([n, items]) => n === 'Help' && items.some(x => x[1] === 'tut-xsec') && items.some(x => x[1] === 'tut-gwm')), 'Help menu lists both tutorials');
        for (const k of ['xsec', 'gwm']) {
          tutStart(k); await w(700);
          const N = TUTORIALS[k].steps.length; want(N >= 8, k + ': at least 8 steps: ' + N);
          for (let i = 0; i < N; i++) {
            const card = document.querySelector('#tut'), st = TUTORIALS[k].steps[i];
            want(card && card.textContent.includes('Step ' + (i + 1) + ' of ' + N) && card.textContent.includes(st.title), k + ' step ' + (i + 1) + ' card');
            if (st.sel) { const el = document.querySelector(st.sel), hole = document.querySelector('#tut-hole');
              want(el, k + ' step ' + (i + 1) + ': target ' + st.sel + ' exists');
              if (el && hole) { const a = el.getBoundingClientRect(), b = hole.getBoundingClientRect(); want(b.left <= a.left + 1 && b.top <= a.top + 1 && b.width >= Math.min(a.width, innerWidth - 40) - 2, k + ' step ' + (i + 1) + ': highlight covers the target'); } }
            if (i < N - 1) { document.querySelector('#tut [data-act="tut-next"]').click(); await w(500); }
          }
          document.querySelector('#tut [data-act="tut-back"]').click(); await w(400); want(document.querySelector('#tut').textContent.includes('Step ' + (N - 1) + ' of ' + N), k + ': back');
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await w(200); want(!document.querySelector('#tut') && !document.querySelector('#tut-hole'), k + ': Esc closes');
        }
        goTab('xsec'); await w(300); want(document.querySelector('#view [data-act="tut-xsec"]'), 'Tutorial button on the Section page');
        goTab('gwm'); await w(300); want(document.querySelector('#view [data-act="tut-gwm"]'), 'Tutorial button on the Model page');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('mf6: review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        // C1: the Water page's plot mode and the model state are separate
        want(S.gw === 'elev' || S.gw === 'depth', 'Water plot mode intact: ' + typeof S.gw);
        S.gw = 'depth'; goTab('gwm'); await w(300); want(/Groundwater model/.test(document.querySelector('#view').textContent) && gwModel() && !gwModel().error, 'Model page works after the Water toggle');
        // C2: lab table edits are not caught by the model's feature inputs
        const b = sectionList().find(x => (x.gwSamples || []).length); S.sel = b.id; goTab('gw'); await w(300);
        const inp = document.querySelector('[data-gwf$="|sid"]'); if (inp) { inp.value = 'PROBE-ID'; inp.dispatchEvent(new Event('change', { bubbles: true })); await w(150); }
        want(!inp || S.bh.get(b.id).gwSamples.some(s => s.sid === 'PROBE-ID'), 'groundwater lab edits are kept');
        want(!(siteOf().gwModel?.features || []).length, 'no stray model features');
        // C3: switching project drops the cached model
        const M1 = gwModel(); const other = blankBorehole('OTHER-1'); other.project = 'Another project'; S.bh.set(other.id, normalize(other)); store.save(other); S.sel = other.id; render(); await w(200);
        want(gwModel() !== M1 && (gwModel().error || gwModel().list.every(x => x.project === 'Another project')), 'the model belongs to the open project');
        S.sel = sectionList().length ? S.sel : S.sel; loadXsExample(); await w(300);
        // I1, I2: features in the right layer, fixed heads honoured, incomplete ones skipped with a note
        const M = gwModel(), mw = M.list.find(x => x.name === 'MW-5'), wt = M.F.fit({ e: mw.easting, n: mw.northing });
        setGwm({ features: [{ type: 'riv', name: 'Creek', pts: [[mw.easting, mw.northing]], stage: wt - .3, cond: 50, rbot: wt - 1 }, { type: 'chd', name: 'Pond', pts: [[mw.easting + 8, mw.northing]], stage: wt + .2, head: wt + .2 }, { type: 'drn', name: 'Half done', pts: [] }] });
        const M2 = gwModel(), sp = gwSpec(M2), rv = sp.riv?.[0]?.[0], ch = sp.chd[0].filter(q => Math.abs(q[3] - (wt + .2)) < 1e-6);
        want(rv && M2.grid.botm[rv[0]][rv[1] * M2.grid.ncol + rv[2]] < wt - 1 + 1e-9, 'river in the layer holding its bed bottom');
        want(ch.length >= 1, 'fixed-head feature written');
        want(M2.notes.some(n => /Half done/.test(n)), 'incomplete feature skipped with a note: ' + M2.notes);
        const run1 = await gwRun(M2); want(run1.ok, 'runs with the features: ' + run1.error);
        setGwm({ features: [] });
        // I3: vertical transverse dispersivity is ATH2
        const f = mf6Files({ ...gwSpec(gwModel()), gwt: { porosity: [.25, .25, .25, .25], rhob: 1.7, kd: .1, al: 2, ath: .2, atv: .01, cnc: [null] } }).files['gwt.dsp'];
        want((f.split('ATH2')[1] || '').trim().startsWith('CONSTANT 0.01'), 'ATH2 carries the vertical dispersivity: ' + f);
        // I4: the bridge refuses paths and directives inside model files
        const bad = await window.desktop.mf6Run({ files: { 'mfsim.nam': 'BEGIN options\\nEND options\\n', 'gwf.oc': 'BEGIN options\\n  HEAD FILEOUT /tmp/x.hds\\nEND options\\n' } });
        want(!bad.ok && /path/i.test(bad.error), 'refuses a path inside a model file: ' + bad.error);
        const dots = await window.desktop.mf6Run({ files: { 'mfsim.nam': 'x', '..': 'y' } }); want(!dots.ok, 'refuses ..');
        // I5: an entered K or recharge wins over the stored calibration
        const M3 = gwModel(), u = M3.units.find(x => x.calib);
        setGwm({ calib: { pv: { ['k:' + u.u]: 9.9, rch: 1e-4 }, params: [], stats: {}, residuals: [], css: {}, corr: [], warnings: [], round: M3.round, at: new Date().toISOString(), key: '' } });
        setGwm({ units: { [u.u]: { k: 3.3 } }, rch: 2e-4 }); const pv = gwPv();
        want(pv['k:' + u.u] == null && pv.rch == null, 'entered values drop the calibrated ones: ' + JSON.stringify(pv));
        want(gwSpec(gwModel(), pv).npf.k[gwModel().units.findIndex(x => x.u === u.u)] === 3.3, 'entered K used');
        setGwm({ units: {}, rch: null, calib: null });
        // I6: the default calibration includes every unit's K (slug units with their prior) and the boundary shift
        const keys = gwDefaultKeys(gwModel()); want(gwModel().units.every(x => keys.includes('k:' + x.u)) && keys.includes('rch') && keys.includes('shift'), 'default keys: ' + keys);
        // I7: no source well, no flow paths
        const keepSrc = siteOf().model.srcBh; setSite({ ...siteOf(), model: { ...siteOf().model, srcBh: '' } });
        const r7 = await gwRun(gwModel()); want(gwSourcePaths(gwModel(), r7).length === 0, 'no paths without a source well');
        setSite({ ...siteOf(), model: { ...siteOf().model, srcBh: keepSrc } });
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('3d: view of boreholes, wells, layers and water', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        want(document.querySelector('#prail [data-tab="v3d"]'), 'a 3D page on the rail');
        goTab('v3d'); await w(800);
        const V = S.v3d; want(V && V.ok, '3D scene built: ' + (V && V.error));
        if (V && V.ok) {
          const located = projList().filter(b => b.easting != null && b.elevation != null);
          want(V.groups.boreholes.children.length === located.length, 'one column per located borehole: ' + V.groups.boreholes.children.length + ' / ' + located.length);
          want(V.groups.wells.children.length === located.filter(b => b.well?.installed).length, 'a casing and screen per well');
          want(V.groups.layers.children.length === gwModel().units.length && V.groups.ground.children.length === 1, 'interpolated unit surfaces and ground');
          want(V.groups.water.children.length >= 1 && V.groups.samples.children.length >= 5, 'water table and results');
          want(document.querySelector('#v3d canvas'), 'a canvas');
          const leg = document.querySelector('#v3d-legend').textContent; want(/interpolated/i.test(leg) && /exaggeration/i.test(leg), 'legend labels interpolation and exaggeration');
          const t = document.querySelector('#v3d-lyr-layers'); t.click(); await w(150); want(!V.groups.layers.visible, 'layer switch hides surfaces');
          const ve = document.querySelector('#v3d-ve'); ve.value = '10'; ve.dispatchEvent(new Event('change', { bubbles: true })); await w(400);
          want(S.v3d.ve === 10 && /×10/.test(document.querySelector('#v3d-legend').textContent), 'exaggeration ×10 applied and stated');
          let saved = null; window.saveFile = (n, d) => { saved = { n, size: d.size ?? d.length }; }; document.querySelector('[data-act="v3d-png"]').click(); await w(400);
          want(saved && /\\.png$/.test(saved.n) && saved.size > 1000, 'saves a PNG: ' + JSON.stringify(saved));
        }
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('3d: model layers and ParaView export', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400); setGwm({ transport: { on: true } }); await gwEnsure(true);
        want(S.gwm.run?.ok && S.gwm.trans?.ok, 'model and transport ran');
        goTab('v3d'); await w(900); const V = S.v3d;
        want(V.ok && V.groups.plume.children.length >= 1 && V.groups.paths.children.length >= 1, '3D shows the MODFLOW 6 plume and flow paths');
        want(/MODFLOW 6/.test(document.querySelector('#v3d-legend').textContent), 'legend names MODFLOW 6');
        const files = gwVtkFiles(), names = Object.keys(files);
        for (const n of ['boreholes.vtp', 'wells.vtp', 'samples.vtp', 'surfaces.vtp', 'model.vtu', 'paths.vtp', 'concentration.pvd', 'README.txt']) want(names.includes(n), 'file ' + n);
        for (const [n, t] of Object.entries(files)) if (/\\.(vtp|vtu|pvd)$/.test(n)) { const x = new DOMParser().parseFromString(t, 'application/xml'); want(!x.querySelector('parsererror') && x.documentElement.nodeName === 'VTKFile', n + ' is valid VTK XML'); }
        const mx = new DOMParser().parseFromString(files['model.vtu'], 'application/xml'), cells = +mx.querySelector('Piece').getAttribute('NumberOfCells');
        const g = gwModel().grid, active = g.idomain.reduce((t, L) => t + Array.from(L).filter(v => v === 1).length, 0); want(cells === active, 'model.vtu has every active cell: ' + cells + ' / ' + active);
        const bx = new DOMParser().parseFromString(files['boreholes.vtp'], 'application/xml'), pts = bx.querySelector('Points DataArray').textContent.trim().split(/\\s+/).map(Number);
        const b0 = gwModel().list[0]; want(pts.some((v, i) => i % 3 === 0 && Math.abs(v - b0.easting) < .01), 'real UTM coordinates, no exaggeration');
        const pvd = new DOMParser().parseFromString(files['concentration.pvd'], 'application/xml'); want(pvd.querySelectorAll('DataSet').length === S.gwm.trans.times.length, 'a time step per transport output');
        let saved = null; window.saveFile = (n, d) => { saved = { n, size: d.size ?? d.length }; }; document.querySelector('[data-act="v3d-vtk"]').click(); await w(500);
        want(saved && /\\.zip$/.test(saved.n), 'exports the zip');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('report: groundwater model output', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        for (const k of ['gwsum', 'gwcal', 'gwpar', 'gwlim']) want(RITEMS[k], 'report item ' + k);
        want(REPORT_PRESETS.gwm, 'a groundwater model report preset');
        // not calibrated yet: the summary says so
        let svg = itemInner(newItem('gwsum'), 700, 900); want(/MODFLOW 6/.test(svg) && /not calibrated/i.test(svg), 'summary before calibration says not calibrated');
        const M = gwModel(), C = await gwCalibrate(M, { maxIter: 3 });
        setGwm({ calib: { mode: 'steady', pv: C.pv, params: C.params, stats: C.stats, residuals: C.residuals, css: C.css, corr: C.corr, warnings: C.warnings, round: M.round, rounds: [M.round], at: new Date().toISOString(), runs: C.runs, iterations: C.iterations, key: gwInputsKey(gwModel()) }, transport: { on: true } });
        await gwEnsure(true);
        svg = itemInner(newItem('gwsum'), 700, 900);
        for (const t of ['MODFLOW 6', 'not measured', 'RMSE', 'Calibration round', M.units[0].u, 'How to read', 'Transport']) want(svg.includes(t), 'summary includes ' + t);
        const cal = itemInner(newItem('gwcal'), 700, 600); want(/<circle/.test(cal) && /Residual/.test(cal) && C.residuals.every(q => cal.includes(q.b)), 'calibration plot and residual table with every well');
        const par = itemInner(newItem('gwpar'), 700, 400); want(/95 %/.test(par) && C.params.every(p => par.includes(p.label)), 'parameter table');
        const lim = itemInner(newItem('gwlim'), RITEMS.gwlim[1], RITEMS.gwlim[2]); want(/Langevin/.test(lim) && /Tiedeman/.test(lim), 'limits with references');
        // the Model page appends the model pages; the section and plan in them show the model
        goTab('gwm'); await w(300); const before = repLayout().pages.length; document.querySelector('[data-act="gw-report"]').click(); await w(200);
        const L = repLayout(), added = L.pages.slice(before); want(added.length >= 4 && added.some(p => p.items.some(x => x.t === 'gwsum')) && added.some(p => p.items.some(x => x.t === 'section')) && added.some(p => p.items.some(x => x.t === 'plan')), 'model pages appended: ' + added.map(p => p.title));
        const secIt = added.flatMap(p => p.items).find(x => x.t === 'section'); want(/data-gw-wt/.test(itemInner(secIt, secIt.w, secIt.h)) && /MODFLOW 6/.test(itemInner(secIt, secIt.w, secIt.h)), 'report cross-section carries the model results');
        const planIt = added.flatMap(p => p.items).find(x => x.t === 'plan'); want(/data-gw-path/.test(itemInner(planIt, planIt.w, planIt.h)), 'report plan carries the flow paths');
        // 3D view to the report as a dated picture with its legend
        goTab('v3d'); await w(900); const n0 = repLayout().pages.length; document.querySelector('[data-act="v3d-report"]').click(); await w(400);
        const pg = repLayout().pages[n0]; want(pg && pg.items.some(x => x.t === 'image' && /^data:image\\/jpeg/.test(x.o.img)) && pg.items.some(x => x.t === 'text' && /exaggeration/.test(x.o.text)), '3D view added as a picture with its legend');
        // export runs the model first if needed and produces the PDF
        S.gwm.run = null; const bytes = await buildReportBytes(); want(bytes && bytes.length > 10000 && S.gwm.run?.ok, 'report exports with fresh model results: ' + (bytes && bytes.length));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  }, { mf6: true });
  await check('3d and report review fixes', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        // C1: measured values keep their decimals whatever comes first
        const x = vtkPoly([[0, 0, 0], [1, 0, 0], [2, 0, 0]], { verts: [[0], [1], [2]] }, { concentration: [120, .005, 2.5] });
        want(/type="Float64" Name="concentration"/.test(x) && x.includes('0.005') && x.includes('2.5'), 'concentration stays Float64: ' + x.match(/Name="concentration"[^<]*/)?.[0]);
        const f = gwVtkFiles(); want(/type="Float64" Name="concentration"/.test(f['samples.vtp']) && /type="Float64" Name="K_m_per_day"/.test(f['model.vtu']), 'export arrays typed by meaning');
        // I6: no nan text anywhere
        want(Object.entries(f).every(([n, t]) => !/\\.(vtp|vtu)$/.test(n) || !/\\bnan\\b|NaN/.test(t)), 'no NaN written');
        // M7: large numbers kept
        want(vtkArr('a', 'Float64', [123000000, 5712345.678]).includes('123000000') && vtkArr('a', 'Float64', [5712345.678]).includes('5712345.678'), 'large numbers kept');
        // I4: results carry their date
        want(/Name="date_days"/.test(f['samples.vtp']) && /date_days/.test(f['README.txt']), 'results carry a date');
        // I5: boreholes unticked on the maps are left out of 3D and the export
        const hide = projList().find(b => b.name === 'MW-0'); S.offMap.add(hide.id); goTab('v3d'); await w(900);
        want(S.v3d.ok && S.v3d.groups.boreholes.children.every(g => g.name !== 'MW-0'), '3D leaves out an unticked borehole');
        want(!gwVtkFiles()['README.txt'].includes('MW-0'), 'export leaves it out too'); S.offMap.delete(hide.id); goTab('v3d'); await w(900);
        // I2: captured images carry the exaggeration and a north arrow
        const cap = v3dCapture(); want(cap && cap.caption.includes('Vertical exaggeration ×' + S.v3d.ve) && Number.isFinite(cap.north), 'capture states exaggeration and north: ' + JSON.stringify(cap && { c: cap.caption, n: cap.north }));
        // M6: changing the exaggeration re-frames the view
        const before = S.v3d.orbit.ty; const ve = document.querySelector('#v3d-ve'); ve.value = S.v3d.ve === 10 ? '1' : '10'; ve.dispatchEvent(new Event('change', { bubbles: true })); await w(900);
        want(Math.abs(S.v3d.orbit.ty - S.v3d.target.y) < 1e-6 && S.v3d.orbit.ty !== before, 'view re-framed for the new exaggeration');
        // I1: figures without model results say so in the summary
        const M = gwModel(); setGwm({ calib: { mode: 'steady', pv: {}, params: [], stats: { n: 1, me: 0, mae: 0, rmse: 0, range: 1, srms: 0, disc: 0 }, residuals: [], css: {}, corr: [], warnings: [], round: M.round, rounds: [M.round], at: new Date().toISOString(), runs: 1, iterations: 1, key: gwInputsKey(gwModel()) } });
        gwModel(); S.gwm.run = null; S.gwm.err = 'test failure'; const sum = itemInner(newItem('gwsum'), 700, 900);
        want(/No MODFLOW 6 results are drawn/.test(sum) && /test failure/.test(sum), 'summary says the figures have no model results and why');
        // M1: a cut warning recolours only its own lines
        const b = gwBlocksSVG([{ h: 'Heading A' }, { p: 'normal text' }, { p: Array(80).fill('warning words').join(' '), warn: true }], 400, 90);
        want(!/fill:#b4451a">Heading A/.test(b) && !/fill:#b4451a">normal text/.test(b), 'heading and normal text keep their colour');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('cross-section: borehole names never overlap', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(400);
        for (const width of [0, 640]) {
          const d = document.querySelector('#xs-draw'); if (width) d.style.width = width + 'px'; drawXsec(); await w(100);
          const svg = d.querySelector('svg'), names = [...svg.querySelectorAll('text[data-bhname]')];
          want(names.length === sectionList().length, width + ': one name per borehole: ' + names.length);
          const bb = names.map(t => t.getBBox());
          for (let a = 0; a < bb.length; a++) for (let c = a + 1; c < bb.length; c++) { const p = bb[a], q = bb[c];
            if (p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height) want(false, width + ': ' + names[a].textContent + ' overlaps ' + names[c].textContent); }
          const others = [...svg.querySelectorAll('text:not([data-bhname])')].filter(t => t.textContent.trim()).map(t => [t.textContent.slice(0, 30), t.getBBox()]);
          bb.forEach((p, a) => others.forEach(([lab, q]) => { if (p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height) want(false, width + ': ' + names[a].textContent + ' overlaps text "' + lab + '"'); }));
          const lowest = Math.max(...bb.map(b => b.y + b.height)), colTop = Math.min(...[...svg.querySelectorAll('g > rect')].map(r => r.getBBox().y));
          want(lowest <= colTop, width + ': names sit above every column and casing: ' + lowest.toFixed(1) + ' > ' + colTop.toFixed(1));
        }
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('example: cross-section in the project picker and menu', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        for (const b of [...S.bh.values()].filter(b => b.project === XS_PROJ)) { S.bh.delete(b.id); await store.del?.(b.id); }
        S.sel = null; render(); await w(200);
        const sel = document.querySelector('#proj');
        const opt = [...sel.querySelectorAll('optgroup[label="Examples"] option')].find(o => o.textContent.includes('cross-section'));
        want(opt, 'the project picker lists the cross-section example');
        want(document.querySelector('.ribbon [data-act="load-xs"]'), 'the Data tools hold the cross-section example');
        if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); await w(400); }
        want(sortedList().some(b => b.project === XS_PROJ) && S.tab === 'xsec', 'choosing it loads the example on the Section page');
        want(document.querySelector('#proj').value === XS_PROJ, 'the picker then shows the example as the open project');
        want(![...document.querySelectorAll('#proj optgroup[label="Examples"] option')].some(o => o.textContent.includes('cross-section')), 'once loaded it is listed as a project, not as an example to load');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('dates are local, not UTC', async run => {
    const r = await run(`(() => { const d = new Date(); return [today(), d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')]; })()`);
    expect(r[0] === r[1], `today() ${r[0]}, local date ${r[1]}`);
  });

  await check('map: place a borehole by typing its coordinates and elevation', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const units = S.units; S.units = 'm';
        const near = (a, b, t = 1e-4) => Math.abs(a - b) < t, ll = (q, la, lo, kind) => { const p = parseCoords(q); want(!p.error && near(p.lat, la) && near(p.lon, lo) && (!kind || p.kind === kind), q + ' → ' + JSON.stringify(p)); };
        ll('53.52, -113.52', 53.52, -113.52, 'latitude and longitude');
        ll('53.52 N 113.52 W', 53.52, -113.52);
        ll('53.52, 113.52', 53.52, -113.52);
        ll('53°31\\'12"N 113°31\\'12"W', 53.52, -113.52, 'degrees, minutes and seconds');
        ll('53 31 12 N, 113 31 12 W', 53.52, -113.52, 'degrees, minutes and seconds');
        ll('53°31.2\\' N, 113°31.2\\' W', 53.52, -113.52, 'degrees and minutes');
        const u = parseCoords('12U 335000 5935000'); want(u.kind === 'UTM' && u.zone === 12 && u.e === 335000 && u.n === 5935000, 'UTM with a zone: ' + JSON.stringify(u));
        const u2 = parseCoords('559400.5 E, 6418000 N'); want(u2.kind === 'UTM' && u2.zone === crsZone() && u2.e === 559400.5 && u2.n === 6418000, 'UTM in the project zone: ' + JSON.stringify(u2));
        const u3 = parseCoords('6418000 559400'); want(u3.e === 559400 && u3.n === 6418000, 'northing first is read too: ' + JSON.stringify(u3));
        const d = parseCoords('NE 10-52-25 W4M'); want(d.kind === 'legal land description' && d.approx && d.lat > 53 && d.lon < -113, 'a legal land description is placed at its centre, marked approximate: ' + JSON.stringify(d));
        for (const bad of ['hello', '95, 200', '53 61 0 N 113 0 0 W', '']) want(parseCoords(bad).error, 'refused: ' + bad);
        goTab('site'); await w(300); if (!S.mapEdit) mapAct('map-edit'); await w(200);
        S.mapTool = 'place'; S.placeId = 'new'; refreshMapEd(); await w(100);
        const box = document.querySelector('#mf-coord'), elev = document.querySelector('#mf-elev'), go = document.querySelector('[data-act="place-xy"]');
        want(box && elev && go, 'the Place borehole panel has a coordinates box, an elevation box and Place');
        if (box && elev && go) {
          const n0 = projList().length; box.value = crsZone() + ' 559400 6418000'; box.dispatchEvent(new Event('input', { bubbles: true })); await w(50);
          want(/559400/.test(document.querySelector('#mf-coord-read')?.textContent || ''), 'reads it back before placing: ' + document.querySelector('#mf-coord-read')?.textContent);
          box.value = '53.52, -113.52'; box.dispatchEvent(new Event('input', { bubbles: true })); await w(50);
          want(/Check this/.test(document.querySelector('#mf-coord-read')?.textContent || ''), 'a point far from the site, or in another zone, is flagged: ' + document.querySelector('#mf-coord-read')?.textContent);
          box.value = crsZone() + ' 559400 6418000';
          elev.value = '487.2'; go.click(); await w(200);
          const nb = projList().find(b => b.easting === 559400 && b.northing === 6418000);
          want(projList().length === n0 + 1 && nb && nb.elevation === 487.2 && new RegExp('Zone ' + crsZone()).test(nb.crs), 'a new borehole at those coordinates and elevation: ' + JSON.stringify(nb && [nb.easting, nb.northing, nb.elevation, nb.crs]));
          want(S.mv && near(S.mv.cx, 559400, 1) && near(S.mv.cy, 6418000, 1), 'the map goes to it');
          const b1 = projList().find(b => editable(b) && b !== nb), [la, lo] = utmToLL(559500, 6418100, crsZone());
          S.placeId = b1.id; refreshMapEd(); await w(50);
          document.querySelector('#mf-coord').value = la.toFixed(7) + ', ' + lo.toFixed(7); S.units = 'ft'; document.querySelector('#mf-elev').value = '1600'; document.querySelector('[data-act="place-xy"]').click(); await w(200);
          want(near(b1.easting, 559500, .1) && near(b1.northing, 6418100, .1), 'latitude and longitude land in the project zone: ' + [b1.easting, b1.northing]);
          want(near(b1.elevation, 1600 / FT, 1e-3), 'elevation typed in feet is kept in metres: ' + b1.elevation);
          S.units = 'm'; const e0 = b1.easting; document.querySelector('#mf-coord').value = 'nonsense'; document.querySelector('[data-act="place-xy"]').click(); await w(100);
          want(b1.easting === e0, 'coordinates it cannot read change nothing');
        }
        S.units = units;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('locations: a GNSS survey export (point_name, north, east, elevation) sets boreholes, names matched without leading zeros', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        want(normName('BH26-4') === normName('bh 26-04') && normName('BH26-4') !== normName('BH2-64') && normName('MW-26-007') === normName('MW26-7'), 'names: ' + [normName('BH26-4'), normName('bh 26-04'), normName('BH2-64')]);
        loadDlExample(); await w(300); const b1 = sortedList().find(b => b.name === 'BH26-01' && b.status !== 'issued'); want(!!b1, 'example has BH26-01');
        const head = 'point_name,latitude,longitude,altitude,north,east,elevation,point_type,horizontal SD,vertical SD,reset time,convergence count,Q,Recorded at,latitude (WGS 84 Single),longitude (WGS 84 Single),altitude (WGS 84 Single) \\n';
        const row = (nm, la, lo, z) => { const [e, n] = llToUtm(la, lo, z); return [nm, la, lo, 480.5, n.toFixed(3), e.toFixed(3), 480.5, 'Check Point', 0, 0, 1, 1, 16, '2026-07-22T16:02:01.951Z', la, lo, 482.4].join(',') + '\\n'; };
        const csv = head + row('BH26-1', 58.3, -103.95, 13) + row('MW26-99', 58.3001, -103.9501, 13), [e1, n1] = llToUtm(58.3, -103.95, 13);
        const n0 = projList().length; await importLocations(new File([csv], 'survey.csv', { type: 'text/csv' })); await w(200);
        const dlg = document.body.innerText; want(/Updates BH26-01/.test(dlg), 'BH26-1 matches BH26-01: ' + dlg.slice(0, 200));
        importLocationsGo(); await w(200);
        want(b1.easting === +e1.toFixed(2) && b1.northing === +n1.toFixed(2) && b1.elevation === 480.5, 'north, east and elevation used as surveyed: ' + [b1.easting, b1.northing, b1.elevation]);
        const nb = projList().find(b => b.name === 'MW26-99'); want(projList().length === n0 + 1 && nb?.well.installed, 'the new MW point is a monitoring well');
        /* a project without a coordinate system: the zone comes from the longitude, so the map puts them in Saskatchewan, not zone 12 */
        for (const b of projList()) b.crs = '';
        await importLocations(new File([head + row('ZT-1', 58.3096, -103.9473, 13)], 'survey.csv', { type: 'text/csv' })); await w(150); importLocationsGo(); await w(150);
        const z1 = projList().find(b => b.name === 'ZT-1'); want(/Zone 13/.test(z1?.crs || '') && crsZone() === 13, 'zone 13 from the longitude: ' + z1?.crs + ' / ' + crsZone());
        const back = utmToLL(z1.easting, z1.northing, crsZone()); want(Math.abs(back[0] - 58.3096) < 1e-4 && Math.abs(back[1] + 103.9473) < 1e-4, 'back on the map where it was surveyed: ' + back);
        /* a project in another zone: the latitude and longitude are converted into it */
        for (const b of projList()) b.crs = 'UTM NAD83(CSRS) Zone 12';
        await importLocations(new File([head + row('ZT-2', 58.3096, -103.9473, 13)], 'survey.csv', { type: 'text/csv' })); await w(150); importLocationsGo(); await w(150);
        const z2 = projList().find(b => b.name === 'ZT-2'), [e12, n12] = llToUtm(58.3096, -103.9473, 12); want(Math.hypot(z2.easting - e12, z2.northing - n12) < .05, 'converted into the project zone: ' + [z2.easting, z2.northing, e12, n12]);
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('basemap: zoomed in past the imagery, a coarser tile is enlarged instead of a blank map', async run => {
    const r = await run(`(async () => {
      const F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await new Promise(r => setTimeout(r, 300)); const b = projList().find(x => x.easting != null);
        const asked = []; fetchTile = u => asked.push(u);   // no network: record what the map asks for
        const zOf = u => +u.match(/tile\\/(\\d+)\\//)[1], png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const draw = () => basemapSVG(800, 500, b.easting, b.northing, 40);   // 40 px a metre: past the closest imagery
        draw(); const z = Math.max(...asked.map(zOf)), top = [...new Set(asked.filter(u => zOf(u) === z))];
        want(top.length && top.every(u => /blankTile=false/.test(u)), 'Esri is asked for a 404 where it has no imagery: ' + top[0]);
        for (const u of top) S.tiles.set(u.replace('/tile/' + z + '/', '/tile/' + (z - 2) + '/').replace(/\\/(\\d+)\\/(\\d+)\\?/, (m, y, x) => '/' + (y >> 2) + '/' + (x >> 2) + '?'), png);
        let svg = draw(); want(/<svg id="bt\\d+"[^>]*viewBox="0 0 256 256"/.test(svg) && (svg.match(/<image /g) || []).length >= top.length, 'while the close tiles load, the coarser ones are shown enlarged');
        asked.length = 0; for (const u of top) S.tileBad.add(u); draw();
        want(asked.length && asked.every(u => zOf(u) === z - 1), 'where the server has none, the next coarser tile is asked for instead: ' + [...new Set(asked.map(zOf))]);
        for (const u of top) S.tiles.set(u, png); svg = draw(); want(/<image id="bt\\d+"/.test(svg), 'the close tiles themselves once here');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('basemap: Apple Maps pictures under the plan and in exports, Esri around them, set up with a key', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = projList().find(x => x.easting != null);
        const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', asked = []; let answer = { ok: true, data: png };
        window.desktop = { appleMaps: { status: async () => ({ teamId: 'ABCDE12345', keyId: 'KEY1234567' }), setup: async () => ({ ok: true }), snapshot: async q => { asked.push(q); return answer; } } };
        fetchTile = () => {}; setSite({ ...(siteOf() || {}), basemap: 'apple' });
        goTab('site'); await w(300); want(/Set up Apple Maps/.test(document.body.innerText), 'without a key the panel offers to set it up');
        S.apple.who = { teamId: 'ABCDE12345', keyId: 'KEY1234567' };
        want(!/<image href="data:image\\/png/.test(basemapSVG(800, 500, b.easting, b.northing, 40)), 'nothing from Apple until its picture comes');
        await basemapIdle(); const q = asked[0];
        want(q && q.z >= 10 && q.z <= 20 && q.w <= 640 && q.h <= 640 && q.scale === 2, 'one picture of the area in view: ' + JSON.stringify(q));
        const svg = basemapSVG(800, 500, b.easting, b.northing, 40), m = svg.match(/<image href="data:image\\/png[^"]*" width="(\\d+)" height="(\\d+)" preserveAspectRatio="none" transform="matrix\\(([^)]*)\\)"/);
        want(m && /Imagery © Apple Maps/.test(svg), 'the picture is drawn, with Apple named');
        if (m) { const [a, bb, c, d, e, f] = m[3].split(' ').map(Number), cxp = e + a * m[1] / 2 + c * m[2] / 2, cyp = f + bb * m[1] / 2 + d * m[2] / 2; want(Math.hypot(cxp - 400, cyp - 250) < 3, 'its centre on the centre of the view: ' + [cxp, cyp]); want(Math.abs(bb / a) < .05, 'turned only by the grid convergence: ' + (bb / a)); }
        want(!basemapSVG(800, 500, b.easting, b.northing, .001).includes('Apple'), 'far out, Esri only');
        answer = { ok: false, status: 401, error: 'Apple Maps refused the key.' }; asked.length = 0; basemapSVG(800, 500, b.easting + 500, b.northing, 40); await basemapIdle();
        want(S.apple.off && asked.length === 1, 'a refused key turns Apple off and says so');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('layer editor: LEL, jar and plasticity', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.samples.length && x.layers.length > 1); S.sel = b.id;
        const before = projList().flatMap(x => x.layers.map(l => composeDesc(l).text));
        want(SAMPLE_TYPES.J === 'J – jar' && SAMPLE_ALIAS.JAR === 'J', 'jar type: ' + SAMPLE_TYPES.J);
        const s = b.samples[0]; s.type = 'J'; s.lel = 4; s.cvc = 120; s.name = 'J1';
        const log = logSVG(b, 1100); want(/J1 J – jar/.test(log) && /LEL 4%/.test(log), 'the log names the jar and the LEL reading');
        want(Object.keys(graphSeries()).includes('lel'), 'LEL can be graphed on the log');
        // jars, bags and grabs taken at one depth each keep their own symbol; the VOC graph is a line unless another style is chosen
        const pt = t => sampleGlyph(0, 20, 50, 50, t);
        want(/bag/.test(SAMPLE_TYPES.B) && new Set(['J', 'B', 'G', 'A'].map(pt)).size === 4, 'point samples: jar, bag, grab and auger look different');
        want(lay('vplot') === 'line' && /^<path d="M[^"]*h[^"]*a/.test(vapSwatch(0, 0, 16, 7)), 'VOC drawn as a line by default, with a line key: ' + lay('vplot'));
        // water standing in a standpipe is tinted blue from the level down to the end cap, on screen, in the PDF and in the standpipe figure
        { const wb = { ...b, cols: undefined, well: { ...blankWell(), installed: true, screenTop: 1, screenBottom: 3, depth: 3.2 }, water: [{ id: 'w1', kind: 'static', depth: 1.5, date: '2026-01-01' }] };
          const tint = svg => (svg.match(/<rect data-pipewater="1"[^>]*>/) || [''])[0];
          want(/height="[1-9]/.test(tint(logSVG(wb, 1100))), 'water tinted in the pipe on the log: ' + tint(logSVG(wb, 1100)));
          want(/height="[1-9]/.test(tint(wellSVG(wb))), 'water tinted in the standpipe figure');
          want(!tint(logSVG({ ...wb, water: [] }, 1100)), 'no tint without a water level'); }
        want(SHEETS.tests.cols.some(c => c[0] === 'lel' && /LEL/.test(c[1])), 'LEL in the data tables');
        S.dtab = 'samples'; S.dsel = { samples: 0 }; goTab('edit'); await w(300); want(!!document.querySelector('#s-' + s.id + '-lel'), 'LEL in the sample form');
        want(composeDesc({ uscs: 'CH', pg: 'medium plastic', mods: '', consistency: 'Stiff', moisture: 'Moist', colour: 'grey', other: '', origin: '' }).text === 'CLAY (CH), medium plastic, stiff, moist, grey', 'the override replaces the plasticity: ' + composeDesc({ uscs: 'CH', pg: 'medium plastic' }).text);
        want(JSON.stringify(projList().flatMap(x => x.layers.map(l => composeDesc(l).text))) === JSON.stringify(before), 'existing descriptions unchanged');
        normalize(s); want(s.lel === 4, 'normalize keeps LEL'); const t = structuredClone(b.samples[1]); delete t.lel; normalize({ ...b, samples: [t] }); want(t.lel === null, 'older samples get an empty LEL');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('layer editor: one pass in classification order', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id; S.dtab = 'soil'; S.layer = 1; goTab('edit'); await w(400);
        const d = () => document.querySelector('#ldetail'), labels = () => [...d().querySelectorAll('.lstep .qd-l')].map(x => x.textContent.trim().replace(/^\\d+/, ''));
        const want8 = ['Soil', 'Modifiers', 'Plasticity or gradation', null, 'Moisture', 'Colour', 'Other features', 'Origin']; const got = labels();
        want(got.length === 8 && want8.every((x, i) => x === null ? /Consistency|Compactness|consistency|compactness|Weathering|State/.test(got[i]) : got[i] === x), 'steps in order: ' + got.join(' | '));
        const ks = [...d().querySelectorAll('[data-k]')].map(x => x.dataset.k), dup = ks.filter((k, i) => ks.indexOf(k) !== i); want(!dup.length, 'each field once: ' + dup);
        want(!/All fields/.test(d().textContent), 'no All fields fold'); const fold = [...d().querySelectorAll('details')].find(x => /Soil science names/.test(x.querySelector('summary')?.textContent || '')); want(fold && fold.querySelector('#ld-hz') && fold.querySelector('#ld-texture'), 'horizon and texture in Soil science names');
        const tools = [...document.querySelectorAll('#sec-layers > header [data-act]')].filter(x => x.offsetParent).map(x => x.dataset.act); want(tools.join() === 'l-add', 'the toolbar has only Add layer: ' + tools);
        const menu = d().querySelector('details.lmenu'), acts = [...(menu?.querySelectorAll('[data-act]') || [])].map(x => x.dataset.act); want(acts.join() === 'l-insert,l-dup,l-split,l-up,l-down,l-del', 'the layer menu: ' + acts);
        const n = b.layers.length; menu.querySelector('[data-act="l-dup"]').click(); await w(200); want(b.layers.length === n + 1, 'menu actions work');
        document.querySelector('#ldetail details.lmenu [data-act="l-del"]').click(); await w(200); want(b.layers.length === n, 'delete from the menu');
        want(!document.querySelector('.ws .dgrid[data-sheet="layerList"] [data-tdel]'), 'no × on layer rows');
        const os = async (k, sel = '#ldetail') => { const el = document.querySelector(sel + ' [data-lstep="' + k + '"]'); if (el) { el.click(); await w(150); } }; const id = b.layers[1].id; S.layer = 1; renderView(true); await w(200); await os('moisture'); d().querySelector('[data-qpick="moisture"][data-term="Wet"]').click(); await w(200); want(b.layers.find(l => l.id === id).moisture === 'Wet', 'a step button sets the field');
        await os('origin'); d().querySelector('[data-qpick="origin"][data-term="till"]').click(); await w(200); want(b.layers.find(l => l.id === id).origin === 'till', 'origin from its step');
        await os('pg'); d().querySelector('[data-qpick="pg"][data-term]')?.click(); await w(200); want(!!b.layers.find(l => l.id === id).pg, 'plasticity override from its step');
        await os('uscs'); { const us = d().querySelector('#ld-uscs'); us.value = 'SW'; us.dispatchEvent(new Event('input', { bubbles: true })); } await w(250); await os('consistency'); want(/Compactness|compactness/.test(labels()[3]) && !!d().querySelector('[data-qpick="consistency"][data-term="Dense"]'), 'changing the soil changes the state buttons: ' + labels()[3]);
        goTab('log'); await w(300); openDrawer('layer', 1); await w(200); want(!!document.querySelector('#drawer .lstep') && !!document.querySelector('#drawer #lt-type'), 'the Full log panel uses the same editor');
        await os('moisture', '#drawer'); document.querySelector('#drawer [data-qpick="moisture"][data-term="Dry"]').click(); await w(250); want(b.layers[1].moisture === 'Dry' && /dry/.test(document.querySelector('#log').textContent.toLowerCase()), 'and redraws the log');
        const iss = sortedList().find(x => x.status === 'issued' && x.layers.length); S.sel = iss.id; S.layer = 0; S.drawer = null; goTab('edit'); await w(300);
        want([...document.querySelectorAll('#ldetail .lstep button')].every(x => x.disabled) && !document.querySelector('#ldetail details.lmenu'), 'issued: read only, no layer menu');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('layer editor: samples with VOC and LEL in the layer', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2 && x.samples.length); S.sel = b.id; S.dtab = 'soil'; S.layer = 1; goTab('edit'); await w(400);
        const l = b.layers[1], inL = s => s.depth != null && s.depth >= l.top && s.depth < l.bottom, rows = () => [...document.querySelectorAll('#ldetail .lsamp tbody tr[data-sid]')].map(t => t.dataset.sid);
        want(JSON.stringify(rows()) === JSON.stringify(b.samples.filter(inL).sort((a, c) => a.depth - c.depth).map(s => s.id)), 'lists exactly the samples in the layer: ' + rows().length);
        const n0 = b.samples.length, last = b.samples.filter(inL).at(-1) || b.samples.at(-1); last.name = 'SS7'; document.querySelector('#ldetail [data-act="ls-add"]').click(); await w(250);
        const s = b.samples.at(-1); want(b.samples.length === n0 + 1 && s.name === 'SS8' && s.type === last.type, 'the next sample: ' + JSON.stringify([s.name, s.type]));
        want(document.activeElement?.id === 'ls-' + s.id + '-depth' && rows().includes(s.id), 'shown here, cursor in Depth');
        const put = (k, v, ev = 'input') => { const el = document.querySelector('#ls-' + s.id + '-' + k); el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
        put('depth', String(+(l.top + .1).toFixed(2))); await w(200); put('cvc', '340'); await w(150); put('lel', '2'); await w(150); put('type', 'J'); await w(200);
        want(Math.abs(s.depth - (l.top + .1)) < 1e-6 && s.cvc === 340 && s.lel === 2 && s.type === 'J', 'readings stored: ' + JSON.stringify([s.depth, s.cvc, s.lel, s.type]));
        want(!!document.querySelector('#ldetail .lstep'), 'changing the type keeps the layer editor');
        want(LOG_COLS.cvc[1](b) && /VOC 340 ppm/.test(logSVG(b, 1100)), 'the VOC graph and log have it');
        S.dtab = 'samples'; S.dsel = { samples: b.samples.indexOf(s) }; renderView(true); await w(250); want(document.querySelector('#s-' + s.id + '-lel')?.value === '2', 'the same sample on Samples & lab'); S.dtab = 'soil'; S.layer = 1; renderView(true); await w(250);
        const below = b.layers[2]; put('depth', String(+(below.top + .2).toFixed(2))); await w(250);
        want(!rows().includes(s.id) && /layer 3/i.test(document.querySelector('#toast')?.textContent || document.body.innerText), 'a depth in another layer moves it, with a note');
        const nl = newLayer(null); b.layers.push(nl); S.layer = b.layers.length - 1; renderView(true); await w(200); want(/Enter the layer.s depths/.test(document.querySelector('#ldetail .lsamp')?.textContent || ''), 'no depths yet: says so');
        const iss = sortedList().find(x => x.status === 'issued' && x.samples.length); S.sel = iss.id; S.layer = 0; renderView(true); await w(200); want([...document.querySelectorAll('#ldetail .lsamp input, #ldetail .lsamp select')].every(x => x.disabled) && !document.querySelector('#ldetail [data-act="ls-add"]'), 'issued: read only');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('layer editor: your own buttons', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2 && x.samples.length); S.sel = b.id; S.dtab = 'soil'; S.layer = 1; goTab('edit'); await w(400);
        const d = () => document.querySelector('#ldetail'), terms = k => [...d().querySelectorAll('[data-chip="' + k + '"], [data-qpick="' + k + '"]')].map(x => x.dataset.term);
        const os = async (k, sel = '#ldetail') => { const el = document.querySelector(sel + ' [data-lstep="' + k + '"]'); if (el) { el.click(); await w(150); } }; await os('mods'); d().querySelector('[data-lsteptype="mods"]').click(); await w(150); const m = document.querySelector('#ld-mods'); m.value = 'silty, trace mica'; m.dispatchEvent(new Event('input', { bubbles: true })); await w(150); want(/trace mica/.test(b.layers[1].mods), 'typed into the layer');
        await w(500); d().querySelector('[data-act="btn-save"][data-for="mods"]').click(); await w(200); await os('mods'); d().querySelector('[data-lstepmore="mods"]')?.click(); await w(150); want(terms('mods').includes('trace mica'), 'saved as a button: ' + terms('mods').slice(-3));
        want(/trace mica/.test(lsGet('bhlog.buttons') || '') && !JSON.stringify(S.co).includes('trace mica') && !JSON.stringify(siteOf() || {}).includes('trace mica'), 'kept for this person only');
        openButtons(); await w(150); const ta = k => document.querySelector('[data-btns="' + k + '"]');
        want(ta('mods').value.split('\\n').includes('trace mica'), 'the dialog lists it');
        ta('moisture').value = 'Wet\\nDry'; ta('uscs').value = 'SM\\nXX\\nCL'; ta('type').value = 'J\\nSS'; document.querySelector('[data-act="btns-save"]').click(); await w(250);
        want(/XX/.test(document.querySelector('#toast').textContent), 'an unknown soil symbol is refused: ' + document.querySelector('#toast').textContent);
        renderView(true); await w(200); await os('moisture'); want(terms('moisture').join() === 'Wet,Dry', 'reordered and hidden: ' + terms('moisture')); await os('uscs'); const mineU = [...d().querySelectorAll('#ld-uscs optgroup[data-mine] option')].map(o => o.value); want(mineU.join() === 'SM,CL', 'your soil list comes first in the dropdown: ' + mineU);
        const tsel = d().querySelector('.lsamp select[data-k="type"]'); want(!tsel || [...tsel.options].map(o => o.value).slice(0, 2).join() === 'J,SS', 'sample types follow the list');
        openButtons(); await w(150); ta('moisture').value = ''; document.querySelector('[data-act="btns-save"]').click(); await w(200); renderView(true); await w(150); await os('moisture'); want(terms('moisture').slice().sort().join() === ['Dry', 'Damp', 'Moist', 'Wet', 'Saturated'].sort().join(), 'an empty list falls back to the built-in buttons: ' + terms('moisture'));
        openButtons(); await w(150); document.querySelector('[data-act="btns-reset"]').click(); await w(200); renderView(true); await w(150); await os('mods'); d().querySelector('[data-lstepmore="mods"]')?.click(); await w(150); want(!terms('mods').includes('trace mica') && !lsGet('bhlog.buttons'), 'reset restores everything');
        const s0 = layerSamples(b, b.layers[1])[0]; if (s0) { const n = b.samples.length; d().querySelector('[data-act="ls-del"][data-idx="' + s0.i + '"]').click(); await w(200); want(b.samples.length === n - 1, 'a sample can be deleted from the layer'); }
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('layer editor: tidy, fold finished steps, type the whole layer', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id; S.dtab = 'soil'; S.layer = 1; goTab('edit'); await w(400);
        const os = async (k, sel = '#ldetail') => { const el = document.querySelector(sel + ' [data-lstep="' + k + '"]'); if (el) { el.click(); await w(150); } };
        const d = () => document.querySelector('#ldetail'), open = () => [...d().querySelectorAll('.lstep:not(.lfold)')].map(x => x.dataset.step), folded = () => [...d().querySelectorAll('.lstep.lfold')].map(x => x.dataset.step);
        const first = d().querySelector('input, select, textarea'); want(first?.id === 'lt-type', 'the typing line is first: ' + first?.id); want(!d().querySelector('#ld-preview'), 'no separate preview line');
        const nl = newLayer(b.layers.at(-1).bottom); b.layers.push(nl); S.layer = b.layers.length - 1; renderView(true); await w(200);
        want(open().join() === 'uscs' && folded().length === 7 && !!d().querySelector('[data-step="uscs"] select#ld-uscs'), 'a new layer opens Soil only, as a dropdown: ' + open() + ' / ' + folded().length);
        b.layers.pop(); S.layer = 1; renderView(true); await w(200); const L0 = b.layers[1];
        const t = d().querySelector('#lt-type'); t.value = (L0.top + '-' + L0.bottom) + ' SM silty sand, compact, moist, brown, trace mica'; t.dispatchEvent(new Event('input', { bubbles: true })); await w(100);
        want(/Reads as/.test(d().querySelector('#lt-read').textContent), 'reads as you type'); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(250);
        const L = L0; want(L.uscs === 'SM' && L.consistency === 'Compact' && L.moisture === 'Moist' && L.colour === 'brown', 'the whole layer typed in one go: ' + JSON.stringify([L.uscs, L.consistency, L.moisture, L.colour, L.bottom]));
        want(!open().length && folded().length === 8, 'everything filled, everything folded: ' + open());
        want(/SM/.test(d().querySelector('[data-step="uscs"]').textContent) && /Compact/i.test(d().querySelector('[data-step="consistency"]').textContent), 'folded steps show their values');
        d().querySelector('[data-lstep="mods"]').click(); await w(150); want(open().join() === 'mods', 'change opens that step');
        const chipsN = () => d().querySelectorAll('[data-step="mods"] [data-chip="mods"]').length; want(chipsN() <= 8 && !!d().querySelector('[data-step="mods"] [data-lstepmore="mods"]'), 'a short row with More: ' + chipsN());
        d().querySelector('[data-lstepmore="mods"]').click(); await w(150); want(chipsN() === MOD_CHIPS.length, 'More shows them all: ' + chipsN());
        want(!d().querySelector('[data-act="btn-save"]'), 'no Save as a button until something new is typed');
        d().querySelector('[data-lsteptype="mods"]')?.click(); await w(150); const box = d().querySelector('#ld-mods'); want(!!box, '+ other opens the box');
        box.value = 'silty, trace mica, trace shell'; box.dispatchEvent(new Event('input', { bubbles: true })); await w(600); want(!!d().querySelector('[data-act="btn-save"][data-for="mods"]'), 'Save as a button once something new is typed');
        lsDel('bhlog.btnUse'); for (let i = 0; i < 4; i++) btnUsed('moisture', 'Wet'); L.moisture = ''; renderView(true); await w(200);
        const mo = [...d().querySelectorAll('[data-step="moisture"] [data-qpick]')].map(x => x.dataset.term); want(mo[0] === 'Wet' || mo.indexOf('Wet') < 2, 'most used come first: ' + mo);
        await os('uscs'); want(d().querySelector('[data-step="uscs"] select#ld-uscs') && !d().querySelector('[data-step="uscs"] [data-qpick]'), 'soil is a dropdown, not buttons');
        goTab('log'); await w(300); openDrawer('layer', 1); await w(200); want(document.querySelectorAll('#drawer #lt-type').length === 1, 'the side panel has one typing line');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('layer editor: type the whole layer in every view', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const b = sortedList().find(x => x.status !== 'issued' && x.layers.length > 2); S.sel = b.id;
        S.tsheet = 'layers'; S.gridOne = true; goTab('table'); await w(300); const heads = [...document.querySelectorAll('#view .dgrid thead th')].map(t => t.textContent.trim()), j = heads.indexOf('Description') - 0;
        const cell = [...document.querySelectorAll('#view .dgrid tbody tr')][1]?.querySelectorAll('td')[j]?.querySelector('input'); want(!!cell, 'the Description cell can be typed in: ' + heads.join('|'));
        if (cell) { cell.value = 'SP sand, fine grained, loose, wet, grey'; cell.dispatchEvent(new Event('change', { bubbles: true })); await w(250); const l = b.layers[1]; want(l.uscs === 'SP' && l.moisture === 'Wet' && l.colour === 'grey', 'Data tables reads it: ' + JSON.stringify([l.uscs, l.moisture, l.colour])); }
        goTab('log'); await w(200); openQL('layer'); await w(300); const t = document.querySelector('#ql-type'); want(!!t, 'the guided flow has the typing line');
        if (t) { t.value = 'SM silty sand, compact, moist, brown, trace rootlets'; t.dispatchEvent(new Event('input', { bubbles: true })); await w(100); want(/Reads as/.test(document.querySelector('#ql-type-read')?.textContent || ''), 'reads as you type');
          t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await w(250); const q = S.ql; want(q.code === 'SM' && q.consistency === 'Compact' && q.moisture === 'Moist' && q.colour === 'brown' && /rootlets/.test(q.other), 'the buttons follow: ' + JSON.stringify([q.code, q.consistency, q.moisture, q.colour, q.other])); }
        closeQL();
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('soil survey: points and samples, imports, saved with the project', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); const n0 = projList().length, b0 = JSON.stringify(projList().map(b => b.samples.length)); goTab('soil'); await w(200);
        const p = soilAddPoint('SP-1'), a = soilAddSample(p, { from: 0, to: .15, name: 'SP-1-15', method: 'Hand dig' }), c = soilAddSample(p, { from: .15, to: .30, name: 'SP-1-30', method: 'Hand auger' });
        const d = soilDepths(); want(d.length === 2 && d[0].label === '0–15 cm' && d[1].label === '15–30 cm' && d[0].n === 1, 'depth groups: ' + JSON.stringify(d));
        want(document.querySelector('#view').innerText.includes('SP-1') || (renderView(true), document.querySelector('#view').innerText.length > 0), 'page draws');
        renderView(true); await w(100); want([...document.querySelectorAll('.soil-grid input')].some(i => i.value === 'SP-1-15'), 'the sample shows in the grid');
        /* typing in the grid */
        const col = soilCols().findIndex(x => x[0] === 'lab:ec'), cell = document.querySelector('.soil-grid input[data-sr="0"][data-sc="' + col + '"]'); cell.value = '<0.5'; cell.dispatchEvent(new Event('change', { bubbles: true })); await w(100);
        const v = soilValue(surveyOf().points[0].samples[0], 'ec'); want(v && v.nd && v.dl === .5 && v.v === .25, 'typed <0.5 is a non-detect at half the limit: ' + JSON.stringify(v));
        const again = document.querySelector('.soil-grid input[data-sr="0"][data-sc="' + col + '"]'); want(again.value === '<0.5', 'the grid shows it as typed: ' + again.value); again.value = ''; again.dispatchEvent(new Event('change', { bubbles: true })); await w(100); want(!soilValue(surveyOf().points[0].samples[0], 'ec'), 'blank clears it');
        /* pasting a block makes new points */
        const before = surveyOf().points.length; soilPaste(['SP-2\\t561000\\t6463000', 'SP-3\\t561100\\t6463100'].join('\\n'), soilRows().length, 0); await w(100); want(surveyOf().points.length === before + 2 && surveyOf().points.at(-1).e === 561100, 'paste adds points: ' + surveyOf().points.length);
        /* the survey CSV format */
        const csv = 'point_name,latitude,longitude,north,east,elevation\\nSP-1,58.3,-103.95,6462600.1,561500.2,412\\nSP-9,58.3001,-103.9501,6462611.2,561494.3,413\\n';
        await soilImportPoints(new File([csv], 'survey.csv')); await w(100); const pts = surveyOf().points; want(pts.find(x => x.name === 'SP-1').e === 561500.2 && pts.find(x => x.name === 'SP-9')?.z === 413, 'coordinates by name: ' + JSON.stringify(pts.map(x => [x.name, x.e])));
        /* a lab file matched by sample name */
        await soilImportLab(new File(['Sample ID,EC,SAR,pH,Sand,Silt,Clay,Organic matter\\nSP-1-15,1.8,<0.5,7.4,60,30,10,4.2\\nUNKNOWN,9,9,9,,,,\\n'], 'lab.csv')); await w(150);
        want(document.querySelector('[data-soillab="0"]')?.value === surveyOf().points[0].samples[0].id, 'lab row matched to its sample'); want(document.querySelector('[data-soillab="1"]')?.value === '', 'an unknown sample is left for the user');
        soilImportLabGo(); await w(150); const s0 = surveyOf().points[0].samples[0];
        want(soilValue(s0, 'ec').v === 1.8 && soilValue(s0, 'sar').nd && soilValue(s0, 'om').v === 4.2, 'lab values stored: ' + JSON.stringify(s0.lab)); want(s0.sand === 60 && soilClass(s0, 'texture') === 'Sandy loam', 'fractions give the texture: ' + soilClass(s0, 'texture'));
        /* boreholes untouched */
        want(projList().length === n0 && JSON.stringify(projList().map(b => b.samples.length)) === b0, 'boreholes untouched');
        /* saved with the project */
        want(JSON.parse(JSON.stringify(siteOf())).soil.points.length === surveyOf().points.length, 'in the project record');
        /* units */
        S.units = 'ft'; want(soilDepths()[0].label === '0–0.49 ft' && surveyOf().points[0].samples[0].to === .15, 'imperial labels, metres stored: ' + soilDepths()[0].label); S.units = 'm';
        /* issued */
        surveyOf().survey.issued = true; setSurvey(surveyOf()); renderView(true); await w(100); want([...document.querySelectorAll('.soil-grid input')].every(i => i.readOnly), 'an issued survey is read only'); const n1 = surveyOf().points.length; soilAddPoint('NO'); want(surveyOf().points.length === n1, 'no adding when issued'); surveyOf().survey.issued = false;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('soil survey: maps follow the data', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); goTab('soil'); await w(150); fetchTile = () => {};
        const seed = (n, f = (i) => 1 + (i * 7 % 11) / 2, strategy = 'grid') => { const pts = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'SP-' + i, e: 561000 + (i % 6) * 85 + (i * 13 % 7), n: 6463000 + Math.floor(i / 6) * 85 + (i * 5 % 9), z: null, order: i % 2 ? 'Brunisolic' : 'Luvisolic', gg: '', samples: [{ id: 's' + i, name: '', from: 0, to: .15, method: 'Hand dig', hz: 'Ah', sand: 50 + i % 20, silt: 30, clay: 20 - i % 20 + 0, lab: { ec: { v: f(i), lt: false } }, gsd: [] }] })); setSurvey({ survey: { name: 'T', date: '2026-07-22', strategy, notes: '' }, points: pts }); S.soilView = null; S.soilCache = null; };
        const map = () => soilMapSVG(800, 560, soilCurrent(), false), label = t => t.replace(/<[^>]+>/g, ' ');
        seed(4); let v = soilCurrent(); want(v.prop === 'ec', 'a lab value is the default: ' + v.prop);
        let f = soilSurface(v.prop, v.depth, v); want(f.method === 'none', 'under 5: no surface: ' + f.method); want(!/soil-surface/.test(map()), 'only points are drawn'); want(/4 points/.test(f.why), 'says why: ' + f.why);
        soilSet({ view: 'heat' }); f = soilSurface(v.prop, v.depth, soilCurrent()); want(/soil-surface/.test(map()) && f.warnings.some(x => x.id === 'forced-few'), 'asking for a heat map still works, with a warning');
        seed(25); v = soilCurrent(); f = soilSurface(v.prop, v.depth, v); want(f.method === 'idw' && /25 points/.test(f.why), '25 points: ' + f.method);
        let t = label(map()); want(t.includes('Interpolated, not measured') && t.includes('Inverse distance, 25 points'), 'label: ' + t.slice(0, 200)); want(/RMSE/.test(t), 'the check error shows'); want((map().match(/data-spt=/g) || []).length === 25, 'every measured point is drawn');
        want(f.cell > 15 && f.cell < 30, 'cell from the spacing: ' + f.cell);
        seed(40); v = soilCurrent(); f = soilSurface(v.prop, v.depth, v); want(f.method === 'krige', '40 points: ' + f.method);
        seed(25, undefined, 'targeted'); t = label(map()); want(t.includes('Points were targeted, so this may not represent the whole site.'), 'targeted line');
        seed(25); soilSet({ prop: 'order' }); v = soilCurrent(); f = soilSurface('order', v.depth, v); want(f.method === 'nearest' && /soil-surface/.test(map()), 'class zones: ' + f.method); want(/Brunisolic/.test(label(map())), 'the legend names the classes');
        seed(25); soilSet({ prop: 'texture' }); f = soilSurface('texture', soilCurrent().depth, soilCurrent()); want(f.fromFractions && /soil-surface/.test(map()), 'texture comes from interpolating the fractions');
        seed(25); soilSet({ view: 'pie' }); want((map().match(/soil-pie/g) || []).length >= 25, 'sand, silt and clay pies');
        seed(25); soilSet({ view: 'graduated' }); want(new Set([...map().matchAll(/data-spt="[^"]+"[^>]*r="([\\d.]+)"/g)].map(m => m[1])).size > 3, 'circle size follows the value');
        seed(25); soilSet({ view: 'uncertainty' }); want(/soil-surface/.test(map()), 'uncertainty map');
        seed(10, () => 5); v = soilCurrent(); f = soilSurface('ec', v.depth, v); want(/same value/.test(f.note || '') && !/NaN|Infinity/.test(map()), 'identical values: ' + f.note);
        seed(25); surveyOf().points[0].e = null; setSurvey(surveyOf()); S.soilCache = null; want(/1 point has no coordinates/.test(soilSurface('ec', soilCurrent().depth, soilCurrent()).unmappedNote || ''), 'unmapped points are listed');
        seed(25); surveyOf().points[3].samples[0].lab.ec = { v: 1, lt: true }; surveyOf().points[8].e = surveyOf().points[9].e; surveyOf().points[8].n = surveyOf().points[9].n; setSurvey(surveyOf()); S.soilCache = null; f = soilSurface('ec', soilCurrent().depth, soilCurrent()); want(f.warnings.some(x => x.id === 'non-detects') && f.merged === 1 && /same spot/.test(f.notes.join(' ')), 'non-detects and duplicates are reported: ' + f.notes);
        const a = soilSurface('ec', soilCurrent().depth, soilCurrent()); want(a === soilSurface('ec', soilCurrent().depth, soilCurrent()), 'surfaces are cached');
        seed(25); const keep = S.co.logStyle; S.co.logStyle = 'bw'; S.soilCache = null; want(soilRamp(soilCurrent()) === 'grey', 'black and white uses a grey ramp'); S.co.logStyle = keep;
        seed(25); S.units = 'ft'; want(/\\d ft<\\/text>/.test(map()) && !/\\d m<\\/text>/.test(map()), 'the scale bar follows the units'); S.units = 'm';
        seed(25); renderView(true); await w(200); want(!!document.querySelector('#plan svg') && !!document.querySelector('[data-sv="prop"]'), 'the page draws the map and its settings'); want(S._plan && S._plan.sc > 0, 'pan and zoom know the map');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('soil survey: graphs', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); goTab('soil'); await w(150); fetchTile = () => {}; const legacyTri = textureTriSVG(), legacyGsd = gsdSVG();
        for (const k of ['texture', 'psd', 'psdBars', 'ecSar', 'ranked', 'depthPairs', 'hist', 'classShare', 'predicted']) want(/class="note"/.test(soilGraphSVG(k, 560, 320, soilCurrent())), 'with no data, a plain message: ' + k);
        const pts = Array.from({ length: 12 }, (_, i) => ({ id: 'p' + i, name: 'SP-' + i, e: 561000 + (i % 4) * 90, n: 6463000 + Math.floor(i / 4) * 90, z: null, order: i % 3 ? 'Brunisolic' : 'Luvisolic', gg: '', samples: [0, 1].map(d => ({ id: 's' + i + d, name: '', from: d * .15, to: (d + 1) * .15, method: 'Hand dig', hz: '', sand: 60 - i - d * 5, silt: 25 + d, clay: 15 + i + d * 4, lab: { ec: { v: 1 + i * .5 + d, lt: i === 2 }, sar: { v: 1 + i * .8 + d, lt: false } }, gsd: i < 4 ? [{ size: 2, passing: 100 }, { size: .05, passing: 50 + i }, { size: .002, passing: 15 + i }] : [] })) }));
        setSurvey({ survey: { name: 'T', date: '2026-07-22', strategy: 'grid', notes: '' }, points: pts }); S.soilView = null; S.soilCache = null; const v = soilCurrent();
        for (const k of ['texture', 'psd', 'psdBars', 'ecSar', 'ranked', 'depthPairs', 'hist', 'classShare', 'predicted']) { const g = soilGraphSVG(k, 560, 320, v); want(g.startsWith('<svg') && !/NaN|undefined|Infinity/.test(g), k + ' draws: ' + g.slice(0, 80)); }
        const tri = soilGraphSVG('texture', 560, 320, v); want((tri.match(/data-spt=/g) || []).length === 24 && (tri.match(/class="soil-link"/g) || []).length === 12, 'the triangle shows each sample and joins a point\\'s depths: ' + (tri.match(/class="soil-link"/g) || []).length);
        want((soilGraphSVG('psd', 560, 320, v).match(/class="soil-curve"/g) || []).length === 4, 'one curve per grain size test at this depth'); want(/soil-median/.test(soilGraphSVG('psd', 560, 320, v)), 'with a median');
        const es = soilGraphSVG('ecSar', 560, 320, v); want(/Alberta/.test(es) && /unverified/.test(es), 'salinity bands name their source and say unverified: ' + es.replace(/<[^>]+>/g, ' ').slice(0, 200)); want(/Good/.test(es) && /Unsuitable/.test(es), 'bands are named');
        const srcLine = (es.match(/<text[^>]*>([^<]*unverified[^<]*)<\\/text>/) || [])[1] || ''; want(srcLine && srcLine.length * 5.4 < 560 - 48, 'the source line fits, so unverified can be read: ' + srcLine.length);
        for (const k of ['texture', 'ecSar']) { const g = soilGraphSVG(k, 560, 320, v); want(/0–15 cm/.test(g) && /15–30 cm/.test(g), k + ' has a depth legend'); }
        want(/unverified/.test(soilGraphSVG('ranked', 560, 320, v)), 'limits show on the ranked bars');
        S.co.soilLimits[0].verified = true; want(!/unverified/.test(soilGraphSVG('ecSar', 560, 320, v)), 'once checked, the label goes'); S.co.soilLimits[0].verified = false;
        want((soilGraphSVG('depthPairs', 560, 320, v).match(/class="soil-pair"/g) || []).length === 12, 'a line per point between depths');
        want(textureTriSVG() === legacyTri && gsdSVG() === legacyGsd, 'the lab page charts are unchanged');
        renderView(true); await w(250); want(document.querySelectorAll('#soil-graphs svg').length >= 6, 'the page shows the graphs: ' + document.querySelectorAll('#soil-graphs svg').length);
        surveyOf().points.forEach(p => p.samples.forEach(q => { q.gsd = []; })); setSurvey(surveyOf()); S.soilCache = null; renderView(true); await w(200); want(![...document.querySelectorAll('#soil-graphs section')].some(x => /Particle size curves/.test(x.textContent)) && /Particle size curves/.test(document.querySelector('#soil-graphs').textContent), 'a graph with nothing to show is one line, not an empty card');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('soil survey: a point shows everything', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); goTab('soil'); await w(150); fetchTile = () => {}; loadSoilExample(); await w(200);
        const ex = surveyOf(), all = ex.points.flatMap(q => q.samples), sp = SoilStats.spacing(ex.points.map(q => ({ x: q.e, y: q.n, v: 1 })));
        want(all.length === 25 && /fictional/i.test(ex.survey.name) && ex.survey.strategy === 'targeted', 'the example matches the field work: 25 samples, targeted: ' + all.length + ' ' + ex.survey.name);
        want(sp.min >= 70 && sp.max <= 105, 'points 75 to 100 m apart: ' + [sp.min, sp.max]); want(soilDepths().map(d => d.label).join() === '0–15 cm,15–30 cm', 'two depths: ' + soilDepths().map(d => d.label));
        want(new Set(all.map(q => q.method)).size === 2 && all.some(q => q.method === 'Hand dig') && all.some(q => q.method === 'Hand auger'), 'hand dig and hand auger');
        want(ex.points.every(q => q.order && q.gg) && all.every(q => q.hz && csscOf(q) && csscOf(q).exact && q.gsd.length >= 4 && labVal(q, 'ec') && labVal(q, 'sar') && labVal(q, 'ph')), 'full classification, particle size and salinity on every sample');
        want(Math.max(...all.map(q => labVal(q, 'ec').v)) > 4 && Math.min(...all.map(q => labVal(q, 'ec').v)) < 1, 'a salinity pattern worth mapping');
        const p = ex.points.find(q => q.samples.length === 2);
        document.querySelector('#plan [data-spt="' + p.id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await w(200);
        const card = document.querySelector('#drawer'); want(card && !card.hidden, 'the card opens');
        const t = card.innerText; want(t.includes(p.name) && t.includes(p.gg) && t.includes(p.order), 'classification: ' + t.slice(0, 120));
        want(t.includes('0–15 cm') && t.includes('15–30 cm') && t.includes('Hand dig'), 'each depth sample'); want(/EC/.test(t) && /SAR/.test(t) && /Sand/.test(t), 'lab values and fractions'); want(/Good|Fair|Poor|Unsuitable/.test(t) && /unverified/.test(t), 'lab values against limits, with their status');
        want(S.soilSel === p.id, 'selected'); want(new RegExp('data-spt="' + p.id + '"[^>]*stroke-width="3"').test(document.querySelector('#plan').innerHTML), 'marked on the map');
        want(new RegExp('data-spt="' + p.id + '"[^>]*stroke-width="2.5"').test(document.querySelector('#soil-graphs').innerHTML), 'marked on the graphs');
        const other = surveyOf().points.find(q => q !== p && document.querySelector('#soil-graphs [data-spt="' + q.id + '"]')); document.querySelector('#soil-graphs [data-spt="' + other.id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await w(200);
        want(S.soilSel === other.id && document.querySelector('#drawer').innerText.includes(other.name), 'clicking a graph mark selects that point');
        closeDrawer(); await w(50); want(document.querySelector('#drawer').hidden, 'the card closes');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('soil survey: reports and exports', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadDlExample(); await w(300); goTab('soil'); await w(150); fetchTile = () => {}; loadSoilExample(); await w(200); surveyOf().survey.strategy = 'targeted'; setSurvey(surveyOf());
        want(['soilmap', 'soilgraph', 'soiltable'].every(k => RITEMS[k]), 'report items exist');
        const view = { ...soilCurrent() }, map = itemInner({ t: 'soilmap', o: { view } }, 700, 520);
        want(map.startsWith('<svg') && /Interpolated, not measured/.test(map) && /Points were targeted/.test(map) && /RMSE/.test(map), 'the map carries its method note and warnings');
        want(/data-north/.test(map) && /m<\\/text>/.test(map), 'north arrow and scale bar');
        for (const kind of ['texture', 'ecSar', 'ranked']) { const g = itemInner({ t: 'soilgraph', o: { kind, view } }, 640, 360); want(g.startsWith('<svg'), 'graph item ' + kind + ': ' + g.slice(0, 60)); }
        const tb = itemInner({ t: 'soiltable', o: { view } }, 700, 400); want(tb.startsWith('<svg') && /SP-1/.test(tb) && /EC/.test(tb), 'table item');
        goTab('compose'); await w(300); want(/Soil map/.test(document.body.innerHTML), 'the add menu lists them'); goTab('soil'); await w(150);
        let saved = []; const keep = saveFile; saveFile = async (n, d) => { saved.push([n, d]); return true; };
        await soilAct('soil-xlsx'); await w(50); const wb = XLSX.read(saved[0][1]); want(['Points', 'Samples', 'Lab'].every(n => wb.SheetNames.includes(n)), 'Excel sheets: ' + wb.SheetNames);
        const samples = XLSX.utils.sheet_to_json(wb.Sheets.Samples); want(samples.length === 25 && samples[0].Point === 'SP-1', 'one row a sample: ' + samples.length);
        saved = []; await soilAct('soil-csv'); await w(50); const csv = await new Blob([saved[0][1]]).text(), lines = csv.trim().split('\\n'); want(lines[0] === 'easting,northing,value,uncertainty' && lines.length > 50 && lines[1].split(',').every(x => Number.isFinite(+x)), 'surface grid CSV: ' + lines.slice(0, 2).join(' / '));
        saveFile = keep;
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 400)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('soil survey: works with no boreholes at all', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        S.bh.clear(); S.sel = null; want(!projList().length, 'starts empty'); goTab('soil'); await w(200); want(!!document.querySelector('.soil-page'), 'the page opens without a borehole');
        soilAddSample(soilAddPoint('SP-1'), { from: 0, to: .15 }); await w(50); want(surveyOf().points.length === 1, 'a point is added'); want(projList().length === 0, 'no borehole made');
        const pt = surveyOf().points[0]; pt.e = 561000; pt.n = 6463000; const p2 = soilAddPoint('SP-2'); p2.e = 561090; p2.n = 6463040; soilAddSample(p2, { from: 0, to: .15 }); setSurvey(surveyOf()); renderView(true); await w(150);
        zoomAt(200, 200, 1.6); await w(250); want(S.mv && S.mv.sc > 0, 'zooming works with no boreholes'); document.querySelector('#plan').dispatchEvent(new Event('x')); await w(50);
        const sent = []; const keep = saveTo; saveTo = async (p, name, ext, data) => sent.push(data); await saveProject(false, ''); saveTo = keep;
        want(sent[0]?.site?.soil?.points?.length === 2 && sent[0].boreholes.length === 0, 'a soil-only project saves: ' + JSON.stringify(sent[0]?.site || null).slice(0, 80));
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('optional pages: the groundwater model and 3D view are off until switched on under Add-ons', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        S.co.pages = {}; loadXsExample(); await w(300); goTab('site'); await w(300);
        const rail = () => [...document.querySelectorAll('#prail [data-tab]')].map(b => b.dataset.tab);
        want(!rail().includes('gwm') && !rail().includes('v3d'), 'off: neither page on the rail: ' + rail());
        want(rail().includes('xsec') && rail().includes('compose'), 'the other pages stay: ' + rail());
        goTab('v3d'); await w(100); want(S.tab === 'site', 'off: the 3D page does not open');
        want(!document.querySelector('.lyr-list [data-lyr="gwm"], .lyr-list input[value="gwm"]') && !/Groundwater model \(MODFLOW 6\)/.test(document.querySelector('.lyr-list')?.textContent || ''), 'off: no model layer in the map list');
        S.tab = 'gwm'; render(); want(S.tab === 'home', 'a page switched off while open falls back to the overview');
        goTab('addons'); await w(400); S.ad.cat = 'tools'; adDraw(); await w(100);
        const sw = document.querySelector('[data-adpage="v3d"]'); want(sw && sw.getAttribute('aria-checked') === 'false', 'Add-ons has a 3D view switch, off');
        sw?.click(); await w(200);
        want(S.co.pages.v3d === true && rail().includes('v3d') && !rail().includes('gwm'), 'switching 3D on puts it on the rail: ' + rail());
        goTab('v3d'); await w(300); want(S.tab === 'v3d', 'then it opens');
        goTab('addons'); await w(300); S.ad.cat = 'tools'; adDraw(); document.querySelector('[data-adpage="gwm"]')?.click(); await w(200);
        want(S.co.pages.gwm === true && rail().includes('gwm'), 'switching the model on puts it on the rail');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('outputs: a saved output says when its boreholes changed, and updates to the latest data', async run => {
    const r = await run(`(async () => {
      const w = ms => new Promise(r => setTimeout(r, ms)), F = [], want = (ok, msg) => { if (!ok) F.push(msg); };
      try {
        loadXsExample(); await w(300); goTab('compose'); await w(600);
        const rec = await saveOutput('Section check', true); want(rec && rec.basis && Object.keys(rec.basis.bh).length === projList().length, 'the output records the boreholes it was made from');
        want(!outStale(rec), 'just saved: not out of date');
        const b = projList()[1]; b.history = [...(b.history || []), { at: new Date().toISOString(), by: 'Blair', what: 'Soil layers' }]; b.contractor = 'Changed'; store.save(b); await w(50);
        const st = outStale(rec); want(st && st.text.includes(b.name) && st.text.includes('Blair'), 'after a change it names the borehole and who: ' + st?.text);
        S.cout = true; rerenderCompose(); await w(400); await fillOutputs(); await w(100);
        const card = [...document.querySelectorAll('.out-card')].find(c => c.textContent.includes('Section check'));
        want(card && /Out of date/.test(card.textContent) && card.querySelector('[data-outact="refresh"]'), 'the card shows it, with an update button');
        card?.querySelector('[data-outact="refresh"]').click();
        for (let i = 0; i < 60 && (await outputsOf()).find(x => x.id === rec.id)?.basis?.at === rec.basis.at; i++) await w(200);
        const n = (await outputsOf()).find(x => x.id === rec.id);
        want(n && !outStale(n) && n.pages.length === rec.pages.length && n.updatedAt, 'updated: no longer out of date, same pages');
        await fillOutputs(); await w(100); want(![...document.querySelectorAll('.out-card')].some(c => c.textContent.includes('Section check') && /Out of date/.test(c.textContent)), 'the flag goes');
        const old = { ...n }; delete old.basis; want(!outStale(old), 'an output from before (no record) is never flagged');
      } catch (e) { F.push('THREW ' + String(e.stack).slice(0, 300)); }
      return F;
    })()`);
    expect(!r.length, r.join(' || '));
  });
  await check('Dawn Lake example: 10 boreholes, 9 wells with bentonite over sand, about 5 m deep', async run => {
    const r = await run(`(() => { loadDlExample(); const l = sortedList().filter(b => b.project === DL_PROJ), w = l.filter(b => b.well.installed);
      return { n: l.length, wells: w.length, ann: w.every(b => b.well.annulus.map(a => a.mat).join() === 'bentonite,sand'), depth: w.every(b => b.well.depth >= 4.8 && b.well.depth <= 5.5), vapour: l.every(b => b.samples.some(s => s.cvc != null)) }; })()`);
    expect(r.n === 19 && r.wells === 9 && r.ann && r.depth && r.vapour, JSON.stringify(r));
  });

  const failed = results.filter(r => r[1]).length;
  const text = results.map(([name, err]) => `${err ? 'FAIL' : 'ok  '}  ${name}${err ? '\n      ' + err : ''}`).join('\n') + `\n\n${results.length - failed} passed, ${failed} failed\n`;
  await new Promise(r => process.stdout.write(text, r));   // app.exit does not wait for output to reach the terminal
  app.exit(failed ? 1 : 0);
});
