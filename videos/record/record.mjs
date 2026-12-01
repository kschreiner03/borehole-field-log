// Records one user-guide video from the real app (resources/legacy, the offline build) in a hidden Electron window.
// The script drives it with real mouse and keyboard events; frames are saved to public/raw/<id>/ and a timeline
// (cursor moves, clicks, captions, zoom targets) to public/raw/<id>/timeline.json, which the Remotion video reads.
// Network is blocked and only the app's fictional example projects are used, so no client data can appear.
//   npx electron record/record.mjs <id>          (from the videos folder; the script is scripts/<id>.mjs)
//   PROBE=1 ...                                   saves one still per step instead, to check the script
import { app, BrowserWindow, session, ipcMain } from 'electron';
import { mf6Binary, runMf6 } from '../../src/main/mf6run.mjs';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = resolve(HERE, '../../resources/legacy/index.html');
const W = 1600, H = 900, SCALE = 1.2, FPS = 15;   // a 1600x900 window, saved as 1920x1080 frames
const id = process.argv.at(-1);
const script = (await import(resolve(HERE, 'scripts', id + '.mjs'))).default;
const OUT = resolve(HERE, '../public/raw', id);
const PROBE = !!process.env.PROBE;
import { speak, engine } from './voice.mjs';

app.on('window-all-closed', () => {});
setTimeout(() => { console.log('TIMEOUT'); app.exit(1); }, 20 * 60000);

app.whenReady().then(async () => {
  console.log(id + ': narration by ' + engine());
  rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
  const ses = session.fromPartition('video-' + id);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^https?:/.test(d.url) }));
  if (script.mf6) ipcMain.handle('mf6:run', (_e, o) => runMf6({ bin: mf6Binary(resolve(HERE, '../..')), files: o?.files, outputs: o?.outputs || [] }));
  const win = new BrowserWindow({ show: false, width: W, height: H, useContentSize: true, webPreferences: { session: ses, backgroundThrottling: false, ...(script.mf6 ? { preload: resolve(HERE, '../../tests/app/preload-mf6.cjs') } : {}) } });
  await win.loadFile(PAGE);
  const wc = win.webContents, wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => wc.executeJavaScript(`(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); ${code} })()`);
  await wait(1500);
  await js(`indexedDB.deleteDatabase('bhlog-data'); localStorage.clear(); document.head.insertAdjacentHTML('beforeend', '<style>*{caret-color:auto}</style>'); window.confirm = () => true; const t0 = window.toast; if (t0) window.toast = (m, ...a) => /basemap|internet|network/i.test(String(m)) ? undefined : t0(m, ...a);`);

  // ---- timeline and frame capture ----
  let skew = 0; const tl = [], t0 = Date.now(), now = () => Date.now() - t0 - skew;
  let speakingUntil = 0, mouse = { x: W / 2, y: H / 2 }, capturing = !PROBE, frames = [], last = -1, busy = false, n = 0;
  const grab = async () => {
    if (busy || !capturing) return;
    const idx = Math.round(now() / (1000 / FPS)); if (idx <= last) return; busy = true;
    try {
      const img = await wc.capturePage();
      const name = String(n++).padStart(5, '0') + '.jpg';
      writeFileSync(`${OUT}/${name}`, img.resize({ width: 2560, height: 1440, quality: 'best' }).toJPEG(86));
      for (let i = last + 1; i <= idx; i++) frames[i] = name;   // gaps hold the previous picture
      last = Math.max(last, idx);
    } finally { busy = false; }
  };
  const timer = setInterval(grab, 1000 / FPS / 2);
  const mark = (kind, o = {}) => tl.push({ t: now(), kind, ...o });

  const rect = async sel => {
    // 'text=Label' finds the visible button, link or tab whose words are Label; 'text=Label in .scope' looks inside .scope
    const pre = sel.startsWith('text^='), find = sel.startsWith('text=') || pre ? (() => { const [t, sc] = sel.slice(pre ? 6 : 5).split(' in '); return `[...(document.querySelector(${JSON.stringify(sc || 'body')})?.querySelectorAll('button,a,summary,label,[role=tab],[role=menuitem]') || [])].find(x => x.offsetParent && x.textContent.replace(/\\s+/g, ' ').trim()${pre ? '.startsWith(' + JSON.stringify(t) + ')' : ' === ' + JSON.stringify(t)})`; })() : `document.querySelector(${JSON.stringify(sel)})`;
    const r = await js(`const e = ${find}; if (!e) return null; const v = e.getBoundingClientRect(); if (v.top < 90 || v.bottom > innerHeight - 40) {
      e.scrollIntoView({ block: 'center', behavior: 'instant' }); await w(120);
      /* a pane that scrolls on its own: move it so the target sits mid-screen, as a wheel would */
      const r2 = e.getBoundingClientRect(); if (r2.top < 90 || r2.bottom > innerHeight - 40) { let p = e.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; (p || document.scrollingElement).scrollBy({ top: r2.top - innerHeight / 2, behavior: 'instant' }); await w(150); }
    } const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height];`);
    if (!r) throw new Error('not found: ' + sel); if (r[1] > H || r[1] + r[3] < 0) throw new Error('off screen: ' + sel + ' ' + JSON.stringify(r)); return r;
  };
  const moveTo = async (x, y, ms = 650) => {
    const a = { ...mouse }, steps = Math.max(1, Math.round(ms / 16));
    mark('move', { x, y, ms, from: a });
    for (let i = 1; i <= steps; i++) {
      const k = i / steps, e = 1 - Math.pow(1 - k, 3);
      wc.sendInputEvent({ type: 'mouseMove', x: Math.round(a.x + (x - a.x) * e), y: Math.round(a.y + (y - a.y) * e) });
      await wait(16);
    }
    mouse = { x, y };
  };
  let stepNo = 0;
  const probe = async label => { if (!PROBE) return; await wait(250); writeFileSync(`${OUT}/probe-${String(++stepNo).padStart(2, '0')}.png`, (await wc.capturePage()).resize({ width: 1920, height: 1080, quality: 'best' }).toPNG()); console.log('probe', stepNo, label); };

  const api = {
    wait, js,
    // a caption waits for the line before it to be spoken, then starts its own
    caption: async (text) => {
      const v = speak(text), wait0 = speakingUntil - now();
      if (wait0 > 0) await wait(wait0);
      mark('caption', { text, ...v }); speakingUntil = now() + v.ms + 350;
    },
    // let the spoken line finish before the next step
    settle: async (extra = 0) => { const left = speakingUntil - now(); if (left > 0) await wait(left); if (extra) await wait(extra); },
    focus: async (sel, pad = 40) => { if (!sel) return mark('focus', { rect: null }); const [x, y, w, h] = await rect(sel); mark('focus', { rect: [x - pad, y - pad, w + 2 * pad, h + 2 * pad] }); },
    click: async (sel, { dx = .5, dy = .5, pause = 250, selectAll = false } = {}) => {
      await wait(200);
      let [x, y, w, h] = await rect(sel), px = Math.round(x + w * dx), py = Math.round(y + h * dy);
      await moveTo(px, py); await wait(120);
      // the page may have moved while the cursor travelled (a banner going away, a list growing): follow the target
      [x, y, w, h] = await rect(sel); const qx = Math.round(x + w * dx), qy = Math.round(y + h * dy);
      if (Math.abs(qx - px) > 2 || Math.abs(qy - py) > 2) { px = qx; py = qy; await moveTo(px, py, 180); await wait(60); }
      mark('click', { x: px, y: py });
      wc.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
      await wait(70); wc.sendInputEvent({ type: 'mouseUp', x: px, y: py, button: 'left', clickCount: 1 });
      await wait(pause);
      // a text box that the page redrew under the click gets the focus it would have had
      if (!sel.startsWith('text')) await js(`const e = document.querySelector(${JSON.stringify(sel)}); if (e && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && /^(text|search|email|url|tel|)$/.test(e.getAttribute('type') || ''))) && document.activeElement !== e) { e.focus(); e.setSelectionRange?.(e.value.length, e.value.length); } if (e && ${selectAll}) e.select();`);
      await probe('click ' + sel);
    },
    // pick an option in a drop-down: the cursor goes to it and clicks, then the value is set (a native list cannot be filmed)
    choose: async (sel, value, { pause = 900 } = {}) => {
      await api.click(sel, { pause: 250 });
      const ok = await js(`const s = document.querySelector(${JSON.stringify(sel)}); if (!s) return false; s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === ${JSON.stringify(value)};`);
      if (!ok) throw new Error('no option ' + value + ' in ' + sel);
      await wait(pause); await probe('choose ' + sel + ' ' + value);
    },
    // run something slow (a model, a calibration) off camera: the video jumps from before it to after it
    skip: async (fn, label = '') => {
      while (busy) await wait(10);
      const was = capturing; capturing = false; const a = Date.now();
      try { await fn(); } finally { skew += Date.now() - a; capturing = was; mark('cut', { label }); }
    },
    // an explainer card beside the picture: a title and a line or two; note(null) takes it away
    note: (title, body = '', foot = '') => mark('note', title ? { title, body, foot } : { title: null }),
    // press on an element and drag by (dx, dy) in steps, as when turning a 3D view
    drag: async (sel, dx, dy, ms = 1600) => {
      const [x, y, w, h] = await rect(sel), px = Math.round(x + w / 2), py = Math.round(y + h / 2);
      await moveTo(px, py); await wait(100);
      wc.sendInputEvent({ type: 'mouseDown', x: px, y: py, button: 'left', clickCount: 1 });
      const steps = Math.round(ms / 16); mark('move', { x: px + dx, y: py + dy, ms, from: { x: px, y: py } });
      for (let i = 1; i <= steps; i++) { const k = i / steps, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; wc.sendInputEvent({ type: 'mouseMove', x: Math.round(px + dx * e), y: Math.round(py + dy * e), button: 'left', modifiers: ['leftButtonDown'] }); await wait(16); }
      wc.sendInputEvent({ type: 'mouseUp', x: px + dx, y: py + dy, button: 'left', clickCount: 1 }); mouse = { x: px + dx, y: py + dy };
      await wait(300); await probe('drag ' + sel);
    },
    // wait for the app to finish something (a model run): until js returns true
    until: async (cond, max = 300000) => { const a = Date.now(); while (Date.now() - a < max) { if (await js(`return !!(${cond})`)) return Date.now() - a; await wait(400); } throw new Error('timed out: ' + cond); },
    hover: async (sel) => { const [x, y, w, h] = await rect(sel); await moveTo(Math.round(x + w / 2), Math.round(y + h / 2)); },
    type: async (text, cps = 14) => {
      for (const ch of text) { wc.sendInputEvent({ type: 'char', keyCode: ch }); await wait(1000 / cps * (ch === ' ' ? 1.6 : 1)); }
      await probe('type ' + text);
    },
    key: async (k) => { mark('key', { key: k }); wc.sendInputEvent({ type: 'keyDown', keyCode: k }); if (k === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r' }); await wait(60); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); await wait(300); await probe('key ' + k); },
    probe,
  };

  try {
    if (script.setup) { capturing = false; await script.setup(api); capturing = !PROBE; }
    const start = now(); tl.length = 0; mark('start'); void start;
    await script.run(api);
    await api.settle(900); mark('end');
  } catch (e) { console.log('SCRIPT FAILED', e?.stack || e?.message || e); await probe('failed'); clearInterval(timer); app.exit(1); return; }
  clearInterval(timer); while (busy) await wait(20);
  const t1 = tl.find(e => e.kind === 'start').t;
  writeFileSync(`${OUT}/timeline.json`, JSON.stringify({ id, title: script.title, subtitle: script.subtitle || '', titleVoice: speak(script.title + '. ' + (script.subtitle || '') + '.').voice, fps: FPS, scale: SCALE, w: W, h: H, startFrame: Math.round(t1 / (1000 / FPS)), frames, events: tl }, null, 1));
  console.log(`${id}: ${n} pictures, ${(now() / 1000).toFixed(1)} s`);
  app.exit(0);
});
