/* Team mode (trial on the dev-accounts branch).
   Turned on under Tools › Team…; until then nothing here runs and the app saves on this computer as before.
   Sign-in is Firebase's own (FirebaseUI with Firebase Authentication): email and password, password reset and email
   verification are Firebase's. Accounts are managed in the Firebase console; who belongs to the team, and as what, is
   managed here under Manage team (members/ and invites/ in Firestore, enforced by firestore.rules).
   Access is by invitation: an admin invites an email address with a role, and that person joins when they sign in with it
   and have verified it. The first person to set the team up owns it. Roles: admin (manages the team, edits), logger (edits),
   viewer (reads). Boreholes, company settings and site data are shared and update live; photos stay on each computer.
   Connection details are kept on this computer, never in the code. */
(() => {
  const KEY = 'bhlog.team', ROLES = { admin: 'Admin', logger: 'Logger', viewer: 'Viewer' };
  const ROLE_HELP = { admin: 'Edits, and manages the team', logger: 'Logs and edits boreholes', viewer: 'Reads only' };
  const DOWNLOAD = 'https://kschreiner03.github.io/borehole-field-log/';
  const cfg = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const setCfg = c => { if (c) localStorage.setItem(KEY, JSON.stringify(c)); else localStorage.removeItem(KEY); };
  const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initials = s => (String(s || '?').match(/\b\p{L}/gu) || ['?']).slice(0, 2).join('').toUpperCase();
  const day = iso => iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
  let auth = null, fs = null, me = null, team = null;

  /* ---------- Firebase, loaded only in team mode ---------- */
  const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); });
  async function sdk() {
    if (!window.firebase?.firestore) for (const f of ['app', 'auth', 'firestore']) await load(`lib/firebase/firebase-${f}-compat.js`);
    if (!window.firebaseui) { await load('lib/firebase/firebase-ui-auth.js'); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'lib/firebase/firebase-ui-auth.css'; document.head.append(l); }
  }
  const errText = e => ({ 'permission-denied': 'You don’t have permission to do that.', 'unavailable': 'Couldn’t reach the team server. Check the connection, or that the local test server is running.', 'auth/network-request-failed': 'Couldn’t reach the team server. Check the connection, or that the local test server is running.' })[e?.code] || e?.message || String(e);

  /* ---------- the screen shown before the app opens ---------- */
  const STYLE = `#team-gate{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;background:var(--bg,#f3f4f6);font:15px var(--f-body,system-ui);color:var(--ink,#1d1b17);overflow:auto;padding:24px}
#team-gate .tg-card{width:min(420px,100%);background:var(--panel,#fff);border:1px solid var(--line,#e2e2e2);border-radius:12px;padding:28px 24px;box-shadow:0 12px 40px rgba(10,20,30,.12)}
#team-gate .tg-brand{display:flex;align-items:center;gap:10px;margin:0 0 4px;font-weight:700;font-size:17px}
#team-gate .tg-brand i{width:26px;height:26px;border-radius:6px;background:linear-gradient(#7a5a3a 0 30%,#c9b58a 30% 62%,#e6d28f 62%);border:1px solid rgba(0,0,0,.15)}
#team-gate .tg-team{margin:0 0 18px;color:var(--muted,#667);font-size:14px}
#team-gate h2{font-size:20px;margin:0 0 8px}
#team-gate p{margin:0 0 14px;line-height:1.5}
#team-gate .tg-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}
#team-gate .tg-foot{margin:18px 0 0;padding-top:14px;border-top:1px solid var(--line,#e2e2e2);font-size:13px;color:var(--muted,#667)}
#team-gate .firebaseui-container{box-shadow:none;max-width:none;margin:0;font-family:inherit}#team-gate .firebaseui-container *{font-family:inherit}
#team-gate .firebaseui-card-content,#team-gate .firebaseui-card-header,#team-gate .firebaseui-card-actions,#team-gate .firebaseui-card-footer{padding-left:0;padding-right:0}
#team-gate .mdl-button--raised.mdl-button--colored{background:var(--accent,#2f6fa3)}
#team-gate .firebaseui-textfield.mdl-textfield .firebaseui-label::after{background-color:var(--accent,#2f6fa3)}
#team-gate .firebaseui-link{color:var(--accent,#2f6fa3)}
.acct-av{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--accent,#2f6fa3);color:#fff;font-size:11px;font-weight:700;letter-spacing:.02em;flex:none}
.acct-av.lg{width:40px;height:40px;font-size:15px}
#acct-menu{position:fixed;z-index:9000;width:290px;background:var(--panel,#fff);border:1px solid var(--line,#ddd);border-radius:10px;box-shadow:0 14px 40px rgba(10,20,30,.2);padding:6px;font-size:14px}
#acct-menu .am-head{display:flex;gap:10px;align-items:center;padding:10px 10px 12px;border-bottom:1px solid var(--line,#e5e5e5);margin-bottom:6px}
#acct-menu .am-head b{display:block}
#acct-menu .am-head span{color:var(--muted,#667);font-size:13px;overflow-wrap:anywhere}
#acct-menu .am-head .acct-av{color:#fff;font-size:15px}
#acct-menu button{display:block;width:100%;text-align:left;border:0;background:none;padding:8px 10px;border-radius:6px;font:inherit;color:inherit;cursor:pointer}
#acct-menu button:hover,#acct-menu button:focus-visible{background:var(--panel-2,#f2f2f2)}
#acct-menu hr{border:0;border-top:1px solid var(--line,#e5e5e5);margin:6px 0}
.role-tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:999px;background:var(--panel-2,#eef1f4);color:var(--ink,#333);border:1px solid var(--line,#dde)}
.tm-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line,#ddd);margin:4px 0 12px}
.tm-tabs button{border:0;background:none;padding:8px 12px;font:inherit;cursor:pointer;border-bottom:2px solid transparent;color:var(--muted,#667)}
.tm-tabs button[aria-selected=true]{color:var(--ink,#111);border-bottom-color:var(--accent,#2f6fa3);font-weight:600}
.tm-table{width:100%;border-collapse:collapse;font-size:14px}
.tm-table td{padding:10px 6px;border-top:1px solid var(--line,#e5e5e5);vertical-align:middle}
.tm-table tr:first-child td{border-top:0}
.tm-who{display:flex;gap:10px;align-items:center}
.tm-who small{display:block;color:var(--muted,#667)}
.tm-invite{background:var(--panel-2,#f6f7f9);border:1px solid var(--line,#e2e2e2);border-radius:8px;padding:12px;margin:0 0 12px}
.tm-invite textarea{width:100%;font:13px/1.45 ui-monospace,Menlo,monospace}
.rev-dot{position:absolute;top:0;right:0;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#c2410c;color:#fff;font-size:10px;font-weight:700;line-height:16px;text-align:center}
#acct-btn{position:relative}
.rev-n{margin-left:6px;font-size:12px;padding:1px 7px;border-radius:999px;background:#c2410c;color:#fff}
.out-rev{margin:6px 0 0;padding:6px 8px;border-radius:6px;font-size:12.5px;line-height:1.4}.out-rev .btn.link{padding:0;font-size:12.5px}
.out-rev.ok{background:#e7f5ec;color:#1d5b34}.out-rev.ch{background:#fdecea;color:#8a1f12}.out-rev.wt{background:#eef3f8;color:#24486a}
.role-tag.rv-approved{background:#e7f5ec;color:#1d5b34;border-color:#b8dfc6}.role-tag.rv-changes{background:#fdecea;color:#8a1f12;border-color:#f1c0b9}.role-tag.rv-waiting{background:#fff4dc;color:#6b4a00;border-color:#ecd59b}
.rv-note{margin:8px 0;padding:8px 12px;border-left:3px solid var(--line,#ccc);background:var(--panel-2,#f6f7f9);white-space:pre-wrap}
.rv-pages{display:grid;gap:14px;max-height:min(46vh,560px);overflow:auto;padding:10px;background:#e9ebee;border-radius:8px}
.rv-pages figure{margin:0}.rv-pages img{width:100%;height:auto;display:block;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.15)}.rv-pages figcaption{font-size:12px;color:var(--muted,#667);margin-top:4px}
.rv-c{display:flex;gap:8px;padding:6px 0;border-top:1px solid var(--line,#eee)}.rv-c:first-child{border-top:0}
.pres-faces{display:inline-flex}.pres-faces .acct-av{border:2px solid var(--panel,#fff);margin-left:-7px}.pres-faces .acct-av:first-child{margin-left:0}
.pres-more{background:#8a96a0!important}
.pres-on{display:inline-flex;margin-left:6px;vertical-align:middle}.pres-on .acct-av{margin-left:-5px;border:1.5px solid var(--panel,#fff)}.pres-on .acct-av:first-child{margin-left:0}
.acct-av.sm{width:18px;height:18px;font-size:8.5px}
@media (max-width:1600px){body.team-on .titlebar>.tb[data-act="tut"] .lbl{display:none}}
@media (max-width:1600px){body.team-on .tb-find{width:160px}}
@media (max-width:1400px){body.team-on .tb-find{width:auto}body.team-on .tb-find span{display:none}}
#pres-bar{position:fixed;z-index:8000;bottom:calc(var(--status-h,26px) + 14px);left:50%;transform:translateX(-50%);display:flex;gap:12px;align-items:center;max-width:min(720px,92vw);padding:10px 14px;background:#fff8e6;color:#3d2e00;border:1px solid #e6cf8f;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);font-size:14px}`;
  const addStyle = () => { if (!document.getElementById('team-style')) { const s = document.createElement('style'); s.id = 'team-style'; s.textContent = STYLE; document.head.append(s); } };
  function gate(inner) {
    addStyle();
    let p = document.getElementById('team-gate');
    if (!p) { p = document.createElement('div'); p.id = 'team-gate'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-label', 'Sign in'); document.body.append(p); }
    const c = cfg();
    p.innerHTML = `<div class="tg-card"><p class="tg-brand"><i aria-hidden="true"></i>Borehole Field Log</p><p class="tg-team">${team?.name ? h(team.name) + ' · ' : ''}${c?.emulator ? 'local test server' : h(c?.projectId || '')}</p>${inner}</div>`;
    return p;
  }
  const ungate = () => document.getElementById('team-gate')?.remove();
  const localFoot = '<p class="tg-foot"><button class="btn link" data-tg="local" style="padding:0">Work on this computer only</button> turns team mode off.</p>';
  function wire(p, acts) {
    p._acts = acts;   // one set of listeners per screen; each redraw swaps in its own actions
    if (p.dataset.wired) return; p.dataset.wired = '1';
    p.addEventListener('click', e => { if (e.target.closest('a[href="#"]')) e.preventDefault(); }, true);
    p.addEventListener('submit', e => e.preventDefault(), true);   // FirebaseUI's forms are driven by its own buttons
    p.addEventListener('click', e => { const k = e.target.closest('[data-tg]')?.dataset.tg; if (k && p._acts?.[k]) p._acts[k](e); });
  }

  /* Firebase's own sign-in: FirebaseUI asks for the email, then signs in, or creates the account (name and password) */
  function signIn() {
    return new Promise(done => {
      const p = gate(`<div id="tg-fbui"></div>${localFoot}`);
      wire(p, { local: () => { setCfg(null); done(null); } });
      const ui = firebaseui.auth.AuthUI.getInstance() || new firebaseui.auth.AuthUI(auth);
      ui.start('#tg-fbui', {
        signInFlow: 'popup', credentialHelper: firebaseui.auth.CredentialHelper.NONE,
        signInOptions: [{ provider: firebase.auth.EmailAuthProvider.PROVIDER_ID, requireDisplayName: true, fullLabel: 'Sign in with email' }],
        callbacks: { signInSuccessWithAuthResult: r => { done(r.user); return false; } },
      });
    });
  }

  /* email verification: an invitation only works for an address the person has shown is theirs */
  function verify(user) {
    return new Promise(done => {
      const c = cfg(); let sent = false;
      const send = async () => { try { await user.sendEmailVerification(); sent = true; draw(); } catch (e) { draw(errText(e)); } };
      const draw = (err = '') => {
        const p = gate(`<h2>Verify your email</h2><p>You’ve been invited to this team. To join, confirm <b>${h(user.email)}</b> is yours: ${sent ? 'we sent a link to it. Open it, then come back here.' : 'send yourself a link and open it.'}</p>
          ${c.emulator && sent ? '<p class="note">Local test server: no email is sent. Use <b>Verify on the test server</b> instead.</p>' : ''}
          <p role="alert" style="color:#b3261e;min-height:1em">${h(err)}</p>
          <div class="tg-row">${sent ? '<button class="btn primary" data-tg="check">I’ve verified it</button><button class="btn" data-tg="send">Send again</button>' : '<button class="btn primary" data-tg="send">Send the link</button>'}
          ${c.emulator && sent ? '<button class="btn" data-tg="emu">Verify on the test server</button>' : ''}<button class="btn link" data-tg="out">Sign out</button></div>${localFoot}`);
        wire(p, {
          send, out: async () => { await auth.signOut(); done(false); }, local: () => { setCfg(null); done(null); },
          check: async () => { await user.reload(); if (auth.currentUser.emailVerified) { await auth.currentUser.getIdToken(true); done(true); } else draw('Not verified yet. Open the link in the email first.'); },
          emu: async () => { try { const r = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${c.projectId}/oobCodes`)).json();
            const code = (r.oobCodes || []).filter(x => x.email === user.email && x.requestType === 'VERIFY_EMAIL').pop(); if (!code) throw new Error('No link found');
            await fetch(code.oobLink); await user.reload(); await auth.currentUser.getIdToken(true); done(true); } catch (e) { draw(errText(e)); } },
        });
      };
      draw();
    });
  }

  /* the first person sets the team up and owns it */
  function setUp(user) {
    return new Promise(done => {
      const draw = (err = '') => {
        const p = gate(`<h2>Set up your team</h2><p>No one has set up this team yet. You’ll be its owner and first admin, and can invite people next.</p>
          <div class="fld"><label for="tg-tname">Team name</label><input id="tg-tname" style="width:100%" placeholder="e.g. Acme Geotechnical, Edmonton"></div>
          <p role="alert" style="color:#b3261e;min-height:1em">${h(err)}</p>
          <div class="tg-row"><button class="btn primary" data-tg="go">Create team</button><button class="btn link" data-tg="out">Sign out</button></div>${localFoot}`);
        p.querySelector('#tg-tname').focus();
        wire(p, {
          go: async () => { const name = p.querySelector('#tg-tname').value.trim(); if (!name) { draw('Give the team a name.'); return; }
            const now = new Date().toISOString(), b = fs.batch();
            b.set(fs.doc('team/info'), { owner: user.uid, name, created: now });
            b.set(fs.doc('members/' + user.uid), { role: 'admin', name: user.displayName || user.email, email: user.email.toLowerCase(), joined: now, lastSeen: now });
            try { await b.commit(); done(true); } catch (e) { draw(errText(e)); } },
          out: async () => { await auth.signOut(); done(false); }, local: () => { setCfg(null); done(null); },
        });
      };
      draw();
    });
  }

  function noAccess(user) {
    return new Promise(done => {
      const p = gate(`<h2>You don’t have access yet</h2><p>You’re signed in as <b>${h(user.email)}</b>, but this address hasn’t been invited to ${team?.name ? '<b>' + h(team.name) + '</b>' : 'this team'}.</p><p>Ask one of its admins to invite this address under <b>Manage team</b>, then try again.</p>
        <div class="tg-row"><button class="btn primary" data-tg="again">Try again</button><button class="btn" data-tg="out">Sign in with another account</button></div>${localFoot}`);
      wire(p, { again: () => done(true), out: async () => { await auth.signOut(); done(false); }, local: () => { setCfg(null); done(null); } });
    });
  }

  /* who you are on the team: a member already, set up the team, accept an invitation, or not invited */
  async function access(user) {
    const email = user.email.toLowerCase(), mref = fs.doc('members/' + user.uid);
    const info = await fs.doc('team/info').get(); team = info.exists ? info.data() : null;
    if (!team) { const r = await setUp(user); return r === true ? access(user) : { exit: r }; }
    let m = await mref.get(); if (m.exists) return { ...m.data(), uid: user.uid };
    const inv = await fs.doc('invites/' + email).get();
    if (!inv.exists) return { none: true };
    if (!user.emailVerified) { const v = await verify(user); if (v !== true) return { exit: v }; }
    const now = new Date().toISOString(), b = fs.batch();
    b.set(mref, { role: inv.data().role, name: user.displayName || email, email, joined: now, lastSeen: now });
    b.delete(fs.doc('invites/' + email));
    await b.commit();
    m = await mref.get(); return { ...m.data(), uid: user.uid, joinedNow: true };
  }

  /* called by the app as it starts: resolves to { db, user, me } once signed in with access, or null to work on this computer */
  async function connect() {
    const c = cfg(); if (!c) return null;
    addStyle();
    try {
      await sdk();
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(c.emulator
        ? { apiKey: 'demo-key', projectId: c.projectId || 'demo-bhlog', authDomain: 'localhost' }
        : { apiKey: c.apiKey, projectId: c.projectId, authDomain: c.projectId + '.firebaseapp.com' });
      auth = app.auth(); fs = app.firestore();
      if (c.emulator) { auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); fs.useEmulator('127.0.0.1', 8080); }
      try { await fs.enablePersistence({ synchronizeTabs: true }); } catch { /* another window has it, or not supported: works online only */ }
    } catch (e) {
      const p = gate(`<h2>Team mode couldn’t start</h2><p>${h(errText(e))}</p>${localFoot}`);
      wire(p, { local: () => { setCfg(null); location.reload(); } }); return new Promise(() => {});
    }
    for (;;) {
      let user = await new Promise(r => { const u = auth.onAuthStateChanged(x => { u(); r(x); }); });
      if (!user) { user = await signIn(); if (!user) { ungate(); return null; } }
      let a;
      try { a = await access(user); }
      catch (e) { const p = gate(`<h2>Couldn’t open the team</h2><p>${h(errText(e))}</p><div class="tg-row"><button class="btn primary" data-tg="again">Try again</button><button class="btn" data-tg="out">Sign out</button></div>${localFoot}`);
        const k = await new Promise(r => wire(p, { again: () => r('again'), out: () => r('out'), local: () => r('local') }));
        if (k === 'out') await auth.signOut(); if (k === 'local') { setCfg(null); ungate(); return null; } continue; }
      if (a.exit === null) { ungate(); return null; } if (a.exit === false) continue;
      if (a.none) { const k = await noAccess(user); if (k === null) { ungate(); return null; } continue; }
      me = { ...a, uid: user.uid, email: user.email, name: a.name || user.displayName || user.email, owner: team.owner === user.uid };
      ungate();
      fs.doc('members/' + me.uid).update({ lastSeen: new Date().toISOString() }).catch(() => {});
      // a change of role, or being removed from the team, takes effect at once: the app reopens with the new access
      const mine = fs.doc('members/' + me.uid);
      mine.onSnapshot(async d => {   // only what the server confirms: a change the rules refuse never reopens the app
        if (d.metadata.hasPendingWrites || (d.exists && d.data().role === me.role)) return;
        try { await fs.waitForPendingWrites(); const s = await mine.get({ source: 'server' }); if (s.exists && s.data().role === me.role) return; } catch { return; }   // a refused change of our own is settled first
        location.reload();
      }, () => location.reload());
      setTimeout(() => { showAccount(); presence(); notices(); reviews(); if (a.joinedNow) toast(`Welcome to ${team.name}. You joined as ${ROLES[me.role]}.`); }, 0);
      return { db: fs, me, user: { can: p => p === 'data.write' ? ['admin', 'logger'].includes(me.role) : true } };
    }
  }

  /* ---------- the account button and its menu (top right) ---------- */
  function showAccount() {
    const b = document.getElementById('acct-btn'); if (!b || !me) return;
    document.body.classList.add('team-on');   // the toolbar makes room for the faces and your account
    b.hidden = false; b.innerHTML = `<span class="acct-av" aria-hidden="true">${h(initials(me.name))}</span>`;
    b.title = `${me.name} · ${ROLES[me.role]} · ${team?.name || ''}`; b.setAttribute('aria-label', `Account: ${me.name}`);
    b.setAttribute('aria-haspopup', 'menu'); b.onclick = e => { e.stopPropagation(); menu(b); };
  }
  function menu(anchor) {
    let m = document.getElementById('acct-menu'); if (m) { m.remove(); return; }
    m = document.createElement('div'); m.id = 'acct-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = `<div class="am-head"><span class="acct-av lg" aria-hidden="true">${h(initials(me.name))}</span><div><b>${h(me.name)}</b><span>${h(me.email)}</span><div style="margin-top:4px"><span class="role-tag">${me.owner ? 'Owner' : ROLES[me.role]}</span> <span>${h(team?.name || '')}</span></div></div></div>
      <button role="menuitem" data-am="reviews">Reviews${waitingForMe().length ? ` <span class="rev-n">${waitingForMe().length} waiting</span>` : ''}</button>
      <button role="menuitem" data-am="team">${me.role === 'admin' ? 'Manage team…' : 'Team members…'}</button>
      ${['admin', 'logger'].includes(me.role) ? '<button role="menuitem" data-am="copy">Copy this computer’s boreholes to the team…</button>' : ''}
      <button role="menuitem" data-am="reset">Change password…</button><hr>
      <button role="menuitem" data-am="out">Sign out</button>
      <button role="menuitem" data-am="local">Work on this computer only</button>`;
    document.body.append(m);
    const r = anchor.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - 298, r.right - 290)) + 'px';
    const close = () => { m.remove(); removeEventListener('click', away, true); removeEventListener('keydown', esc, true); };
    const away = e => { if (!m.contains(e.target)) close(); }, esc = e => { if (e.key === 'Escape') { close(); anchor.focus(); } };
    addEventListener('click', away, true); addEventListener('keydown', esc, true);
    m.querySelector('button').focus();
    m.addEventListener('click', async e => {
      const k = e.target.closest('[data-am]')?.dataset.am; if (!k) return; close();
      if (k === 'team') manage();
      if (k === 'reviews') reviewsList();
      if (k === 'copy') copyLocal();
      if (k === 'reset') { try { await auth.sendPasswordResetEmail(me.email); toast(cfg().emulator ? 'Local test server: the reset link is in the test server’s log, not emailed.' : `We sent a link to ${me.email} to change your password.`); } catch (err) { toast(errText(err)); } }
      if (k === 'out') { await auth.signOut(); location.reload(); }
      if (k === 'local') { setCfg(null); location.reload(); }
    });
  }


  /* ---------- who's where, live ----------
     Each signed-in person keeps one small presence/{uid} record: the borehole they have selected and the page they're on,
     written when that changes (at most every 5 s) and every 2 minutes while the app is open, and deleted when it closes.
     Anyone not seen for 5 minutes is treated as gone (a computer that sleeps or loses its connection can't say goodbye). */
  const BEAT = 120000, STALE = 300000, MIN_GAP = 5000, HUES = ['#2f6fa3', '#a0522d', '#2e7d4f', '#7b4fa0', '#b5651d', '#3d7a8a', '#9c3d54'];
  const hue = uid => HUES[[...uid].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length];
  const av = (p, cls = '') => `<span class="acct-av ${cls}" style="background:${hue(p.uid)}" aria-hidden="true">${h(initials(p.name))}</span>`;
  const pageName = k => ({ edit: 'Logging', log: 'Full log', report: 'PDF preview', reports: 'Outputs' })[k] || (typeof RAIL_PAGES !== 'undefined' && RAIL_PAGES.find(r => r[0] === k)?.[1]) || 'In the app';
  let others = [], dismissed = '';
  const bhName = id => { try { return S.bh.get(id)?.name || 'a borehole'; } catch { return 'a borehole'; } };
  const onBh = () => { try { return BH_TABS.includes(S.tab) || S.tab === 'edit'; } catch { return false; } };
  function presence() {
    const ref = fs.doc('presence/' + me.uid); let sent = '', sentAt = 0;
    const now = () => ({ bh: (typeof S !== 'undefined' && S.sel) || null, page: (typeof S !== 'undefined' && S.tab) || null });
    const beat = force => { const w = now(), k = JSON.stringify(w), t = Date.now();
      if (!force && (k === sent || t - sentAt < MIN_GAP)) return; sent = k; sentAt = t;
      ref.set({ name: me.name, ...w, at: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {}); };
    beat(true); setInterval(() => beat(false), 1500); setInterval(() => beat(true), BEAT);
    addEventListener('pagehide', () => { ref.delete().catch(() => {}); });
    // the desktop app lets the page finish saving before the window closes: say goodbye then too, so others see it at once
    const flush0 = window.flushSaves; window.flushSaves = async () => { await Promise.race([ref.delete().catch(() => {}), new Promise(r => setTimeout(r, 1500))]); return flush0 ? flush0() : 'saved'; };
    fs.collection('presence').onSnapshot(snap => { others = snap.docs.filter(d => d.id !== me.uid).map(d => ({ uid: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); draw(); }, () => {});
    setInterval(draw, 30000);
    const list = document.getElementById('list'); if (list) new MutationObserver(badges).observe(list, { childList: true });
    let lastSel = ''; setInterval(() => { const k = (S.sel || '') + '|' + S.tab; if (k !== lastSel) { lastSel = k; banner(); } }, 700);
  }
  const live = () => others.filter(p => p.at && Date.now() - p.at.toMillis() < STALE);
  function draw() { stack(); badges(); banner(); }
  /* faces of the people online, beside your own */
  function stack() {
    const acct = document.getElementById('acct-btn'); if (!acct) return;
    let el = document.getElementById('pres-stack');
    if (!el) { el = document.createElement('button'); el.type = 'button'; el.id = 'pres-stack'; el.className = 'tb'; el.onclick = e => { e.stopPropagation(); whoMenu(el); }; acct.before(el); }
    const ps = live(); el.hidden = !ps.length;
    el.innerHTML = `<span class="pres-faces">${ps.slice(0, 3).map(p => av(p)).join('')}${ps.length > 3 ? `<span class="acct-av pres-more" aria-hidden="true">+${ps.length - 3}</span>` : ''}</span>`;
    el.title = 'Online now: ' + ps.map(p => p.name).join(', '); el.setAttribute('aria-label', `${ps.length} other ${ps.length === 1 ? 'person' : 'people'} online: ${ps.map(p => p.name).join(', ')}`);
  }
  function whoMenu(anchor) {
    let m = document.getElementById('acct-menu'); if (m) { m.remove(); return; }
    m = document.createElement('div'); m.id = 'acct-menu'; m.setAttribute('role', 'menu');
    const ps = live();
    m.innerHTML = `<div class="am-head" style="padding-bottom:8px"><b>Online now</b></div>${ps.map(p => `<button role="menuitem" data-go="${h(p.bh || '')}" ${p.bh && S.bh.has(p.bh) ? '' : 'disabled'}><span style="display:flex;gap:10px;align-items:center">${av(p)}<span><b>${h(p.name)}</b><br><span class="note">${h(pageName(p.page))}${p.bh && S.bh.has(p.bh) ? ' · ' + h(bhName(p.bh)) : ''}</span></span></span></button>`).join('')}`;
    document.body.append(m);
    const r = anchor.getBoundingClientRect(); m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - 298, r.right - 290)) + 'px';
    const close = () => { m.remove(); removeEventListener('click', away, true); removeEventListener('keydown', esc, true); };
    const away = e => { if (!m.contains(e.target)) close(); }, esc = e => { if (e.key === 'Escape') { close(); anchor.focus(); } };
    addEventListener('click', away, true); addEventListener('keydown', esc, true);
    m.addEventListener('click', e => { const id = e.target.closest('[data-go]')?.dataset.go; if (!id) return; close(); document.querySelector(`#list [data-pick="${CSS.escape(id)}"]`)?.click(); });
  }
  /* small faces on the boreholes others have open */
  function badges() {
    const by = new Map(); for (const p of live()) if (p.bh) by.set(p.bh, [...(by.get(p.bh) || []), p]);
    document.querySelectorAll('#list .bl-row').forEach(row => {
      const ps = by.get(row.dataset.pick) || [], key = ps.map(p => p.uid).join(','); let b = row.querySelector('.pres-on');
      if ((b?.dataset.k || '') === key) return;
      if (!ps.length) { b?.remove(); return; }
      if (!b) { b = document.createElement('span'); b.className = 'pres-on'; row.querySelector('.nm')?.append(b); }   // inside the name: the row is a grid
      b.dataset.k = key; b.innerHTML = ps.slice(0, 3).map(p => av(p, 'sm')).join(''); b.title = ps.map(p => `${p.name}: ${pageName(p.page)}`).join('\n');
    });
  }
  /* a note when someone else is in the borehole you're working on: saves are per borehole, so the last one wins */
  function banner() {
    let el = document.getElementById('pres-bar');
    const sel = S.sel, ps = onBh() && sel ? live().filter(p => p.bh === sel && (BH_TABS.includes(p.page) || p.page === 'edit')) : [];
    const key = sel + ':' + ps.map(p => p.uid).join(',');
    if (!ps.length || dismissed === key) { el?.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'pres-bar'; el.setAttribute('role', 'status'); document.body.append(el); }
    if (el.dataset.k === key) return; el.dataset.k = key;
    const names = ps.map(p => p.name), who = names.length === 1 ? names[0] + ' is' : names.slice(0, -1).join(', ') + ' and ' + names.at(-1) + ' are';
    el.innerHTML = `<span class="pres-faces">${ps.slice(0, 3).map(p => av(p)).join('')}</span><span><b>${h(who)} also in ${h(bhName(sel))}.</b> If you both edit it, the last save wins. Agree who’s typing.</span><button type="button" class="btn link" aria-label="Dismiss">OK</button>`;
    el.querySelector('button').onclick = () => { dismissed = key; el.remove(); };
  }

  /* a short note when a teammate changes a borehole, and saved outputs re-check whether they're out of date.
     The same query as the app's own listener, which the Firebase SDK shares, so it costs no extra reads. */
  function notices() {
    let first = true; const seen = new Map();
    fs.collection('boreholes').onSnapshot(snap => {
      if (first) { first = false; return; }
      const msgs = [];
      for (const ch of snap.docChanges()) {
        if (ch.type === 'removed' || ch.doc.metadata.hasPendingWrites) continue;
        const d = ch.doc.data(), by = d.updatedBy; if (!by || by === me.name) continue;
        if (Date.now() - (seen.get(ch.doc.id) || 0) < 60000) continue; seen.set(ch.doc.id, Date.now());
        msgs.push(`${by} ${ch.type === 'added' ? 'added' : 'updated'} ${d.name || 'a borehole'}`);
      }
      if (msgs.length) toast(msgs[0] + (msgs.length > 1 ? ` and ${msgs.length - 1} more.` : '.'));
      try { if (S.tab === 'compose') fillOutputs(); } catch { /* not on the outputs page */ }
    }, () => {});
  }


  /* ---------- outputs sent for review ----------
     reviews/{id}: who sent it to whom, the note, the output's name and what it was made from; its pages as pictures in
     reviews/{id}/pages (one record each, so a long log set fits), and the thread in reviews/{id}/comments. The output itself
     stays on the sender's computer; the decision comes back to its card. */
  const REV_STATUS = { waiting: 'Waiting for review', approved: 'Approved', changes: 'Changes asked for' };
  let revMine = [], revSent = [];
  const fmtWhen = iso => iso ? new Date(iso).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  function reviews() {
    let firstSent = true;
    fs.collection('reviews').where('to.uid', '==', me.uid).onSnapshot(sn => { revMine = sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.ready); badge(); }, () => {});
    fs.collection('reviews').where('from.uid', '==', me.uid).onSnapshot(sn => {
      if (!firstSent) for (const ch of sn.docChanges()) { const r = ch.doc.data(); if (ch.type === 'modified' && r.status !== 'waiting' && r.decidedBy) toast(`${r.decidedBy.name} ${r.status === 'approved' ? 'approved' : 'asked for changes to'} ${r.name}.`); }
      firstSent = false; revSent = sn.docs.map(d => ({ id: d.id, ...d.data() })); try { if (S.tab === 'compose') fillOutputs(); } catch {}
    }, () => {});
  }
  const waitingForMe = () => revMine.filter(r => r.status === 'waiting');
  function badge() {
    const b = document.getElementById('acct-btn'); if (!b) return; let d = b.querySelector('.rev-dot'); const n = waitingForMe().length;
    if (!n) { d?.remove(); return; } if (!d) { d = document.createElement('span'); d.className = 'rev-dot'; b.append(d); }
    d.textContent = n; b.title = `${me.name} · ${n} output${n === 1 ? '' : 's'} waiting for your review`;
  }
  /* an output's frozen pages as pictures: sharp enough to check a log or a map, small enough for one record each */
  async function pagePic(q) {
    if (!q.svg) return null;
    const url = URL.createObjectURL(new Blob([q.svg], { type: 'image/svg+xml' }));
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('page could not be drawn')); i.src = url; });
      const W = 1800, k = W / (img.naturalWidth || q.W || W), c = document.createElement('canvas'); c.width = W; c.height = Math.round((img.naturalHeight || q.H || W * 1.29) * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      for (const qual of [.85, .75, .6, .45]) { const d = c.toDataURL('image/jpeg', qual); if (d.length < 950000) return d; }
      return null;
    } finally { URL.revokeObjectURL(url); }
  }
  async function sendForReview(r) {
    if (!['admin', 'logger'].includes(me.role)) { toast('Viewers can’t send outputs for review.'); return; }
    const people = (await fs.collection('members').get()).docs.map(d => ({ uid: d.id, ...d.data() })).filter(m => m.uid !== me.uid).sort((a, b) => (a.role === 'admin' ? -1 : 0) - (b.role === 'admin' ? -1 : 0) || a.name.localeCompare(b.name));
    if (!people.length) { toast('Invite someone to the team first: there’s no one else to review it.'); return; }
    const pics = r.pages.filter(q => q.svg).length, skipped = r.pages.length - pics;
    dialog('Send for review', `<p style="margin-top:0"><b>${h(r.name)}</b> · ${r.pages.length} page${r.pages.length === 1 ? '' : 's'}</p>
      <div class="fields"><div class="fld"><label for="rv-to">Reviewer</label><select id="rv-to">${people.map(m => `<option value="${h(m.uid)}">${h(m.name)} (${ROLES[m.role]})</option>`).join('')}</select></div>
      <div class="fld wide"><label for="rv-note">Note for the reviewer</label><textarea id="rv-note" rows="3" placeholder="e.g. Section A–A′ for the Phase II report. BH-4 water level is from the second round."></textarea></div></div>
      <p class="note">The reviewer sees the pages as pictures; your output stays on this computer.${skipped ? ` ${skipped} imported PDF page${skipped === 1 ? '' : 's'} can’t be shown and are left out.` : ''}</p><p class="note" id="rv-prog" role="status"></p>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn primary" id="rv-go">Send</button>`);
    document.getElementById('rv-go').onclick = async ev => {
      const btn = ev.target, prog = document.getElementById('rv-prog'), to = people.find(m => m.uid === document.getElementById('rv-to').value), note = document.getElementById('rv-note').value.trim();
      btn.disabled = true; let ref = null;
      try {
        const basis = r.basis?.bh ? r.basis : outBasis();
        ref = await fs.collection('reviews').add({ name: r.name, project: curProj() || '', outputId: r.id, from: { uid: me.uid, name: me.name }, to: { uid: to.uid, name: to.name }, note, status: 'waiting', ready: false, sentAt: new Date().toISOString(), basis, pageCount: pics });
        let i = 0; for (const q of r.pages) { if (!q.svg) continue; prog.textContent = `Preparing page ${i + 1} of ${pics}…`; const img = await pagePic(q); await ref.collection('pages').doc(String(i).padStart(3, '0')).set({ n: i, img: img || null }); i++; }
        await ref.update({ ready: true }); closeOverlay(); toast(`Sent ${r.name} to ${to.name} for review.`);
      } catch (e) { btn.disabled = false; prog.textContent = 'Couldn’t send it: ' + errText(e); if (ref) ref.delete().catch(() => {}); }
    };
  }
  /* the newest review of an output this person sent, for its card */
  function outReview(outId) {
    const r = revSent.filter(x => x.outputId === outId && x.ready).sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''))[0]; if (!r) return '';
    const cls = r.status === 'approved' ? 'ok' : r.status === 'changes' ? 'ch' : 'wt';
    const who = r.status === 'waiting' ? `sent to ${r.to.name}, ${fmtWhen(r.sentAt)}` : `${r.decidedBy?.name}, ${fmtWhen(r.decidedAt)}`;
    return `<p class="out-rev ${cls}"><b>${REV_STATUS[r.status]}</b> · ${h(who)}${r.decision ? `: “${h(r.decision)}”` : ''} <button class="btn link" data-team-review="${h(r.id)}">Open</button></p>`;
  }
  document.addEventListener('click', e => { const id = e.target.closest?.('[data-team-review]')?.dataset.teamReview; if (id) openReview(id); });
  function reviewsList(tab = 'mine') {
    const rows = (tab === 'mine' ? revMine : revSent.filter(r => r.ready)).sort((a, b) => (a.status === 'waiting' ? -1 : 0) - (b.status === 'waiting' ? -1 : 0) || (b.sentAt || '').localeCompare(a.sentAt || ''));
    dialog('Reviews', `<div class="tm-tabs" role="tablist"><button role="tab" data-rvtab="mine" aria-selected="${tab === 'mine'}">For me${waitingForMe().length ? ` (${waitingForMe().length})` : ''}</button><button role="tab" data-rvtab="sent" aria-selected="${tab === 'sent'}">Sent by me</button></div>
      ${rows.length ? `<table class="tm-table"><tbody>${rows.map(r => `<tr><td><b>${h(r.name)}</b><small style="display:block" class="note">${tab === 'mine' ? 'From ' + h(r.from.name) : 'To ' + h(r.to.name)} · ${h(fmtWhen(r.sentAt))}${r.project ? ' · ' + h(r.project) : ''}</small></td>
        <td style="text-align:right"><span class="role-tag rv-${r.status}">${REV_STATUS[r.status]}</span></td><td style="text-align:right;width:1%"><button class="btn${tab === 'mine' && r.status === 'waiting' ? ' primary' : ''}" data-team-review="${h(r.id)}">Open</button></td></tr>`).join('')}</tbody></table>`
        : `<p class="note">${tab === 'mine' ? 'Nothing has been sent to you for review.' : 'You haven’t sent anything for review. Send an output from its card on the Outputs page.'}</p>`}`,
      `<button class="btn primary" data-act="close">Done</button>`);
    document.querySelectorAll('[data-rvtab]').forEach(b => b.onclick = () => reviewsList(b.dataset.rvtab));
  }
  async function openReview(id) {
    const ref = fs.doc('reviews/' + id); let r = await ref.get(); if (!r.exists) { toast('That review is no longer there.'); return; } r = { id, ...r.data() };
    const pages = (await ref.collection('pages').orderBy('n').get()).docs.map(d => d.data());
    const changed = Object.entries(r.basis?.bh || {}).filter(([bid, at]) => S.bh.has(bid) && (S.bh.get(bid).updated || '') !== at).map(([bid]) => S.bh.get(bid));
    const mayDecide = r.status === 'waiting' && (r.to.uid === me.uid || me.role === 'admin');
    dialog(h(r.name), `<div class="rv">
      <p style="margin-top:0">From <b>${h(r.from.name)}</b> to <b>${h(r.to.name)}</b> · ${h(fmtWhen(r.sentAt))}${r.project ? ' · ' + h(r.project) : ''} · <span class="role-tag rv-${r.status}">${REV_STATUS[r.status]}</span></p>
      ${r.note ? `<blockquote class="rv-note">${h(r.note)}</blockquote>` : ''}
      ${r.status !== 'waiting' ? `<p class="out-rev ${r.status === 'approved' ? 'ok' : 'ch'}"><b>${REV_STATUS[r.status]}</b> by ${h(r.decidedBy.name)}, ${h(fmtWhen(r.decidedAt))}${r.decision ? `: “${h(r.decision)}”` : ''}</p>` : ''}
      ${changed.length ? `<p class="out-stale"><b>The logs changed after this was sent:</b> ${changed.slice(0, 4).map(b => h(b.name) + (b.updatedBy ? ' (' + h(b.updatedBy) + ')' : '')).join(', ')}${changed.length > 4 ? ` and ${changed.length - 4} more` : ''}. These pages may not match the logs now.</p>` : ''}
      <div class="rv-pages">${pages.map((p, i) => p.img ? `<figure><img src="${p.img}" alt="Page ${i + 1} of ${h(r.name)}"><figcaption>Page ${i + 1} of ${pages.length}</figcaption></figure>` : `<p class="note">Page ${i + 1} was too large to show.</p>`).join('') || '<p class="note">No pages.</p>'}</div>
      <h4 style="margin:16px 0 6px">Comments</h4><div id="rv-thread"><p class="note">Loading…</p></div>
      <div class="fld" style="margin-top:8px"><label for="rv-c">${mayDecide ? 'Comment, or what needs changing' : 'Add a comment'}</label><textarea id="rv-c" rows="2"></textarea></div>
      <div style="display:flex;gap:8px;margin-top:6px"><button class="btn" id="rv-say">Comment</button></div></div>`,
      `${mayDecide ? '<button class="btn" id="rv-back">Send back with changes</button><button class="btn primary" id="rv-ok">Approve</button>' : ''}${r.from.uid === me.uid || me.role === 'admin' ? '<button class="btn link" id="rv-del" style="margin-right:auto">Delete review</button>' : ''}<button class="btn" data-act="close">Close</button>`);
    const dlg = document.querySelector('#overlay .dialog'); if (dlg) dlg.style.width = 'min(980px, 100%)';
    const thread = document.getElementById('rv-thread');
    const stop = ref.collection('comments').orderBy('at').onSnapshot(sn => { if (!document.body.contains(thread)) { stop(); return; }
      thread.innerHTML = sn.docs.map(d => d.data()).map(c => `<div class="rv-c"><span class="acct-av sm" style="background:${hue(c.uid)}" aria-hidden="true">${h(initials(c.name))}</span><div><b>${h(c.name)}</b> <span class="note">${h(fmtWhen(c.at))}</span><div>${h(c.text)}</div></div></div>`).join('') || '<p class="note">No comments yet.</p>'; }, () => {});
    const say = async text => ref.collection('comments').add({ uid: me.uid, name: me.name, at: new Date().toISOString(), text });
    document.getElementById('rv-say').onclick = async () => { const t = document.getElementById('rv-c'); if (!t.value.trim()) return; try { await say(t.value.trim()); t.value = ''; } catch (e) { toast(errText(e)); } };
    const decide = async status => { const t = document.getElementById('rv-c'), text = t.value.trim();
      if (status === 'changes' && !text) { t.focus(); toast('Say what needs changing.'); return; }
      try { await ref.update({ status, decidedAt: new Date().toISOString(), decidedBy: { uid: me.uid, name: me.name }, decision: text });
        if (text) await say(text).catch(() => {}); closeOverlay(); toast(status === 'approved' ? `Approved ${r.name}.` : `Sent ${r.name} back to ${r.from.name}.`); } catch (e) { toast(errText(e)); } };
    document.getElementById('rv-ok')?.addEventListener('click', () => decide('approved'));
    document.getElementById('rv-back')?.addEventListener('click', () => decide('changes'));
    document.getElementById('rv-del')?.addEventListener('click', async () => { if (!confirm(`Delete the review of ${r.name}? Its pages and comments go too.`)) return;
      try { const b = fs.batch(); for (const d of (await ref.collection('pages').get()).docs) b.delete(d.ref); for (const d of (await ref.collection('comments').get()).docs) b.delete(d.ref); await b.commit(); await ref.delete(); closeOverlay(); toast('Review deleted.'); } catch (e) { toast(errText(e)); } });
  }

  /* ---------- Manage team: members and invitations ---------- */
  function manage(tab = 'members') {
    const admin = me.role === 'admin', c = cfg();
    let members = [], invites = [], inviting = false, lastInvite = '';
    dialog(admin ? 'Manage team' : 'Team members', `<div id="tm"></div>`, `<button class="btn primary" data-act="close">Done</button>`);
    const root = document.getElementById('tm'); root.closest('.dialog').style.width = 'min(720px, 100%)';
    const roleSel = (v, attrs) => `<select ${attrs}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''} title="${ROLE_HELP[k]}">${l}</option>`).join('')}</select>`;
    const draw = () => {
      const rows = [...members].sort((a, b) => (b.uid === team.owner) - (a.uid === team.owner) || a.name.localeCompare(b.name));
      root.innerHTML = `<p style="margin:0 0 6px"><b>${h(team.name)}</b> <span class="note">· ${members.length} member${members.length === 1 ? '' : 's'}</span></p>
        <div class="tm-tabs" role="tablist"><button role="tab" data-tab="members" aria-selected="${tab === 'members'}">Members</button>${admin ? `<button role="tab" data-tab="invites" aria-selected="${tab === 'invites'}">Invitations${invites.length ? ` (${invites.length})` : ''}</button>` : ''}
        ${admin ? '<span style="flex:1"></span><button class="btn primary" data-tm="invite" style="margin-bottom:6px">Invite people</button>' : ''}</div>
        ${inviting ? `<div class="tm-invite"><div class="fields" style="grid-template-columns:1fr auto;align-items:end"><div class="fld"><label for="tm-emails">Email addresses</label><input id="tm-emails" placeholder="name@company.com, another@company.com" autocomplete="off"></div>
          <div class="fld"><label for="tm-role">Role</label>${roleSel('logger', 'id="tm-role"')}</div></div>
          <p class="note" style="margin:6px 0 10px">Logger: logs and edits boreholes. Viewer: reads only. Admin: also manages the team. They join when they sign in with that address and verify it.</p>
          <div style="display:flex;gap:8px"><button class="btn primary" data-tm="send">Invite</button><button class="btn" data-tm="cancel">Cancel</button></div></div>` : ''}
        ${lastInvite ? `<div class="tm-invite"><p style="margin:0 0 6px"><b>Invitation saved.</b> Send them this message (Firebase’s free plan doesn’t email invitations):</p><textarea id="tm-msg" rows="6" readonly>${h(lastInvite)}</textarea><div style="margin-top:6px"><button class="btn" data-tm="copy">Copy message</button> <button class="btn link" data-tm="dismiss">Dismiss</button></div></div>` : ''}
        ${tab === 'members' ? `<table class="tm-table"><tbody>${rows.map(m => {
          const own = m.uid === team.owner, self = m.uid === me.uid;
          return `<tr><td><div class="tm-who"><span class="acct-av" aria-hidden="true">${h(initials(m.name))}</span><div><b>${h(m.name)}</b>${self ? ' <span class="note">(you)</span>' : ''}<small>${h(m.email)}</small></div></div></td>
            <td class="note">Joined ${day(m.joined)}${m.lastSeen ? `<br>Last active ${day(m.lastSeen)}` : ''}</td>
            <td style="text-align:right">${own ? '<span class="role-tag">Owner</span>' : admin && !self ? roleSel(m.role, `data-role="${h(m.uid)}" aria-label="Role for ${h(m.name)}"`) : `<span class="role-tag">${ROLES[m.role]}</span>`}</td>
            <td style="text-align:right;width:1%">${admin && !own && !self ? `<button class="btn link" data-remove="${h(m.uid)}">Remove</button>` : self && !own ? '<button class="btn link" data-tm="leave">Leave</button>' : ''}</td></tr>`; }).join('')}</tbody></table>`
        : `${invites.length ? `<table class="tm-table"><tbody>${invites.map(i => `<tr><td><div class="tm-who"><span class="acct-av" style="background:#8a96a0" aria-hidden="true">@</span><div><b>${h(i.email)}</b><small>Invited by ${h(i.invitedBy || '')} · ${day(i.at)}</small></div></div></td>
            <td style="text-align:right"><span class="role-tag">${ROLES[i.role]}</span></td><td style="text-align:right;width:1%"><button class="btn link" data-revoke="${h(i.email)}">Revoke</button></td></tr>`).join('')}</tbody></table>`
          : '<p class="note">No invitations waiting. Everyone you invited has joined.</p>'}`}
        ${admin ? `<p class="note" style="margin-top:14px">Accounts themselves (passwords, disabling an account, sign-in history) are in the <b>Firebase console › Authentication</b>${c.emulator ? ', or for the local test server at 127.0.0.1:4000' : ''}.</p>` : ''}`;
      root.querySelector('#tm-emails')?.focus();
    };
    root.addEventListener('click', async e => {
      const t = e.target, tb = t.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; draw(); return; }
      const k = t.closest('[data-tm]')?.dataset.tm;
      if (k === 'invite') { inviting = true; lastInvite = ''; draw(); }
      if (k === 'cancel') { inviting = false; draw(); }
      if (k === 'dismiss') { lastInvite = ''; draw(); }
      if (k === 'copy') { try { await navigator.clipboard.writeText(lastInvite); toast('Copied.'); } catch { root.querySelector('#tm-msg').select(); document.execCommand('copy'); toast('Copied.'); } }
      if (k === 'send') {
        const emails = [...new Set(root.querySelector('#tm-emails').value.toLowerCase().split(/[\s,;]+/).filter(Boolean))], role = root.querySelector('#tm-role').value;
        const bad = emails.filter(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)); if (!emails.length || bad.length) { toast(bad.length ? `Check ${bad.join(', ')}.` : 'Type at least one email address.'); return; }
        const already = emails.filter(x => members.some(m => m.email === x)); if (already.length) { toast(`Already on the team: ${already.join(', ')}.`); return; }
        try { const b = fs.batch(), now = new Date().toISOString(); for (const x of emails) b.set(fs.doc('invites/' + x), { email: x, role, invitedBy: me.name, at: now }); await b.commit(); }
        catch (err) { toast(errText(err)); return; }
        inviting = false; tab = 'invites';
        lastInvite = `You've been invited to ${team.name} on Borehole Field Log as ${ROLES[role]}.\n\n1. Download the app: ${DOWNLOAD}\n2. Open Tools › Team…, choose ${c.emulator ? '"Local test server"' : `"A Firebase project" and enter project ID ${c.projectId} and web API key ${c.apiKey}`}.\n3. Sign in with this email address (${emails.length === 1 ? emails[0] : 'the one this was sent to'}) and verify it when asked.`;
        draw();
      }
      if (k === 'leave') { if (!confirm(`Leave ${team.name}? You’ll need a new invitation to come back.`)) return; try { await fs.doc('members/' + me.uid).delete(); } catch (err) { toast(errText(err)); } }
      const rm = t.closest('[data-remove]')?.dataset.remove;
      if (rm) { const m = members.find(x => x.uid === rm); if (!confirm(`Remove ${m.name} from ${team.name}? They lose access at once. Their account stays in Firebase; you can invite them again.`)) return;
        try { await fs.doc('members/' + rm).delete(); fs.doc('presence/' + rm).delete().catch(() => {}); toast(`Removed ${m.name}.`); } catch (err) { toast(errText(err)); } }
      const rv = t.closest('[data-revoke]')?.dataset.revoke;
      if (rv) { try { await fs.doc('invites/' + rv).delete(); toast('Invitation revoked.'); } catch (err) { toast(errText(err)); } }
    });
    root.addEventListener('change', async e => {
      const uid = e.target.dataset?.role; if (!uid) return; const m = members.find(x => x.uid === uid);
      try { await fs.doc('members/' + uid).update({ role: e.target.value }); toast(`${m.name} is now ${ROLES[e.target.value]}.`); } catch (err) { toast(errText(err)); e.target.value = m.role; }
    });
    root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tm-emails') root.querySelector('[data-tm="send"]').click(); });
    const stops = [fs.collection('members').onSnapshot(s => { if (!document.body.contains(root)) return stops.forEach(f => f()); members = s.docs.map(d => ({ uid: d.id, ...d.data() })); if (!root.querySelector('#tm-emails:focus')) draw(); }, err => { root.innerHTML = `<p class="note">${h(errText(err))}</p>`; })];
    if (admin) stops.push(fs.collection('invites').onSnapshot(s => { if (!document.body.contains(root)) return stops.forEach(f => f()); invites = s.docs.map(d => d.data()).sort((a, b) => (b.at || '').localeCompare(a.at || '')); if (!root.querySelector('#tm-emails:focus')) draw(); }, () => {}));
    draw();
  }

  /* boreholes saved on this computer before team mode: copy them up (same ID replaces) */
  async function copyLocal() {
    let local = []; try { local = JSON.parse(await dataGet('bhlog.local') || '[]'); } catch {}
    if (!local.length) { toast('There are no boreholes saved on this computer.'); return; }
    if (!confirm(`Copy ${local.length} borehole${local.length === 1 ? '' : 's'} saved on this computer to ${team.name}? Any with the same ID already in the team are replaced.`)) return;
    try { for (let i = 0; i < local.length; i += 400) { const b = fs.batch(); for (const x of local.slice(i, i + 400)) { const { id, ...body } = toDb(x); b.set(fs.doc('boreholes/' + id), body); } await b.commit(); }
      toast(`Copied ${local.length} borehole${local.length === 1 ? '' : 's'} to the team.`); }
    catch (err) { toast('Couldn’t copy: ' + errText(err)); }
  }

  /* Tools › Team… : turn team mode on, or open the team when signed in */
  function open() {
    if (me) { manage(); return; }
    const c = cfg();
    dialog('Team', `<p style="margin-top:0">Work on the same boreholes as your team: everyone signs in, and logs update live for everyone. Photos stay on each computer. This is a trial.</p>
      <div class="fld"><label><input type="radio" name="tm-k" value="emu" ${!c || c.emulator ? 'checked' : ''}> Local test server on this computer (run <code>npm run team:server</code>)</label></div>
      <div class="fld"><label><input type="radio" name="tm-k" value="fb" ${c && !c.emulator ? 'checked' : ''}> Your team’s Firebase project</label></div>
      <div class="fields" style="grid-template-columns:1fr 1fr"><div class="fld"><label for="tm-pid">Project ID</label><input id="tm-pid" value="${h(c && !c.emulator ? c.projectId : '')}" placeholder="e.g. acme-boreholes"></div>
      <div class="fld"><label for="tm-key">Web API key</label><input id="tm-key" value="${h(c && !c.emulator ? c.apiKey : '')}" autocomplete="off" spellcheck="false"></div></div>
      <p class="note">Both are in the invitation your admin sent, or in the Firebase console › Project settings. Kept on this computer only. The app reopens to sign in.</p>`,
      `<button class="btn" data-act="close">Cancel</button><button class="btn primary" id="tm-go">Turn on team mode</button>`);
    document.getElementById('tm-go').onclick = () => {
      const emu = document.querySelector('[name=tm-k]:checked').value === 'emu', pid = document.getElementById('tm-pid').value.trim(), key = document.getElementById('tm-key').value.trim();
      if (!emu && (!pid || !key)) { toast('Type the Firebase project ID and web API key.'); return; }
      setCfg(emu ? { emulator: true, projectId: 'demo-bhlog' } : { projectId: pid, apiKey: key }); location.reload();
    };
  }

  window.bhTeam = { on: () => !!cfg(), connect, open, me: () => me, canSend: () => !!me && ['admin', 'logger'].includes(me.role), sendForReview, outReview, openReview, reviewsList };
})();
