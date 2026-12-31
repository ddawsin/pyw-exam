// ตรวจข้อสอบปัญญาวุธ — main app
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const TH = ['ก', 'ข', 'ค', 'ง', 'จ'];
// answer sheets: 'std' = A5 / A4-landscape (40 questions, 4 choices) · 'a4-100' = A4 portrait (100 questions, 4–5 choices)
const SHEET100 = 'a4-100';
const tplOf = ex => (ex && ex.sheet === SHEET100 ? window.TPL100 : TPL);
const chOf = ex => (ex && ex.sheet === SHEET100 ? (ex.ch === 4 ? 4 : 5) : 4);
const maxNOf = sheet => (sheet === SHEET100 ? 100 : 40);
const kSheet = () => ($('#kSheet') ? $('#kSheet').value : 'std');
const kForm = () => ({ sheet: kSheet(), ch: kSheet() === SHEET100 ? +$('#kCh').value : 4 });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = v => (Math.round((+v || 0) * 100) / 100).toString();
const msg = (t, ms = 2800) => { const m = $('#msg'); m.textContent = t; m.classList.remove('hide'); clearTimeout(msg.t); msg.t = setTimeout(() => m.classList.add('hide'), ms); };
const LS = { get(k) { try { return JSON.parse(localStorage.getItem('pyw:' + k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('pyw:' + k, JSON.stringify(v)); } catch (e) { } } };
const SITE = 'https://ddawsin.github.io/pyw-exam/';

/* ---------- in-app browsers (LINE / Facebook) block Google sign-in ---------- */
(() => {
  const ua = navigator.userAgent || '';
  if (/\bLine\//i.test(ua) && !/openExternalBrowser=1/.test(location.search)) { location.replace(location.pathname + '?openExternalBrowser=1'); return; }
  if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|\bLine\//i.test(ua)) $('#inApp').classList.remove('hide');
})();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });

const api = window.__MOCK_API__ || (await import('./fb.js')).api;

let me = null, cfg = null, isAdmin = false, isOwner = false, myName = '';
const MAX_EXTRA_ADMINS = 4; // ผู้ดูแลหลัก 1 + ผู้ดูแลเพิ่มอีกไม่เกิน 4 = รวมไม่เกิน 5 คน
const adminsOf = () => (cfg && cfg.admins) || [];
let rooms = [], exams = [], results = [], cur = null, bank = [];

function show(v) { ['#vLoad', '#vLogin', '#vSetup', '#vDenied', '#vApp'].forEach(s => $(s).classList.toggle('hide', s !== v)); }

/* ---------- auth flow ---------- */
$('#bLogin').addEventListener('click', async () => {
  try { await api.signIn(); }
  catch (e) {
    const c = e && e.code || '';
    if (c.includes('popup-closed') || c.includes('cancelled')) return;
    if (c.includes('popup-blocked')) { msg('เบราว์เซอร์บล็อกหน้าต่างเข้าสู่ระบบ ลองกดอีกครั้ง', 4000); return; }
    msg('เข้าสู่ระบบไม่สำเร็จ: ' + (c || 'ลองอีกครั้ง'), 5000);
  }
});
const out = () => api.signOut().then(() => location.reload());
['#bOut', '#dOut', '#bSetupOut'].forEach(s => $(s).addEventListener('click', out));
$('#dRetry').addEventListener('click', () => start(me));
$('#dCopy').addEventListener('click', () => navigator.clipboard.writeText(me.email).then(() => msg('คัดลอกอีเมลแล้ว'), () => msg(me.email, 6000)));

api.onUser(u => { me = u; if (!u) { show('#vLogin'); return; } start(u); });

async function start(u) {
  show('#vLoad');
  try {
    cfg = await api.getConfig();
    if (!cfg) { $('#sName').value = u.name || ''; show('#vSetup'); return; }
    isOwner = cfg.adminUid === u.uid; isAdmin = isOwner || adminsOf().includes(u.email);
    let allow = null;
    try { allow = await api.getAllow(u.email); } catch (e) { }
    if (!isAdmin && !allow) { $('#dEmail').textContent = u.email; show('#vDenied'); return; }
    myName = (allow && allow.name) || u.name || u.email;
    await enterApp();
  } catch (e) {
    console.error(e);
    $('#dEmail').textContent = u.email; show('#vDenied');
    msg('เชื่อมต่อฐานข้อมูลไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', 5000);
  }
}
$('#bSetup').addEventListener('click', async () => {
  const name = $('#sName').value.trim(), term = $('#sTerm').value.trim() || '2/2569';
  if (!name) { msg('กรอกชื่อที่แสดงในระบบก่อน'); return; }
  $('#bSetup').disabled = true;
  try {
    await api.createConfig({ adminUid: me.uid, adminEmail: me.email, school: 'โรงเรียนปัญญาวุธ', term, terms: [term], createdAt: Date.now() });
    await api.putAllow(me.email, { name, role: 'admin', addedAt: Date.now() });
    await start(me);
  } catch (e) { console.error(e); msg('ตั้งค่าไม่สำเร็จ (อาจมีผู้ดูแลระบบอยู่แล้ว)', 5000); $('#bSetup').disabled = false; }
});

async function enterApp() {
  show('#vApp');
  $('#bMe').textContent = myName;
  $('#meName').textContent = myName + (isOwner ? ' · ผู้ดูแลระบบหลัก' : isAdmin ? ' · ผู้ดูแลระบบ' : '');
  $('#meEmail').textContent = me.email;
  $('#navAdm').classList.toggle('hide', !isAdmin);
  $('#aTerm').value = cfg.term || '';
  await loadAll();
}
$('#bMe').addEventListener('click', () => $('#meBox').classList.toggle('hide'));

/* ---------- data ---------- */
const term = () => (cfg && cfg.term) || '';
const exLabel = e => (e.bankId ? `${e.title} ม.${e.grade}` : `${e.title || 'ชุดข้อสอบ'} · ${e.code ? e.code + ' ' : ''}${e.subject || ''} ม.${e.grade}`) + (e.term && e.term !== term() ? ` (${e.term})` : '');
const exById = id => exams.find(e => e.id === id);
let STU = {};
function indexStudents() { STU = {}; rooms.forEach(r => (r.students || []).forEach(s => STU[s.id] = { room: r.name, roomId: r.id, grade: r.grade, no: s.no, id: s.id, name: s.name })); }
const roomsOf = ex => rooms.filter(r => +r.grade === +ex.grade && (!ex.rooms || !ex.rooms.length || ex.rooms.includes(r.id)));

async function loadAll() {
  [rooms, exams] = await Promise.all([api.listRooms(), api.listMyExams(me.uid)]);
  // shared exam sets live beside the rosters: teachers can read them, only admins can write them
  setBankList(rooms);
  rooms = rooms.filter(r => r.kind !== 'bank');
  rooms.forEach(r => r.students = (r.students || []).map(s => Array.isArray(s) ? { no: s[0], id: s[1], name: s[2] } : s));
  rooms.sort((a, b) => (a.grade - b.grade) || ((a.room || 0) - (b.room || 0)) || a.name.localeCompare(b.name, 'th'));
  exams.sort((a, b) => ((b.term === term()) - (a.term === term())) || (a.grade - b.grade) || exLabel(a).localeCompare(exLabel(b), 'th'));
  indexStudents();
  await syncBank();
  fillExamSelects(); renderBank();
  if (!loadAll.done) { loadAll.done = true; ensureResults().then(restorePending); }
  if (isAdmin) { renderRooms(); renderAllow(); renderBankAdmin(); }
}
async function loadResults(ex) {
  results = ex.owner === me.uid ? await api.listResults(ex.id, me.uid) : await api.listResultsAdmin(ex.id);
}
/* Lists stay short on purpose: this term first, shared sets only while they are open, earlier terms last. */
const isMine = e => e.owner === me.uid, nowTerm = e => (e.term || '') === term();
const bankOf = e => (e.bankId ? bank.find(b => b.id === e.bankId) : null);
const usable = e => isMine(e) && (!e.bankId || (nowTerm(e) && !!bankOf(e) && bankOpen(bankOf(e))));
const optList = (label, L) => (L.length ? `<optgroup label="${esc(label)}">${L.map(e => `<option value="${esc(e.id)}">${esc(exLabel(e))}</option>`).join('')}</optgroup>` : '');
const hasOpt = (q, v) => [...$(q).options].some(o => o.value === v);
let pinned = null;   // a closed set opened only to correct one saved sheet
function fillScan() {
  const own = exams.filter(e => isMine(e) && !e.bankId), can = e => e && (usable(e) || e.id === pinned);
  let c = exById(LS.get('lastEx')); if (!can(c)) c = cur && exById(cur.id); if (!can(c)) c = own[0] || null;
  cur = c;
  $('#exSel').innerHTML = (cur && cur.bankId ? optList('ชุดข้อสอบกลาง', [cur]) : '') + optList('ภาคเรียนนี้', own.filter(nowTerm)) + optList('ภาคเรียนก่อน', own.filter(e => !nowTerm(e))) || '<option value="">— ยังไม่มีชุดข้อสอบ —</option>';
  if (cur) $('#exSel').value = cur.id;
  $('#noEx').classList.toggle('hide', !!cur); $('#bCam').disabled = !cur || !usable(cur);
  $('#hSub').textContent = `ภาคเรียน ${term()} · ${cur ? exLabel(cur) : 'ยังไม่ได้เลือกชุดข้อสอบ'}`;
}
function pickScan(id) {
  const before = cur && cur.id; cur = exById(id) || null; fillScan(); renderBank();
  if ((cur && cur.id) !== before) { queue = []; active = null; $('#review').classList.add('hide'); renderQueue(); restorePending(); }
}
function fillExamSelects() {
  const last = LS.get('lastEx'), own = exams.filter(e => isMine(e) && !e.bankId);
  fillScan();
  const shared = exams.filter(e => isMine(e) && e.bankId && nowTerm(e) && (usable(e) || (e.stat && e.stat.n)));   // closed sets stay here only if they hold scores
  $('#resEx').innerHTML = optList('ภาคเรียนนี้', own.filter(nowTerm)) + optList('ชุดข้อสอบกลาง', shared) + optList('ภาคเรียนก่อน', exams.filter(e => isMine(e) && !nowTerm(e) && (!e.bankId || (e.stat && e.stat.n)))) + optList('ของครูท่านอื่น', exams.filter(e => !isMine(e))) || '<option value="">— ยังไม่มีชุดข้อสอบ —</option>';
  if (last && hasOpt('#resEx', last)) $('#resEx').value = last;
  $('#kEx').innerHTML = '<option value="">— สร้างชุดใหม่ —</option>' + optList('ภาคเรียนนี้', own.filter(nowTerm)) + optList('ภาคเรียนก่อน', own.filter(e => !nowTerm(e)));
  $('#kEx').value = last && hasOpt('#kEx', last) ? last : '';
  bankEdit = null; loadKeyForm();
}
['#exSel', '#resEx', '#kEx'].forEach(s => $(s).addEventListener('change', e => {
  const v = e.target.value, ex = exById(v); pinned = null;
  if (ex) {
    if (isMine(ex)) LS.set('lastEx', v);
    ['#resEx', '#kEx'].forEach(t => { if (t !== s && hasOpt(t, v)) $(t).value = v; });
    if (usable(ex)) pickScan(v);
  }
  bankEdit = null; loadKeyForm();
  if (!$('#tRes').classList.contains('hide')) renderRes();
}));

/* ---------- shared exam sets (ชุดข้อสอบกลาง): the admin prepares the key once, every teacher taps to use it ---------- */
// mode: 'off' hidden from teachers · 'auto' opens (and may close) by itself · 'open' usable now
const setBankList = all => { bank = all.filter(r => r.kind === 'bank').sort((a, b) => (a.grade - b.grade) || (a.title || '').localeCompare(b.title || '', 'th')); };
const bankNow = () => bank.filter(b => b.term === term());
const bankMode = b => b.mode || (b.openAt ? 'auto' : 'open');
const bankState = b => { const m = bankMode(b), t = Date.now(); return m !== 'auto' ? m : !b.openAt ? 'off' : t < b.openAt ? 'wait' : b.closeAt && t >= b.closeAt ? 'off' : 'open'; };
const bankOpen = b => bankState(b) === 'open';
const bankName = b => `${b.title} ม.${b.grade}`;
const when = t => new Date(t).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }).replace(/ (?=\d+:)/, '\u00a0') + '\u00a0น.';
const fromBank = b => ({ title: b.title, subject: b.subject, code: b.code || '', grade: b.grade, n: b.n, pts: b.pts, essayMax: b.essayMax || 0, key: b.key.slice(), sheet: b.sheet || 'std', ch: b.ch || 4, bankId: b.id, bankAt: b.updatedAt });
const myCopy = b => exams.find(e => e.bankId === b.id && e.owner === me.uid);
function renderBank() {
  const L = bankNow(), on = L.filter(bankOpen), wait = {};
  L.filter(b => bankState(b) === 'wait').forEach(b => { const k = b.title + '|' + b.openAt; (wait[k] = wait[k] || []).push(b); });
  const W = Object.values(wait).sort((a, b) => a[0].openAt - b[0].openAt);
  $('#bankBox').classList.toggle('hide', !on.length && !W.length); $('#bankTip').classList.toggle('hide', !on.length); $('#bankList').classList.toggle('hide', !on.length);
  if (!cur) $('#noEx').innerHTML = on.length ? 'แตะชั้นที่คุมสอบในช่อง <b>ชุดข้อสอบกลาง</b> ด้านล่าง' : 'ยังไม่มีชุดข้อสอบ ไปที่แท็บ <b>ชุดข้อสอบ</b> เพื่อสร้างและใส่เฉลยก่อน';
  $('#bankList').innerHTML = on.map(b => { const mine = myCopy(b), sel = cur && mine && cur.id === mine.id;
    return `<button class="${sel ? '' : 'ghost'} bk" data-id="${esc(b.id)}" aria-pressed="${!!sel}">ม.${b.grade} ${sel ? '✓' : ''}<span>${esc(b.title)}</span></button>`; }).join('');
  $('#bankWait').innerHTML = W.map(g => `<div>${esc(g[0].title)} ${g.map(b => 'ม.' + b.grade).join(', ')} · เปิดใช้ ${when(g[0].openAt)}</div>`).join('');
  renderBank.sig = L.map(bankState).join();
}
// open and close on time, and pick up the admin's changes when a teacher comes back to the page; never interrupts a scan in progress
const idle = () => $('#cam').classList.contains('hide') && !active && !queue.some(q => !q.done);
function bankTick() {
  if (!me || !loadAll.done || !idle() || renderBank.sig === bankNow().map(bankState).join()) return;
  pickScan(cur && cur.id); if (isAdmin && !bankPanel) renderBankAdmin();
}
setInterval(bankTick, 15000);
let bankSeen = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !me || !loadAll.done || Date.now() - bankSeen < 60000 || !idle()) return;
  bankSeen = Date.now();
  try { setBankList(await api.listRooms()); renderBank.sig = null; bankTick(); } catch (e) { }
});
$('#bankList').addEventListener('click', async e => {
  const el = e.target.closest('.bk'), b = el && bank.find(x => x.id === el.dataset.id); if (!b || !bankOpen(b)) return;
  let ex = myCopy(b);
  if (!ex) {
    el.disabled = true;
    const id = b.id + '_' + me.uid, rec = { ...fromBank(b), owner: me.uid, ownerName: myName, ownerEmail: me.email, term: b.term, rooms: [], createdAt: Date.now(), updatedAt: Date.now() };
    try { await api.putExam(id, rec); } catch (err) { console.error(err); el.disabled = false; msg('เปิดชุดข้อสอบกลางไม่สำเร็จ ตรวจอินเทอร์เน็ต', 4000); return; }
    ex = { id, ...rec }; exams.push(ex);
  }
  LS.set('lastEx', ex.id); pinned = null; pickScan(ex.id); fillExamSelects();
  msg(`พร้อมตรวจ ${bankName(b)} · เฉลยใส่ให้แล้ว กดเปิดกล้องได้เลย`, 4000);
});
// when the admin corrects a shared key, every copy follows and saved sheets are scored again
async function syncBank() {
  for (const ex of exams) {
    const b = ex.bankId && bank.find(x => x.id === ex.bankId); if (!b || !(b.updatedAt > (ex.bankAt || 0))) continue;
    const { id, ...old } = ex, rec = { ...old, ...fromBank(b), updatedAt: Date.now() };
    try {
      const changed = rec.pts !== ex.pts || rec.key.join() !== ex.key.join();
      if (changed) await rescore({ ...rec, id }, true);   // throws when offline, so the copy stays marked as out of date and is retried
      await api.putExam(id, rec); Object.assign(ex, rec);
      if (changed) msg(`งานวัดผลแก้เฉลย ${bankName(b)} ระบบคิดคะแนนใหม่ให้แล้ว`, 5000);
    } catch (e) { console.error(e); }
  }
}

/* ---------- tabs ---------- */
$$('nav button').forEach(b => b.addEventListener('click', () => {
  $$('nav button').forEach(x => x.setAttribute('aria-selected', x === b));
  ['tScan', 'tRes', 'tKey', 'tAdm'].forEach(id => $('#' + id).classList.toggle('hide', id !== b.dataset.t));
  if (b.dataset.t === 'tRes') renderRes();
  if (b.dataset.t === 'tAdm') renderAdmin();
  window.scrollTo(0, 0);
}));

/* ---------- image helpers ---------- */
function grayOf(cv) {
  const w = cv.width, h = cv.height, d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
  return g;
}
function toCanvas(src, W0, H0, maxSide) {
  const k = Math.min(1, maxSide / Math.max(W0, H0)), w = Math.round(W0 * k), h = Math.round(H0 * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, w, h);
  return cv;
}
async function loadImage(file) {
  let src = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!src) src = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  const cv = toCanvas(src, src.width, src.height, 1600);
  return { cv, g: grayOf(cv), w: cv.width, h: cv.height };
}
const scoreOf = (ex, ans) => { let c = 0; for (let i = 0; i < ex.n; i++) if (ans[i] === ex.key[i]) c++; return { c, mc: c * ex.pts }; };

/* ---------- scan queue ---------- */
let queue = [], active = null;
$('#fCam').addEventListener('change', e => addFiles(e.target.files, e.target));
$('#fGal').addEventListener('change', e => addFiles(e.target.files, e.target));
async function ensureResults() { if (!cur) return; if (ensureResults.for !== cur.id) { await loadResults(cur).catch(() => { results = []; }); ensureResults.for = cur.id; } }
async function addFiles(fl, inp) {
  if (!cur) { msg('สร้างหรือเลือกชุดข้อสอบก่อน'); return; }
  const files = [...fl]; inp.value = '';
  await ensureResults();
  for (const f of files) {
    const item = { st: 'กำลังอ่าน…' }; queue.push(item); renderQueue();
    try { const im = await loadImage(f); processRead(item, im, OMR.read(im.g, im.w, im.h, tplOf(cur), { nq: cur.n })); }
    catch (err) { console.error(err); item.st = 'เปิดรูปไม่ได้'; item.bad = true; }
    renderQueue();
  }
  if (!active) nextReview();
}
// common path for photos and live camera; returns 'saved' | 'review' | 'fail'
function processRead(item, im, r) {
  item.im = im; item.r = r;
  if (r.ok) keepThumb(item);
  if (!r.ok) { item.bad = true; item.st = r.reason === 'markers' ? 'ไม่เห็นสี่เหลี่ยมดำครบ 4 มุม' : 'อ่านทิศกระดาษไม่ได้'; return 'fail'; }
  item.ans = r.answers.slice(0, cur.n); item.sid = r.id;
  const s = STU[item.sid], old = results.find(x => x.sid === item.sid);
  const same = a => a && a.length === item.ans.length && a.every((v, i) => v === item.ans[i]);
  if (queue.some(q => q !== item && !q.done && q.sid === item.sid && same(q.ans))) { item.done = true; item.dup = true; item.st = 'ซ้ำ · ใบนี้อยู่ในรายการรอตรวจแล้ว'; return 'dup'; }
  if (old && old.ans && old.ans.length === item.ans.length && old.ans.every((v, i) => v === item.ans[i])) { item.done = true; item.dup = true; item.st = `ซ้ำ · ตรวจไว้แล้ว ${fmt(old.mc + (old.essay || 0))} คะแนน`; return 'dup'; }
  const issues = [];
  if (!s) issues.push(item.sid.includes('?') ? 'อ่านเลขประจำตัวไม่ครบ' : 'ไม่พบเลขประจำตัวในรายชื่อ');
  else if (+s.grade !== +cur.grade) issues.push('นักเรียนไม่ใช่ชั้น ม.' + cur.grade);
  const nm = item.ans.filter(a => a === -2).length, nu = item.ans.filter(a => a === -3).length;
  if (nm) issues.push(`ระบายซ้อน ${nm} ข้อ`);
  if (nu) issues.push(`ระบายไม่ชัด ${nu} ข้อ`);
  if (old) issues.push('มีคะแนนเดิมแล้ว');
  item.why = issues.join(' · ');
  if (!issues.length && $('#auto').checked) { saveItem(item, item.sid, null); return 'saved'; }
  item.st = 'รอตรวจ: ' + (item.why || 'ตรวจทานก่อนบันทึก');
  return 'review';
}
function saveItem(it, sid, essay) {
  const s = STU[sid] || { room: '', no: '', name: '' }, { c, mc } = scoreOf(cur, it.ans);
  const rid = cur.id + '__' + sid;
  const rec = { examId: cur.id, owner: me.uid, term: cur.term || term(), sid, room: s.room, roomId: s.roomId || '', no: s.no, name: s.name, ans: it.ans, right: c, mc, essay, at: Date.now() };
  const i = results.findIndex(x => x.sid === sid); i >= 0 ? results[i] = { id: rid, ...rec } : results.push({ id: rid, ...rec });
  it.done = true; it.sid = sid; it.essay = essay; it.st = `${s.room} เลขที่ ${s.no} · ${fmt(mc + (essay || 0))} คะแนน`; setTimeout(() => { if (it !== active) it.im = null; }, 800);
  api.putResult(rid, rec).catch(e => { console.error(e); msg('บันทึกไม่สำเร็จ ตรวจอินเทอร์เน็ต', 4000); });
  bumpStat();
  return { s, mc, c };
}
// keep a small summary on the exam doc so the admin dashboard costs one read per exam
function bumpStat(ex = cur, rs = results) {
  const t = rs.map(r => r.mc + (r.essay || 0));
  const stat = { n: t.length, avg: t.length ? +(t.reduce((a, b) => a + b, 0) / t.length).toFixed(2) : 0, essayMissing: ex.essayMax ? rs.filter(r => r.essay == null).length : 0, at: Date.now() };
  ex.stat = stat;
  bumpStat.t = bumpStat.t || {}; clearTimeout(bumpStat.t[ex.id]);
  bumpStat.t[ex.id] = setTimeout(() => api.patchExam(ex.id, { stat }).catch(() => { }), 1500);
}
// sheets still waiting for the teacher survive a reload (kept on this phone only)
function savePending() {
  if (!cur) return;
  const pend = queue.filter(q => !q.done && q.r && q.r.ok && q.ans).map(q => ({ ans: q.ans, sid: q.sid, why: q.why, st: q.st, skip: !!q.skip, t: q.tdata || null }));
  try { pend.length ? localStorage.setItem('pyw:pend:' + cur.id, JSON.stringify(pend)) : localStorage.removeItem('pyw:pend:' + cur.id); }
  catch (e) { try { localStorage.setItem('pyw:pend:' + cur.id, JSON.stringify(pend.map(p => ({ ...p, t: null })))); } catch (e2) { } }
}
function restorePending() {
  if (!cur) return;
  let pend = []; try { pend = JSON.parse(localStorage.getItem('pyw:pend:' + cur.id) || '[]'); } catch (e) { }
  if (!pend.length) return;
  pend.forEach(p => queue.push({ r: { ok: true }, ans: p.ans, sid: p.sid, why: p.why, st: p.st || 'รอตรวจ', skip: p.skip, tdata: p.t, thumb: p.t ? { url: p.t, k: 1 } : null, restored: true }));
  renderQueue(); if (!active) nextReview();
  msg(`มี ${pend.length} ใบที่ยังรอตรวจจากครั้งก่อน อยู่ในรายการด้านล่าง`, 4500);
}
function renderQueue() {
  savePending();
  const mini = q => !q.ans || !cur ? '' : `<div class="mini">${q.ans.map((a, i) => { const k = cur.key[i]; return `<i class="${a === k ? 'ok' : a < 0 ? 'wa' : 'no'}"><b>${i + 1}</b>${a >= 0 ? TH[a] : a === -2 ? 'ซ้อน' : a === -3 ? '?' : '–'}</i>`; }).join('')}</div>`;
  $('#queue').innerHTML = queue.map((q, i) => `<div class="qw${q === active ? ' on' : ''}"><div class="qi"><span class="n">ใบที่ ${i + 1}${q.sid ? ' · ' + esc(q.sid) : ''}<br><span class="pill ${q.done ? 'g' : q.bad ? 'r' : 'o'}">${esc(q.done ? 'บันทึกแล้ว ' + q.st : q.st)}</span></span>${q.r && q.r.ok && !q.dup ? `<button class="ghost qopen" data-i="${i}" style="padding:0 12px;min-height:40px">ดู/แก้</button>` : ''}<button class="ghost qdel" data-i="${i}" aria-label="ลบใบที่ ${i + 1}" style="color:var(--red);padding:0 12px;min-height:40px">ลบ</button></div>${mini(q)}</div>`).join('');
}
$('#queue').addEventListener('click', e => {
  const o = e.target.closest('.qopen');
  if (o) { const it = queue[+o.dataset.i]; if (it) openItem(it); return; }
  const b = e.target.closest('.qdel'); if (!b) return;
  const it = queue[+b.dataset.i]; if (!it) return;
  if (it.done && !it.dup && !b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'ยืนยันลบคะแนน'; b.style.background = 'var(--red)'; b.style.color = '#fff'; return; }
  removeItem(it);
});
// remove a sheet from the list; a saved one also loses its score in the database
function removeItem(it) {
  const i = queue.indexOf(it); if (i >= 0) queue.splice(i, 1);
  if (it.done && !it.dup && it.sid && cur) {
    const rid = cur.id + '__' + it.sid;
    results = results.filter(x => x.sid !== it.sid);
    api.delResult(rid).then(() => msg('ลบกระดาษคำตอบและคะแนนของใบนี้แล้ว')).catch(() => msg('ลบไม่สำเร็จ ลองอีกครั้ง'));
    bumpStat();
  } else msg('ลบใบนี้ออกจากรายการแล้ว');
  if (active === it) active = null;
  nextReview();
}
$('#rvDel').addEventListener('click', () => {
  const it = active, b = $('#rvDel'); if (!it) return;
  if (it.done && !it.dup && !b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'ยืนยันลบคะแนน'; b.style.background = 'var(--red)'; b.style.color = '#fff'; return; }
  removeItem(it);
});
function openItem(it) {
  active = it; $('#review').classList.remove('hide'); showReview(it); renderQueue();
  setTimeout(() => $('#review').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}
// keep a small JPEG of every sheet so saved ones can still be opened and checked
function keepThumb(item) {
  const cv = item.im && item.im.cv; if (!cv) return;
  const k = Math.min(1, 1100 / Math.max(cv.width, cv.height)), t = document.createElement('canvas');
  t.width = Math.round(cv.width * k); t.height = Math.round(cv.height * k); t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height);
  t.toBlob(b => { if (b) item.thumb = { url: URL.createObjectURL(b), k }; }, 'image/jpeg', 0.72);
  // smaller copy kept as text so a waiting sheet survives a reload
  const k2 = Math.min(1, 800 / Math.max(cv.width, cv.height)), t2 = document.createElement('canvas');
  t2.width = Math.round(cv.width * k2); t2.height = Math.round(cv.height * k2); t2.getContext('2d').drawImage(cv, 0, 0, t2.width, t2.height);
  try { item.tdata = t2.toDataURL('image/jpeg', 0.6); } catch (e) { }
}
function nextReview() {
  active = queue.find(q => !q.done && !q.skip && q.r && q.r.ok) || null;
  $('#review').classList.toggle('hide', !active);
  if (active) showReview(active);
  renderQueue();
}
function showReview(it) {
  const list = roomsOf(cur).flatMap(r => r.students.map(s => ({ room: r.name, ...s })));
  $('#rvId').textContent = it.sid || '–'; $('#rvWhy').textContent = it.done ? 'บันทึกแล้ว · แก้ได้' : (it.why || 'ตรวจทานก่อนบันทึก');
  const d = $('#rvDel'); delete d.dataset.arm; d.textContent = 'ลบใบนี้'; d.style.background = ''; d.style.color = 'var(--red)';
  $('#rvSave').textContent = it.done ? 'บันทึกการแก้ไข' : 'บันทึกคะแนน'; $('#rvSkip').textContent = it.done ? 'ปิด' : 'ข้าม';
  $('#rvStu').innerHTML = '<option value="">— เลือกนักเรียน —</option>' + list.map(s => `<option value="${esc(s.id)}">${esc(s.room)} เลขที่ ${esc(s.no)} · ${esc(s.name)}</option>`).join('');
  if (STU[it.sid] && !list.some(s => s.id === it.sid)) $('#rvStu').insertAdjacentHTML('beforeend', `<option value="${esc(it.sid)}">${esc(STU[it.sid].room)} เลขที่ ${esc(STU[it.sid].no)} · ${esc(STU[it.sid].name)}</option>`);
  $('#rvStu').value = STU[it.sid] ? it.sid : '';
  const old = results.find(r => r.sid === it.sid);
  it.oldSid = old ? it.sid : null;
  $('#rvEs').max = cur.essayMax; $('#rvEs').disabled = !cur.essayMax;
  $('#rvEs').value = it.essay ?? (old && old.essay != null ? old.essay : '');
  dupNote(); drawReview(it); updScore(it);
}
function dupNote() { const v = $('#rvStu').value, old = active && active.done && v === active.sid ? null : results.find(r => r.sid === v); $('#rvDup').textContent = old ? `มีคะแนนเดิม ${fmt(old.mc + (old.essay || 0))} คะแนน กดบันทึกจะแทนที่ของเดิม` : ''; }
$('#rvStu').addEventListener('change', dupNote);
function updScore(it) {
  const { mc } = scoreOf(cur, it.ans), es = parseFloat($('#rvEs').value) || 0;
  $('#rvMc').textContent = fmt(mc) + '/' + fmt(cur.n * cur.pts);
  $('#rvTot').textContent = fmt(mc + Math.min(es, cur.essayMax || 0));
  $('#rvGrid').innerHTML = it.ans.map((a, i) => {
    const k = cur.key[i], cls = a < 0 ? 'wa' : a === k ? 'ok' : 'no';
    const t = a >= 0 ? TH[a] : a === -2 ? 'ซ้อน' : a === -3 ? '?' : '–';
    return `<button class="q ${cls}" data-i="${i}"><b>${i + 1}</b>${t}${a !== k ? ' <small>(' + TH[k] + ')</small>' : ''}</button>`;
  }).join('');
}
$('#rvGrid').addEventListener('click', e => {
  const b = e.target.closest('.q'); if (!b || !active) return;
  const i = +b.dataset.i, a = active.ans[i]; active.ans[i] = a < 0 ? 0 : a >= chOf(cur) - 1 ? -1 : a + 1;
  updScore(active); drawReview(active);
});
$('#rvEs').addEventListener('input', () => active && updScore(active));
function drawReview(it) {
  const cv = $('#rvCv');
  const paint = (src, k) => {
    cv.classList.remove('hide'); cv.width = Math.round(src.width); cv.height = Math.round(src.height);
    const c = cv.getContext('2d'); c.drawImage(src, 0, 0);
    if (!it.r || !it.r.H) return;   // restored sheet: picture only
    const H0 = it.r.H, H = (x, y) => { const p = H0(x, y); return [p[0] * k, p[1] * k]; };
    const TP = tplOf(cur), rad = Math.hypot(...[0, 1].map(j => H(10 + TP.r, 10)[j] - H(10, 10)[j]));
    c.lineWidth = Math.max(2, rad / 4);
    for (let i = 0; i < cur.n; i++) {
      const a = it.ans[i], kk = cur.key[i], [kx, ky] = H(...TP.q[i][kk]);
      c.strokeStyle = a === kk ? '#14b85a' : '#1e6bff'; c.beginPath(); c.arc(kx, ky, rad * 1.25, 0, 7); c.stroke();
      if (a >= 0 && a !== kk) { const [x, y] = H(...TP.q[i][a]); c.strokeStyle = '#e0142f'; c.beginPath(); c.moveTo(x - rad, y - rad); c.lineTo(x + rad, y + rad); c.moveTo(x + rad, y - rad); c.lineTo(x - rad, y + rad); c.stroke(); }
      if (a < 0) { const [x, y] = H(TP.q[i][0][0] - 6, TP.q[i][0][1]); c.fillStyle = '#ff9f0a'; c.beginPath(); c.arc(x, y, rad * 0.7, 0, 7); c.fill(); }
    }
  };
  if (it.im) return paint(it.im.cv, 1);
  if (it.thumb) { const img = new Image(); img.onload = () => { if (active === it) paint(img, it.thumb.k); }; img.src = it.thumb.url; return; }
  cv.classList.add('hide');
}
$('#rvSkip').addEventListener('click', () => { if (active && !active.done) { active.skip = true; active.st = 'ข้ามไว้'; } active = null; nextReview(); });
$('#rvSave').addEventListener('click', () => {
  const it = active; if (!it) return;
  const sid = $('#rvStu').value; if (!sid) { msg('เลือกนักเรียนก่อนบันทึก'); return; }
  const v = $('#rvEs').value, es = v === '' || !cur.essayMax ? null : Math.min(cur.essayMax, Math.max(0, parseFloat(v) || 0));
  if (it.ans.some(a => a < -1)) { msg('ยังมีข้อที่ระบายซ้อนหรือไม่ชัด แตะเพื่อเลือกคำตอบก่อน', 4000); return; }
  const prevSid = it.done ? it.sid : null;
  if (prevSid && prevSid !== sid) { const oldId = cur.id + '__' + prevSid; results = results.filter(x => x.sid !== prevSid); api.delResult(oldId).catch(() => { }); }
  const { s, mc } = saveItem(it, sid, es);
  msg(`บันทึก ${s.name} · ${fmt(mc + (es || 0))} คะแนน`);
  nextReview();
});

/* ---------- live camera: guide frame, auto capture, also used to scan the answer key ---------- */
const cam = { stream: null, run: false, mode: 'scan', prev: null, stable: 0, lost: 0, locked: false, lastSid: null, lastFull: 0, n: 0, track: null, torch: false, actx: null, last: null };
$('#bCam').addEventListener('click', () => openCam('scan'));
$('#kCam').addEventListener('click', () => openCam('key'));
$('#camX').addEventListener('click', closeCam);
$('#camTorch').addEventListener('click', async () => {
  try { cam.torch = !cam.torch; await cam.track.applyConstraints({ advanced: [{ torch: cam.torch }] }); $('#camTorch').classList.toggle('on', cam.torch); }
  catch (e) { cam.torch = false; msg('เครื่องนี้เปิดไฟฉายจากเว็บไม่ได้'); }
});
$('#camL').addEventListener('click', e => {
  if (!e.target.closest('.camEdit') || !cam.last) return;
  const it = cam.last; closeCam(); openItem(it);
});
/* Android phones have several back lenses; the browser may pick one with no flash (no torch button).
   Find the back camera that has a torch once, remember it, and use it every time after. */
const CAMKEY = 'pyw:camdev', isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function camConstraints(id) {
  const v = { width: { ideal: 1920 }, height: { ideal: 1080 } };
  if (id) v.deviceId = { exact: id }; else v.facingMode = { ideal: 'environment' };
  return { audio: false, video: v };
}
async function hasTorch(track, wait) {
  const t = () => { try { return !!(track.getCapabilities && track.getCapabilities().torch); } catch (e) { return false; } };
  if (t()) return true;
  for (let i = 0; i < 3; i++) { await new Promise(r => setTimeout(r, wait / 3)); if (track.readyState !== 'live') return false; if (t()) return true; }
  return false;
}
async function openStream(id) {
  try { return await navigator.mediaDevices.getUserMedia(camConstraints(id)); } catch (e) { if (id) return null; throw e; }
}
async function pickCamera() {
  let saved = null; try { saved = localStorage.getItem(CAMKEY); } catch (e) { }
  cam.stream = (saved && await openStream(saved)) || await openStream(null);
  let tr = cam.stream.getVideoTracks()[0];
  if (await hasTorch(tr, 450) || isIOS) return hasTorch(tr, 0);
  // try the other back cameras
  let devs = [];
  try { devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch (e) { }
  const curId = (tr.getSettings && tr.getSettings().deviceId) || '';
  const front = /front|user|selfie|หน้า/i;
  const cands = devs.filter(d => d.deviceId && d.deviceId !== curId && !front.test(d.label || ''));
  for (const d of cands.slice(0, 5)) {
    cam.stream.getTracks().forEach(t => t.stop());
    const st = await openStream(d.deviceId);
    if (!st) continue;
    cam.stream = st; tr = st.getVideoTracks()[0];
    const fm = (tr.getSettings && tr.getSettings().facingMode) || '';
    if (fm !== 'user' && await hasTorch(tr, 450)) { try { localStorage.setItem(CAMKEY, d.deviceId); } catch (e) { } return true; }
  }
  // none has a torch: go back to the camera the browser chose first
  cam.stream.getTracks().forEach(t => t.stop());
  cam.stream = (curId && await openStream(curId)) || await openStream(null);
  return false;
}
async function openCam(mode) {
  if (mode === 'scan' && !cur) { msg('สร้างหรือเลือกชุดข้อสอบก่อน'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg('เบราว์เซอร์นี้เปิดกล้องสดไม่ได้ ใช้ปุ่มถ่ายด้วยแอปกล้องแทน', 5000); return; }
  try { cam.actx = cam.actx || new (window.AudioContext || window.webkitAudioContext)(); cam.actx.resume(); } catch (e) { }
  if (mode === 'scan') await ensureResults();
  let torch = false;
  try { torch = await pickCamera(); }
  catch (e) { msg('เปิดกล้องไม่ได้ อนุญาตการใช้กล้องในการตั้งค่าเบราว์เซอร์ก่อน', 5000); return; }
  $('#msg').classList.add('hide');
  // a fresh <video> each time: iPhone sometimes shrinks a reused one, which broke the frame guide
  const old = $('#camV'), v = document.createElement('video');
  v.id = 'camV'; v.setAttribute('playsinline', ''); v.muted = true; v.autoplay = true; old.replaceWith(v);
  v.srcObject = cam.stream;
  $('#cam').classList.remove('hide'); document.body.style.overflow = 'hidden';
  try { await v.play(); } catch (e) { }
  cam.track = cam.stream.getVideoTracks()[0];
  if (!torch) torch = await hasTorch(cam.track, 600);
  $('#camTorch').classList.toggle('hide', !torch); $('#camTorch').classList.remove('on');
  Object.assign(cam, { mode, run: true, prev: null, stable: 0, lost: 0, locked: false, lastSid: null, n: 0, torch: false, last: null });
  camTitle();
  $('#camL').innerHTML = `<div class="who mute">${mode === 'key' ? 'วางกระดาษเฉลยให้สี่เหลี่ยมดำ 4 มุมตรงกรอบ' : 'วางสี่เหลี่ยมดำทั้ง 4 มุมให้ตรงกรอบมุมบนจอ'}</div>`;
  setTimeout(camLoop, 300);
  requestAnimationFrame(camPaint);
}
// the preview is drawn by us with the same mapping the detector uses, so the guide always lines up
function camPaint() {
  if (!cam.run) return;
  const v = $('#camV'), P = $('#camP'), W = P.clientWidth, H = P.clientHeight, vw = v.videoWidth, vh = v.videoHeight;
  if (vw && W) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (P.width !== Math.round(W * dpr)) { P.width = Math.round(W * dpr); P.height = Math.round(H * dpr); }
    const c = P.getContext('2d'), s = Math.max(W / vw, H / vh) * dpr;
    c.drawImage(v, (P.width - vw * s) / 2, (P.height - vh * s) / 2, vw * s, vh * s);
  }
  requestAnimationFrame(camPaint);
}
function closeCam() {
  const wasScan = cam.mode === 'scan';
  cam.run = false;
  if (cam.stream) cam.stream.getTracks().forEach(t => t.stop());
  cam.stream = null; $('#cam').classList.add('hide'); document.body.style.overflow = '';
  if (!wasScan) return;
  renderQueue(); if (!active) nextReview();
  const w = queue.filter(q => !q.done && !q.skip && q.r && q.r.ok).length;
  if (w) msg(`มี ${w} ใบที่รอตรวจเอง เลื่อนลงเพื่อดู`, 4000);
}
function camTitle() {
  if (cam.mode === 'key') { $('#camT').textContent = 'สแกนกระดาษเฉลย\n' + ($('#kSubj').value || 'ชุดข้อสอบใหม่'); return; }
  const w = queue.filter(q => !q.done && !q.skip && q.r && q.r.ok).length;
  $('#camT').textContent = `${exLabel(cur)}\nตรวจแล้ว ${cam.n} ใบ${w ? ` · รอตรวจเอง ${w}` : ''}`;
}
// where the four black squares must sit on screen (marker centres are 130 x 192 mm apart)
function guideRect(W, H) {
  const top = 76, bot = H - 210, avail = Math.max(100, bot - top);
  let gw = Math.min(W * 0.84, avail * 130 / 192), gh = gw * 192 / 130;
  const cx = W / 2, cy = top + avail / 2;
  return { gw, gh, pts: [[cx - gw / 2, cy - gh / 2], [cx + gw / 2, cy - gh / 2], [cx - gw / 2, cy + gh / 2], [cx + gw / 2, cy + gh / 2]] };
}
const camSmall = document.createElement('canvas');
function camLoop() {
  if (!cam.run) return;
  const v = $('#camV'), vw = v.videoWidth, vh = v.videoHeight;
  if (!vw) { setTimeout(camLoop, 200); return; }
  const t0 = performance.now();
  const k = 520 / Math.max(vw, vh), w = Math.round(vw * k), h = Math.round(vh * k);
  camSmall.width = w; camSmall.height = h;
  camSmall.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0, w, h);
  const quads = OMR.findMarkers(grayOf(camSmall), w, h);
  const g = drawOverlay(quads, w, h), q = g.quad;
  if (!q) {
    cam.prev = null; cam.stable = 0;
    if (++cam.lost >= 3) cam.locked = false;
    hint(cam.locked ? 'เปลี่ยนแผ่นต่อไปได้เลย' : 'วางกระดาษให้สี่เหลี่ยมดำทั้ง 4 มุมตรงกรอบ');
  } else {
    cam.lost = 0;
    const move = cam.prev ? Math.max(...q.map((p, i) => Math.hypot(p[0] - cam.prev[i][0], p[1] - cam.prev[i][1]))) / w : 1;
    cam.stable = move < 0.018 ? cam.stable + 1 : 0; cam.prev = q;
    if (!g.aligned) { if (!cam.locked) hint(g.hint); }
    else if (!cam.locked && cam.stable >= 2) capture(false);
    else if (cam.locked && cam.stable >= 2 && Date.now() - cam.lastFull > 1800) capture(true);
    else if (!cam.locked) hint('ตรงกรอบแล้ว ถือนิ่ง ๆ …');
  }
  setTimeout(camLoop, Math.max(60, 150 - (performance.now() - t0)));
}
function hint(t) { if ($('#camH').textContent !== t) $('#camH').textContent = t; }
function drawOverlay(quads, w, h) {
  const o = $('#camO'), W = o.clientWidth, Hh = o.clientHeight;
  if (o.width !== W) o.width = W; if (o.height !== Hh) o.height = Hh;
  const c = o.getContext('2d'); c.clearRect(0, 0, W, Hh);
  const s = Math.max(W / w, Hh / h), ox = (W - w * s) / 2, oy = (Hh - h * s) / 2, P = ([x, y]) => [ox + x * s, oy + y * s];
  const G = guideRect(W, Hh), tol = G.gw * 0.11, box = G.gw * 7 / 130 * 2.2;
  // pick the detected sheet closest to the guide
  let best = null;
  for (const q of quads) { const sp = q.map(P), d = Math.max(...sp.map((p, i) => Math.hypot(p[0] - G.pts[i][0], p[1] - G.pts[i][1]))); if (!best || d < best.d) best = { q, sp, d }; }
  const near = G.pts.map((g, i) => best ? Math.hypot(best.sp[i][0] - g[0], best.sp[i][1] - g[1]) < tol : false);
  const aligned = near.every(Boolean);
  // dim outside the sheet area, draw the frame and the four target boxes
  c.fillStyle = '#0006'; c.beginPath(); c.rect(0, 0, W, Hh);
  const m = box / 2; c.rect(G.pts[0][0] - m, G.pts[0][1] - m, G.gw + box, G.gh + box); c.fill('evenodd');
  c.setLineDash([10, 8]); c.lineWidth = 2; c.strokeStyle = aligned ? '#14b85a' : '#ffffffb0';
  c.strokeRect(G.pts[0][0], G.pts[0][1], G.gw, G.gh); c.setLineDash([]);
  G.pts.forEach(([x, y], i) => {
    c.lineWidth = 4; c.strokeStyle = aligned || (cam.locked && best) ? '#14b85a' : near[i] ? '#ffd400' : '#fff';
    c.strokeRect(x - m, y - m, box, box);
  });
  if (best && !aligned) { c.lineWidth = 2; c.strokeStyle = '#ffd400'; best.sp.forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 6, 0, 7); c.stroke(); }); }
  let hintT = 'วางกระดาษให้สี่เหลี่ยมดำทั้ง 4 มุมตรงกรอบ';
  if (best && !aligned) {
    const bw = (Math.hypot(best.sp[1][0] - best.sp[0][0], best.sp[1][1] - best.sp[0][1]) + Math.hypot(best.sp[3][0] - best.sp[2][0], best.sp[3][1] - best.sp[2][1])) / 2;
    const cx = best.sp.reduce((a, p) => a + p[0], 0) / 4, cy = best.sp.reduce((a, p) => a + p[1], 0) / 4, gx = G.pts[0][0] + G.gw / 2, gy = G.pts[0][1] + G.gh / 2;
    if (bw < G.gw * 0.9) hintT = 'ขยับกล้องเข้าใกล้กระดาษอีกนิด';
    else if (bw > G.gw * 1.1) hintT = 'ถอยกล้องออกจากกระดาษอีกนิด';
    else if (Math.abs(cx - gx) > tol * 0.7) hintT = cx < gx ? 'เลื่อนกล้องไปทางซ้ายนิดหนึ่ง' : 'เลื่อนกล้องไปทางขวานิดหนึ่ง';
    else if (Math.abs(cy - gy) > tol * 0.7) hintT = cy < gy ? 'เลื่อนกล้องขึ้นนิดหนึ่ง' : 'เลื่อนกล้องลงนิดหนึ่ง';
    else hintT = 'จัดกระดาษให้ตรง ไม่เอียง';
  }
  return { quad: best ? best.q : null, aligned, hint: hintT };
}
function capture(recheck) {
  const v = $('#camV'); cam.lastFull = Date.now();
  const cv = toCanvas(v, v.videoWidth, v.videoHeight, 1600), im = { cv, g: grayOf(cv), w: cv.width, h: cv.height };
  if (cam.mode === 'key') return captureKey(im);
  const r = OMR.read(im.g, im.w, im.h, tplOf(cur), { nq: cur.n });
  if (!r.ok) { if (!recheck) { cam.stable = 0; hint('ยังอ่านไม่ได้ จัดกระดาษให้เรียบและมีแสงพอ'); } return; }
  if (recheck && r.id === cam.lastSid) return;           // same sheet still under the camera
  if (r.id.includes('?') && r.answers.filter(a => a >= 0).length < 3) { cam.stable = 0; return; }
  cam.locked = true; cam.lastSid = r.id;
  const item = { st: '' };
  const res = processRead(item, im, r);
  const L = $('#camL'), s = STU[item.sid] || {};
  if (res === 'dup') {
    const old = results.find(z => z.sid === item.sid);
    L.innerHTML = `<div class="lh"><div class="sc" style="color:var(--navy2)">${old ? fmt(old.mc + (old.essay || 0)) : '–'}</div><div class="who"><b>${esc(s.name || item.sid)}</b><br><span class="mute">${old ? 'ใบนี้ตรวจไว้แล้ว ไม่บันทึกซ้ำ' : 'ใบนี้อยู่ในรายการรอตรวจแล้ว'}</span></div></div>`;
    beep(true); hint('เปลี่ยนแผ่นต่อไปได้เลย'); return;
  }
  queue.push(item); cam.n++; cam.last = item;
  beep(res === 'saved');
  const { mc } = scoreOf(cur, item.ans), ok = res === 'saved';
  L.innerHTML = `<div class="lh"><div class="sc" style="color:${ok ? 'var(--ok)' : 'var(--warn)'}">${fmt(mc)}<small>/${fmt(cur.n * cur.pts)}</small></div><div class="who"><b>${esc(s.name || 'เลขประจำตัว ' + item.sid)}</b><br><span style="color:${ok ? 'var(--ok)' : 'var(--warn)'}">${ok ? esc(s.room + ' เลขที่ ' + s.no) + ' · บันทึกแล้ว ✓' : esc(item.why || 'ตรวจทานก่อนบันทึก') + ' · เก็บไว้ตรวจเอง'}</span></div><button class="camEdit">แก้ใบนี้</button></div>
    <div class="mini">${item.ans.map((a, i) => { const k = cur.key[i]; return `<i class="${a === k ? 'ok' : a < 0 ? 'wa' : 'no'}"><b>${i + 1}</b>${a >= 0 ? TH[a] : a === -2 ? 'ซ้อน' : a === -3 ? '?' : '–'}</i>`; }).join('')}</div>`;
  const C = $('#cam'); C.classList.add('flash'); setTimeout(() => C.classList.remove('flash'), 350);
  hint('ดูคำตอบด้านล่าง แล้วเปลี่ยนแผ่นต่อไปได้เลย'); camTitle();
}
function captureKey(im) {
  const n = Math.min(maxNOf(kSheet()), Math.max(1, +$('#kN').value || 30));
  const r = OMR.read(im.g, im.w, im.h, tplOf(kForm()), { nq: n });
  if (!r.ok) { cam.stable = 0; hint('ยังอ่านไม่ได้ จัดกระดาษให้เรียบและมีแสงพอ'); return; }
  const ans = r.answers.slice(0, n), got = ans.filter(a => a >= 0).length;
  if (got < Math.min(3, n)) { cam.stable = 0; hint('ไม่พบคำตอบที่ระบายไว้ ตรวจว่าระบายเฉลยแล้ว'); return; }
  beep(true);
  kKey = ans.map(a => (a >= 0 && a < chOf(kForm()) ? a : -1)); renderKey(); closeCam();
  const miss = kKey.map((a, i) => a < 0 ? i + 1 : 0).filter(Boolean);
  msg(miss.length ? `อ่านเฉลยแล้ว ข้อ ${miss.join(', ')} ยังว่างหรือระบายซ้อน แตะเลือกเองก่อนบันทึก` : `อ่านเฉลยครบ ${n} ข้อแล้ว ตรวจทานแล้วกดบันทึกชุดข้อสอบ`, 5000);
  setTimeout(() => $('#kGrid').scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
}
function beep(ok) {
  try { navigator.vibrate && navigator.vibrate(ok ? 60 : [60, 80, 60]); } catch (e) { }
  try {
    const a = cam.actx; if (!a) return;
    const o = a.createOscillator(), g = a.createGain(); o.connect(g); g.connect(a.destination);
    o.frequency.value = ok ? 1250 : 520; g.gain.setValueAtTime(0.18, a.currentTime); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.18);
    o.start(); o.stop(a.currentTime + 0.2);
  } catch (e) { }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && cam.run) closeCam(); });

/* ---------- results ---------- */
function showStats(rows) {
  const tot = rows.filter(r => r.res).map(r => r.total), avg = tot.length ? tot.reduce((a, b) => a + b, 0) / tot.length : 0;
  $('#resStats').innerHTML = [['ตรวจแล้ว', `${tot.length}/${rows.length}`], ['เฉลี่ย', `${fmt(avg)}`], ['สูงสุด', tot.length ? fmt(Math.max(...tot)) : '–'], ['ต่ำสุด', tot.length ? fmt(Math.min(...tot)) : '–']]
    .map(([a, b]) => `<div><span class="mute">${a}</span><b>${b}</b></div>`).join('');
}
async function renderRes() {
  const ex = exById($('#resEx').value);
  if (!ex) { $('#resTbl').innerHTML = '<tbody><tr><td class="mute">ยังไม่มีชุดข้อสอบ</td></tr></tbody>'; $('#resStats').innerHTML = ''; $('#resBars').innerHTML = ''; return; }
  try { await loadResults(ex); ensureResults.for = ex.id; } catch (e) { msg('โหลดคะแนนไม่สำเร็จ'); return; }
  const rs = roomsOf(ex), sel = $('#resRoom').value;
  $('#resRoom').innerHTML = '<option value="">ทุกห้อง</option>' + rs.map(r => `<option value="${esc(r.name)}">${esc(r.name)}</option>`).join('');
  if (rs.some(r => r.name === sel)) $('#resRoom').value = sel;
  const room = $('#resRoom').value, rows = buildRows(ex, room);
  const done = rows.filter(r => r.res), full = ex.n * ex.pts + (ex.essayMax || 0);
  showStats(rows);
  $('#resCount').textContent = `เต็ม ${fmt(full)} คะแนน`;
  const es = ex.essayMax > 0;
  $('#resTbl').innerHTML = `<thead><tr><th>ห้อง</th><th>เลขที่</th><th>ชื่อ - สกุล</th><th class="num">ปรนัย</th>${es ? '<th class="num">อัตนัย</th>' : ''}<th class="num">รวม</th><th></th></tr></thead><tbody>` +
    rows.map(r => `<tr class="${r.res ? '' : 'miss'}"><td class="cr">${esc(r.room)}</td><td class="cn">${esc(r.no)}</td><td class="cm">${esc(r.name)}${r.res ? '' : ' · ยังไม่ตรวจ'}</td><td class="num cs" data-l="ปรนัย">${r.res ? fmt(r.res.mc) : ''}</td>${es ? `<td class="num cs" data-l="อัตนัย">${r.res ? `<input type="number" step="0.5" min="0" max="${ex.essayMax}" inputmode="decimal" data-rid="${esc(r.res.id)}" value="${r.res.essay ?? ''}" aria-label="คะแนนอัตนัย ${esc(r.name)}">` : ''}</td>` : ''}<td class="num cs" data-l="รวม"><b>${r.res ? fmt(r.total) : ''}</b></td><td class="ca" style="white-space:nowrap">${r.res && ex.owner === me.uid ? `<button class="ghost redit" data-rid="${esc(r.res.id)}" style="min-height:38px;padding:0 10px;margin-right:4px">แก้</button><button class="ghost rdel" data-rid="${esc(r.res.id)}" aria-label="ลบคะแนน ${esc(r.name)}" style="color:var(--red);min-height:38px;padding:0 10px;white-space:nowrap">ลบ</button>` : ''}</td></tr>`).join('') + '</tbody>';
  const it = itemStats(ex, done.map(r => r.res));
  $('#resBars').innerHTML = it.map((s, i) => `<div class="bar2"><span>ข้อ ${i + 1}</span><i class="${s.p < 0.3 ? 'lo' : ''}" style="width:${Math.max(2, s.p * 100)}%"></i><span>${Math.round(s.p * 100)}%</span></div>`).join('') || '<p class="mute">ยังไม่มีผลตรวจ</p>';
}
$('#resRoom').addEventListener('change', renderRes);
$('#resTbl').addEventListener('click', async e => {
  const ed = e.target.closest('.redit');
  if (ed) {
    const r = results.find(x => x.id === ed.dataset.rid), ex = r && exById(r.examId); if (!ex) return;
    LS.set('lastEx', ex.id); pinned = ex.id; bankEdit = null; $('#kEx').value = hasOpt('#kEx', ex.id) ? ex.id : ''; loadKeyForm();
    if (!cur || cur.id !== ex.id) pickScan(ex.id);
    ensureResults.for = ex.id;
    const it = { r: { ok: true }, ans: r.ans.slice(), sid: r.sid, essay: r.essay, done: true, st: 'กำลังแก้ไข' };
    queue.push(it); $$('nav button')[0].click(); openItem(it); return;
  }
  const b = e.target.closest('.rdel'); if (!b) return;
  if (!b.dataset.arm) { $$('#resTbl .rdel[data-arm]').forEach(x => { delete x.dataset.arm; x.textContent = 'ลบ'; x.style.background = ''; x.style.color = 'var(--red)'; }); b.dataset.arm = '1'; b.textContent = 'ยืนยันลบ'; b.style.background = 'var(--red)'; b.style.color = '#fff'; return; }
  const r = results.find(x => x.id === b.dataset.rid); if (!r) return;
  b.disabled = true;
  try { await api.delResult(r.id); results = results.filter(x => x.id !== r.id); const ex = exById(r.examId); if (ex && ex.owner === me.uid) bumpStat(ex, results); msg('ลบคะแนนของ ' + r.name + ' แล้ว'); } catch (err) { msg('ลบไม่สำเร็จ'); }
  renderRes();
});
$('#resTbl').addEventListener('change', async e => {
  const inp = e.target.closest('input[data-rid]'); if (!inp) return;
  const r = results.find(x => x.id === inp.dataset.rid), ex = r && exById(r.examId); if (!ex) return;
  if (ex.owner !== me.uid) { inp.value = r.essay ?? ''; msg('แก้ได้เฉพาะชุดข้อสอบของตัวเอง'); return; }
  const typed = parseFloat(inp.value);
  r.essay = inp.value === '' ? null : Math.min(ex.essayMax, Math.max(0, typed || 0));
  inp.value = r.essay ?? '';
  if (typed > ex.essayMax) msg(`อัตนัยเต็ม ${fmt(ex.essayMax)} คะแนน ปรับเป็น ${fmt(r.essay)} แล้ว`);
  const { id, ...rec } = r; api.putResult(id, rec).catch(() => msg('บันทึกไม่สำเร็จ'));
  bumpStat(ex, results);
  const tr = inp.closest('tr'); tr.querySelector('td:nth-last-child(2) b').textContent = fmt(r.mc + (r.essay || 0));
  showStats(buildRows(ex, $('#resRoom').value));
});
function buildRows(ex, room, rs = results) {
  const res = {}; rs.forEach(r => res[r.sid] = r);
  const rows = [];
  roomsOf(ex).filter(r => !room || r.name === room).forEach(r => r.students.forEach(s => { const x = res[s.id]; rows.push({ room: r.name, no: s.no, id: s.id, name: s.name, res: x, total: x ? x.mc + (x.essay || 0) : null }); }));
  rs.filter(r => !rows.some(w => w.id === r.sid) && (!room || r.room === room)).forEach(x => rows.push({ room: x.room, no: x.no, id: x.sid, name: x.name, res: x, total: x.mc + (x.essay || 0) }));
  return rows;
}
function itemStats(ex, rs) {
  if (!rs.length) return [];
  const sorted = [...rs].sort((a, b) => b.mc - a.mc), g = Math.max(1, Math.round(rs.length * 0.27)), hi = sorted.slice(0, g), lo = sorted.slice(-g);
  return Array.from({ length: ex.n }, (_, i) => {
    const ok = x => x.ans[i] === ex.key[i] ? 1 : 0;
    return { p: rs.reduce((a, x) => a + ok(x), 0) / rs.length, r: (hi.reduce((a, x) => a + ok(x), 0) - lo.reduce((a, x) => a + ok(x), 0)) / g, opt: Array.from({ length: chOf(ex) }, (_, k) => rs.filter(x => x.ans[i] === k).length), blank: rs.filter(x => x.ans[i] < 0).length };
  });
}

/* ---------- excel ---------- */
const XL = () => { if (typeof XLSX === 'undefined') { msg('กำลังโหลดตัวสร้าง Excel ลองอีกครั้ง'); return false; } return true; };
function examSheets(ex, rs) {
  const rows = buildRows(ex, '', rs), done = rows.filter(r => r.res), full = ex.n * ex.pts + (ex.essayMax || 0);
  const A = [[exLabel(ex)], [`ครูผู้สอน ${ex.ownerName || ''} · ภาคเรียน ${ex.term || ''} · คะแนนเต็ม ปรนัย ${fmt(ex.n * ex.pts)} + อัตนัย ${fmt(ex.essayMax || 0)} = ${fmt(full)}`], [],
    ['ห้อง', 'เลขที่', 'เลขประจำตัว', 'ชื่อ - สกุล', 'ตอบถูก (ข้อ)', 'ปรนัย', 'อัตนัย', 'รวม', 'หมายเหตุ']];
  rows.forEach(r => A.push([r.room, r.no, r.id, r.name, r.res ? r.res.right : '', r.res ? r.res.mc : '', r.res && r.res.essay != null ? r.res.essay : '', r.res ? r.total : '', r.res ? (ex.essayMax && r.res.essay == null ? 'ยังไม่กรอกอัตนัย' : '') : 'ไม่มีผลตรวจ']));
  const s1 = XLSX.utils.aoa_to_sheet(A); s1['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 11 }, { wch: 30 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 18 }];
  const B = [['ห้อง', 'เลขที่', 'ชื่อ - สกุล', ...Array.from({ length: ex.n }, (_, i) => 'ข้อ ' + (i + 1))], ['', '', 'เฉลย', ...ex.key.map(k => TH[k])]];
  done.forEach(r => B.push([r.room, r.no, r.name, ...r.res.ans.map((a, i) => a >= 0 ? (a === ex.key[i] ? TH[a] : TH[a] + ' ✗') : a === -2 ? 'ซ้อน' : '–')]));
  const C = [['ข้อ', 'เฉลย', ...TH.slice(0, chOf(ex)).map(t => 'ตอบ ' + t), 'ไม่ตอบ/ซ้อน', 'ค่าความยาก p', 'อำนาจจำแนก r', 'แปลผล']];
  itemStats(ex, done.map(r => r.res)).forEach((s, i) => C.push([i + 1, TH[ex.key[i]], ...s.opt, s.blank, +s.p.toFixed(2), +s.r.toFixed(2), (s.p < 0.2 ? 'ยากมาก' : s.p > 0.8 ? 'ง่ายมาก' : 'ความยากพอเหมาะ') + (s.r < 0.2 ? ' · ควรปรับปรุง' : ' · ใช้ได้')]));
  return { s1, B: XLSX.utils.aoa_to_sheet(B), C: XLSX.utils.aoa_to_sheet(C), done, rows };
}
function examBook(ex) {
  const wb = XLSX.utils.book_new(), s = examSheets(ex, results);
  XLSX.utils.book_append_sheet(wb, s.s1, 'คะแนน'); XLSX.utils.book_append_sheet(wb, s.B, 'คำตอบรายข้อ'); XLSX.utils.book_append_sheet(wb, s.C, 'วิเคราะห์ข้อสอบ');
  return wb;
}
const safeName = t => t.replace(/[^\p{L}\p{M}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim();
const toFile = (wb, name) => new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
function download(file) { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
async function share(file, title) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title }); } catch (e) { } return; }
  download(file); msg('เครื่องนี้แชร์ไฟล์ตรงไม่ได้ ดาวน์โหลดไฟล์ให้แล้ว', 4000);
}
const curResEx = () => exById($('#resEx').value);
$('#xDl').addEventListener('click', () => { const ex = curResEx(); if (ex && XL()) download(toFile(examBook(ex), safeName('คะแนน ' + exLabel(ex)) + '.xlsx')); });
$('#xShare').addEventListener('click', () => { const ex = curResEx(); if (ex && XL()) share(toFile(examBook(ex), safeName('คะแนน ' + exLabel(ex)) + '.xlsx'), exLabel(ex)); });
$('#xSgs').addEventListener('click', () => {
  const ex = curResEx(); if (!ex) return;
  const rs = roomsOf(ex), room = $('#resRoom').value || (rs.length === 1 ? rs[0].name : '');
  if (!room) { msg('เลือกห้องก่อน (SGS กรอกทีละกลุ่ม/ห้อง)', 4000); $('#resRoom').focus(); return; }
  const rows = buildRows(ex, room).sort((a, b) => (+a.no || 0) - (+b.no || 0));
  $('#sgsT').textContent = `${exLabel(ex)} · ${room}`;
  $('#sgsL').innerHTML = rows.map(r => `<div class="sg${r.res ? '' : ' miss'}"><span class="no">${esc(r.no)}</span><span class="nm">${esc(r.name)}</span><b>${r.res ? fmt(r.total) : '<small style="font-size:13px;font-weight:500">เว้นว่าง</small>'}</b></div>`).join('');
  $('#sgs').classList.remove('hide'); document.body.style.overflow = 'hidden';
});
const BOOKMARK = "javascript:(function(){var s=document.createElement('script');s.src='https://ddawsin.github.io/pyw-exam/sgs.js?t='+Date.now();document.body.appendChild(s);})();";
$('#xSgsSend').addEventListener('click', async () => {
  const ex = curResEx(); if (!ex) return;
  const rows = buildRows(ex, '');
  const title = `${ex.title} ${ex.code || ''} ${ex.subject || ''} ม.${ex.grade}`.replace(/\|/g, ' ');
  const txt = ['PYW-SGS', title, fmt(ex.n * ex.pts + (ex.essayMax || 0)), ...rows.map(r => `${r.id}:${r.res ? fmt(r.total) : ''}`)].join('|');
  try { await navigator.clipboard.writeText(txt); msg(`คัดลอกคะแนน ${rows.filter(r => r.res).length} คนแล้ว เปิดหน้า SGS แล้วกดปุ่มลัด "กรอก SGS"`, 6000); }
  catch (e) { msg('คัดลอกไม่ได้'); }
});
$('#xSgsBm').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(window.SGS_BM || BOOKMARK); msg('คัดลอกโค้ดปุ่มลัดแล้ว ทำตามขั้นตอนต่อได้เลย', 4000); } catch (e) { msg('คัดลอกไม่ได้'); }
});
$('#sgsX').addEventListener('click', () => { $('#sgs').classList.add('hide'); document.body.style.overflow = ''; });
$('#xCopy').addEventListener('click', async () => {
  const ex = curResEx(); if (!ex) return;
  const room = $('#resRoom').value, rows = buildRows(ex, room);
  const txt = [exLabel(ex) + (room ? ' ' + room : ''), ['ห้อง', 'เลขที่', 'ชื่อ', 'ปรนัย', 'อัตนัย', 'รวม'].join('\t'),
    ...rows.map(r => [r.room, r.no, r.name, r.res ? fmt(r.res.mc) : '', r.res && r.res.essay != null ? r.res.essay : '', r.res ? fmt(r.total) : 'ขาด'].join('\t'))].join('\n');
  try { await navigator.clipboard.writeText(txt); msg('คัดลอกแล้ว วางใน LINE หรือ Google Sheets ได้เลย'); } catch (e) { msg('คัดลอกไม่ได้'); }
});

/* ---------- exam / answer key editor ---------- */
let kKey = [];
function kRoomsRender(sel) {
  const g = +$('#kGrade').value, rs = rooms.filter(r => +r.grade === g);
  $('#kRooms').innerHTML = rs.map(r => `<label><input type="checkbox" value="${esc(r.id)}" ${!sel || !sel.length || sel.includes(r.id) ? 'checked' : ''}>${esc(r.name)} <span class="mute">${r.students.length} คน</span></label>`).join('') || '<span class="mute">ยังไม่มีรายชื่อนักเรียนชั้นนี้ (หัวหน้างานวัดผลนำเข้าได้ที่แท็บผู้ดูแล)</span>';
}
let bankEdit = null;   // shared set being corrected by an admin
function loadKeyForm() {
  const ex = bankEdit || exById($('#kEx').value);
  $('#kTitle').value = ex ? ex.title || '' : ''; $('#kSubj').value = ex ? ex.subject || '' : ''; $('#kCode').value = ex ? ex.code || '' : '';
  $('#kGrade').value = ex ? ex.grade : (LS.get('lastGrade') || 1);
  $('#kSheet').value = ex && ex.sheet === SHEET100 ? SHEET100 : 'std'; $('#kCh').value = String(chOf(ex && ex.sheet === SHEET100 ? ex : { sheet: SHEET100 })); kSheetUI();
  $('#kN').value = ex ? ex.n : 30; $('#kPts').value = ex ? ex.pts : 1; $('#kEs').value = ex ? ex.essayMax || 0 : 0;
  kKey = ex ? ex.key.slice() : []; renderKey(); kRoomsRender(ex ? ex.rooms : null);
  $('#kDel').classList.toggle('hide', !ex || !!bankEdit); $('#kDelBox').classList.add('hide');
  $('#kShareBox').classList.toggle('hide', !(isAdmin && ex && !ex.bankId && !bankEdit));
  $('#kShare').textContent = ex && bank.some(b => b.id === 'bank_' + ex.id) ? 'อัปเดตชุดข้อสอบกลางให้ตรงกับชุดนี้' : 'แชร์เป็นชุดข้อสอบกลาง ให้ครูทุกคนเลือกใช้';
  $('#kBankNote').classList.toggle('hide', !(bankEdit || (ex && ex.bankId)));
  $('#kBankNote').innerHTML = bankEdit ? `<b>กำลังแก้ชุดข้อสอบกลาง ${esc(bankName(bankEdit))}</b> บันทึกแล้วคะแนนของครูทุกคนจะคิดใหม่เมื่อเปิดแอปครั้งถัดไป` : 'ชุดนี้มาจากชุดข้อสอบกลาง' + (isAdmin ? ' แก้เฉลยได้ที่แท็บผู้ดูแล' : ' ถ้าเฉลยผิดแจ้งงานวัดผล');
  ['#kGrade', '#kSheet'].forEach(q => $(q).disabled = !!bankEdit);
  $('#kSave').textContent = bankEdit ? 'บันทึกชุดข้อสอบกลาง' : 'บันทึกชุดข้อสอบ'; $('#kSave').disabled = !!(ex && ex.bankId);
}
$('#kGrade').addEventListener('change', () => kRoomsRender(null));
function kSheetUI() {
  const big = kSheet() === SHEET100, mx = maxNOf(kSheet());
  $('#kChBox').classList.toggle('hide', !big);
  $('#kN').max = mx; $('#kNLbl').textContent = `จำนวนข้อปรนัย (สูงสุด ${mx})`;
  if (+$('#kN').value > mx) $('#kN').value = mx;
}
function renderKey() {
  const f = kForm(), n = Math.min(maxNOf(f.sheet), Math.max(1, +$('#kN').value || 30)), ch = chOf(f);
  while (kKey.length < n) kKey.push(-1); kKey.length = n;
  kKey = kKey.map(a => (a >= ch ? -1 : a));
  $('#kGrid').innerHTML = kKey.map((a, i) => `<div class="kr"><span>${i + 1}</span>${TH.slice(0, ch).map((t, k) => `<button data-i="${i}" data-k="${k}" class="${a === k ? 'on' : ''}" aria-label="ข้อ ${i + 1} ${t}" aria-pressed="${a === k}">${t}</button>`).join('')}</div>`).join('');
  const c = TH.slice(0, ch).map((t, k) => kKey.filter(a => a === k).length);
  $('#kDist').textContent = '· ' + TH.slice(0, ch).map((t, k) => `${t} ${c[k]}`).join(' · ');
}
$('#kSheet').addEventListener('change', () => { kSheetUI(); renderKey(); });
$('#kCh').addEventListener('change', renderKey);
$('#kN').addEventListener('input', renderKey);
$('#kGrid').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; kKey[+b.dataset.i] = +b.dataset.k; renderKey(); });
$('#kNew').addEventListener('click', () => { bankEdit = null; $('#kEx').value = ''; loadKeyForm(); $('#kTitle').focus(); });
$('#kScan').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const im = await loadImage(f), r = OMR.read(im.g, im.w, im.h, tplOf(kForm()), { nq: Math.min(maxNOf(kSheet()), +$('#kN').value || 30) });
  if (!r.ok) { msg('อ่านกระดาษไม่ได้ ถ่ายใหม่ให้เห็น 4 มุม'); return; }
  kKey = r.answers.map(a => (a >= 0 && a < chOf(kForm()) ? a : -1)); renderKey();
  msg(kKey.includes(-1) ? 'อ่านเฉลยแล้ว มีบางข้อว่าง ตรวจสอบก่อนบันทึก' : 'อ่านเฉลยครบแล้ว ตรวจแล้วกดบันทึก', 3500);
});
async function rescore(ex, strict) {
  const rs = await api.listResults(ex.id, me.uid).catch(e => { if (strict) throw e; return []; });
  let k = 0;
  for (const r of rs) {
    if (!r.ans) continue;
    const { c, mc } = scoreOf(ex, r.ans);
    if (c === r.right && mc === r.mc) continue;
    r.right = c; r.mc = mc;
    const { id: rid, ...rec } = r;
    await api.putResult(rid, rec); k++;
  }
  if (k) { bumpStat(ex, rs); if (ensureResults.for === ex.id) ensureResults.for = null; }
  return k;
}
$('#kSave').addEventListener('click', async () => {
  const title = $('#kTitle').value.trim(), subject = $('#kSubj').value.trim(), code = $('#kCode').value.trim();
  if (!title || !subject) { msg('กรอกชื่อการสอบและชื่อวิชาก่อน'); return; }
  if (kKey.includes(-1)) { msg(`ยังไม่ได้เลือกเฉลยข้อ ${kKey.indexOf(-1) + 1}`); return; }
  if (bankEdit) {
    const { id, ...v } = bankEdit; $('#kSave').disabled = true;
    try {
      await api.putRoom(id, { ...v, title, subject, code, n: kKey.length, pts: +$('#kPts').value || 1, essayMax: +$('#kEs').value || 0, key: kKey.slice(), by: myName, updatedAt: Date.now() });
      bankEdit = null; await loadAll(); loadKeyForm(); msg('บันทึกชุดข้อสอบกลางแล้ว', 3500);
    } catch (e) { console.error(e); $('#kSave').disabled = false; msg('บันทึกไม่สำเร็จ'); }
    return;
  }
  const old = exById($('#kEx').value), grade = +$('#kGrade').value;
  const sel = $$('#kRooms input:checked').map(i => i.value), allR = rooms.filter(r => +r.grade === grade).map(r => r.id);
  const id = old ? old.id : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ex = { ...(old || {}), owner: me.uid, ownerName: myName, ownerEmail: me.email, term: old ? old.term : term(), title, subject, code, grade, rooms: sel.length === allR.length ? [] : sel,
    n: kKey.length, pts: +$('#kPts').value || 1, essayMax: +$('#kEs').value || 0, key: kKey.slice(), ...kForm(), updatedAt: Date.now(), createdAt: old ? old.createdAt : Date.now() };
  delete ex.id;
  $('#kSave').disabled = true;
  try {
    await api.putExam(id, ex); LS.set('lastEx', id); LS.set('lastGrade', grade);
    // answer key, points or number of questions changed: re-score every sheet already saved for this exam
    let k = 0;
    if (old && (JSON.stringify(old.key) !== JSON.stringify(ex.key) || old.pts !== ex.pts || old.n !== ex.n)) k = await rescore({ ...ex, id });
    await loadAll();
    msg(k ? `บันทึกชุดข้อสอบแล้ว · คำนวณคะแนนใหม่ตามเฉลยใหม่ ${k} คน` : 'บันทึกชุดข้อสอบแล้ว ไปที่แท็บตรวจได้เลย', k ? 5000 : 2500);
  }
  catch (e) { console.error(e); msg('บันทึกไม่สำเร็จ'); }
  $('#kSave').disabled = !!(exById($('#kEx').value) || {}).bankId;
});
$('#kShare').addEventListener('click', async () => {
  const ex = exById($('#kEx').value); if (!ex || !isAdmin) return;
  const id = 'bank_' + ex.id, old = bank.find(b => b.id === id);
  try {
    await api.putRoom(id, { kind: 'bank', name: 'ชุดข้อสอบกลาง', students: [], title: ex.title, subject: ex.subject, code: ex.code || '', grade: ex.grade, term: ex.term, n: ex.n, pts: ex.pts, essayMax: ex.essayMax || 0, key: ex.key.slice(), sheet: ex.sheet || 'std', ch: ex.ch || 4, report: (old && old.report) || '', mode: old ? bankMode(old) : 'open', openAt: (old && old.openAt) || 0, closeAt: (old && old.closeAt) || 0, by: myName, updatedAt: Date.now() });
    await loadAll(); msg(old && !bankOpen(bank.find(b => b.id === id)) ? 'อัปเดตแล้ว ชุดนี้ยังปิดอยู่ เปิดได้ที่แท็บผู้ดูแล' : 'ครูทุกคนเลือกชุดนี้ได้แล้วในหน้า "ตรวจ"', 4000);
  } catch (e) { console.error(e); msg('แชร์ไม่สำเร็จ'); }
});
let delIds = [];
$('#kDel').addEventListener('click', async () => {
  const ex = exById($('#kEx').value); if (!ex) return;
  delIds = (await api.listResults(ex.id, me.uid).catch(() => [])).map(r => r.id);
  $('#kDelTxt').textContent = `ลบ "${exLabel(ex)}"` + (delIds.length ? ` พร้อมคะแนนนักเรียน ${delIds.length} คน` : '') + ' ? ลบแล้วกู้คืนไม่ได้';
  $('#kDelBox').classList.remove('hide'); $('#kDelNo').focus();
});
$('#kDelNo').addEventListener('click', () => $('#kDelBox').classList.add('hide'));
$('#kDelYes').addEventListener('click', async () => {
  const ex = exById($('#kEx').value); if (!ex) return;
  $('#kDelYes').disabled = true;
  try {
    await api.delResults(delIds); await api.delExam(ex.id);
    if (cur && cur.id === ex.id) { queue = []; active = null; renderQueue(); $('#review').classList.add('hide'); ensureResults.for = null; }
    LS.set('lastEx', null); await loadAll(); msg('ลบชุดข้อสอบแล้ว');
  } catch (e) { msg('ลบไม่สำเร็จ'); }
  $('#kDelYes').disabled = false; $('#kDelBox').classList.add('hide');
});

/* ---------- admin ---------- */
let allEx = [], allow = [];
async function renderAdmin() {
  if (!isAdmin) return;
  renderRooms(); renderAllow();
  try { [allEx, allow] = await Promise.all([api.listAllExams(), api.listAllow()]); } catch (e) { msg('โหลดข้อมูลผู้ดูแลไม่สำเร็จ'); return; }
  renderAllow();
  const terms = [...new Set([term(), ...allEx.map(e => e.term).filter(Boolean)])];
  const sel = $('#aTermSel').value || term();
  $('#aTermSel').innerHTML = terms.map(t => `<option>${esc(t)}</option>`).join(''); $('#aTermSel').value = terms.includes(sel) ? sel : term();
  renderDash();
}
$('#aTermSel').addEventListener('change', renderDash);
$('#aRefresh').addEventListener('click', renderAdmin);
function renderDash() {
  const T = $('#aTermSel').value, list = allEx.filter(e => (e.term || '') === T && (!e.bankId || (e.stat && e.stat.n) || (bankOf(e) && nowTerm(e) && bankOpen(bankOf(e)))));   // untouched copies of closed sets are noise
  const teachers = allow.map(a => ({ name: a.name, email: a.id }));
  list.forEach(e => { if (!teachers.some(t => t.email === e.ownerEmail)) teachers.push({ name: e.ownerName, email: e.ownerEmail }); });
  const rowsHtml = teachers.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th')).map(t => {
    const ex = list.filter(e => e.ownerEmail === t.email).sort((a, b) => a.grade - b.grade);
    const head = `<tr class="tg"><td colspan="4">${esc(t.name)}</td></tr>`;
    if (!ex.length) return head + `<tr><td colspan="4"><span class="pill r">ยังไม่มีชุดข้อสอบในภาคเรียนนี้</span></td></tr>`;
    return head + ex.map(e => {
      const total = roomsOf(e).reduce((a, r) => a + r.students.length, 0), n = e.stat ? e.stat.n : 0;
      const cls = total && n >= total ? 'g' : n ? 'o' : 'r';
      return `<tr><td>${esc((e.code ? e.code + ' ' : '') + (e.subject || ''))}<br><span class="mute">${esc(e.title)} · ม.${e.grade}</span></td><td><span class="pill ${cls}">${n}/${total}</span>${e.stat && e.stat.essayMissing ? `<br><span class="mute">อัตนัยค้าง ${e.stat.essayMissing}</span>` : ''}</td><td class="num">${e.stat && e.stat.n ? fmt(e.stat.avg) : '–'}</td><td><button class="link aOpen" data-id="${esc(e.id)}">ดู</button></td></tr>`;
    }).join('');
  }).join('');
  $('#aTbl').innerHTML = `<thead><tr><th>วิชา</th><th>ตรวจแล้ว</th><th class="num">เฉลี่ย</th><th></th></tr></thead><tbody>${rowsHtml || '<tr><td class="mute">ยังไม่มีข้อมูล</td></tr>'}</tbody>`;
}
$('#aTbl').addEventListener('click', e => {
  const b = e.target.closest('.aOpen'); if (!b) return;
  const ex = allEx.find(x => x.id === b.dataset.id); if (!ex) return;
  if (!exById(ex.id)) exams.push(ex);
  $('#resEx').insertAdjacentHTML('beforeend', [...$('#resEx').options].some(o => o.value === ex.id) ? '' : `<option value="${esc(ex.id)}">${esc(ex.ownerName + ' · ' + exLabel(ex))}</option>`);
  $('#resEx').value = ex.id; $$('nav button')[1].click();
});
async function schoolBook() {
  const T = $('#aTermSel').value, list = allEx.filter(e => (e.term || '') === T).sort((a, b) => (a.grade - b.grade) || (a.ownerName || '').localeCompare(b.ownerName || '', 'th'));
  const wb = XLSX.utils.book_new(), S = [[`สรุปผลการตรวจข้อสอบ โรงเรียนปัญญาวุธ ภาคเรียน ${T}`], [], ['ครูผู้สอน', 'ชื่อการสอบ', 'รหัสวิชา', 'วิชา', 'ชั้น', 'นักเรียน', 'ตรวจแล้ว', 'ยังไม่ตรวจ', 'เฉลี่ย', 'สูงสุด', 'ต่ำสุด', 'คะแนนเต็ม', 'แผ่นงาน']];
  const used = new Set(['สรุป']);
  const timeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
  const all = await Promise.all(list.map(ex => timeout(api.listResultsAdmin(ex.id), 20000)));
  for (const [ix, ex] of list.entries()) {
    const rs = all[ix], s = examSheets(ex, rs), tot = s.done.map(r => r.total);
    let nm = safeName(`ม${ex.grade} ${ex.code || ex.subject} ${ex.title}`).slice(0, 28).trim() || 'ชุด'; let k = 2; const base = nm; while (used.has(nm)) nm = (base.slice(0, 25) + ' ' + k++); used.add(nm);
    XLSX.utils.book_append_sheet(wb, s.s1, nm);
    S.push([ex.ownerName, ex.title, ex.code, ex.subject, 'ม.' + ex.grade, s.rows.length, s.done.length, s.rows.length - s.done.length, tot.length ? +(tot.reduce((a, b) => a + b, 0) / tot.length).toFixed(2) : '', tot.length ? Math.max(...tot) : '', tot.length ? Math.min(...tot) : '', ex.n * ex.pts + (ex.essayMax || 0), nm]);
  }
  const ws = XLSX.utils.aoa_to_sheet(S); ws['!cols'] = [{ wch: 24 }, { wch: 22 }, { wch: 10 }, { wch: 20 }, { wch: 6 }, { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, ws, 'สรุป');
  wb.SheetNames.unshift(wb.SheetNames.pop());
  return toFile(wb, safeName(`คะแนนทั้งโรงเรียน ภาคเรียน ${T.replace('/', '-')}`) + '.xlsx');
}
// iPhone only allows share/download straight after a tap, so: tap 1 builds the file, tap 2 hands it over
let schoolFile = null;
async function schoolExport(doShare) {
  if (!XL()) return;
  const b = doShare ? $('#aShare') : $('#aXls'), label = doShare ? 'แชร์ไฟล์' : 'Excel คะแนนทั้งโรงเรียน';
  if (schoolFile && Date.now() - schoolFile.at < 120000 && schoolFile.term === $('#aTermSel').value) {
    const f = schoolFile.file; schoolFile = null;
    $('#aXls').textContent = 'Excel คะแนนทั้งโรงเรียน'; $('#aShare').textContent = 'แชร์ไฟล์';
    if (doShare) share(f, 'คะแนนทั้งโรงเรียน'); else download(f);
    return;
  }
  $('#aXls').disabled = $('#aShare').disabled = true; b.textContent = 'กำลังรวมคะแนน…';
  try {
    schoolFile = { file: await schoolBook(), at: Date.now(), term: $('#aTermSel').value };
    $('#aXls').textContent = 'ไฟล์พร้อมแล้ว · แตะเพื่อดาวน์โหลด'; $('#aShare').textContent = 'ไฟล์พร้อมแล้ว · แตะเพื่อแชร์';
    msg('รวมคะแนนเสร็จแล้ว แตะปุ่มอีกครั้งเพื่อดาวน์โหลดหรือแชร์', 4000);
  } catch (e) {
    console.error(e); schoolFile = null; b.textContent = label;
    msg(e && e.message === 'timeout' ? 'อินเทอร์เน็ตช้า รวมคะแนนไม่ทัน ลองอีกครั้ง' : 'สร้างไฟล์ไม่สำเร็จ ลองอีกครั้ง', 4000);
  }
  $('#aXls').disabled = $('#aShare').disabled = false;
}
$('#aXls').addEventListener('click', () => schoolExport(false));
$('#aShare').addEventListener('click', () => schoolExport(true));

/* shared sets: admin list, unlock, delete, screening summary */
let bankPanel = null;   // the set whose schedule is being edited
const SEG = [['off', 'ปิด'], ['auto', 'ตั้งเวลา'], ['open', 'เปิด']];
const segHtml = (attr, mode, name) => `<div class="seg" role="group" aria-label="${esc(name)}">${SEG.map(([m, t]) => `<button ${attr} data-m="${m}" class="${mode === m ? 'on ' + m : ''}" aria-pressed="${mode === m}">${t}</button>`).join('')}</div>`;
const toLocal = t => (t ? new Date(t + 7 * 36e5).toISOString().slice(0, 16) : ''), fromLocal = v => (v ? Date.parse(v + ':00+07:00') : 0);   // always Thai time
const stateText = b => { const s = bankState(b); return s === 'open' ? 'ครูใช้ได้อยู่' + (bankMode(b) === 'auto' && b.closeAt ? ' · ปิดเอง ' + when(b.closeAt) : '') : s === 'wait' ? 'เปิดเอง ' + when(b.openAt) : bankMode(b) === 'auto' && b.openAt ? 'ครบเวลาแล้ว ปิดอยู่' : 'ปิดอยู่ ครูไม่เห็น'; };
// a grade opened by hand may have lost its time: borrow the one most of its set uses
const guessAt = b => { if (b.openAt) return b.openAt; const n = {}; bankNow().filter(x => x.title === b.title && x.openAt).forEach(x => n[x.openAt] = (n[x.openAt] || 0) + 1); const k = Object.keys(n).sort((a, c) => n[c] - n[a])[0]; return k ? +k : 0; };
const bankSets = () => { const g = {}; bankNow().forEach(b => (g[b.title] = g[b.title] || []).push(b)); return Object.values(g).sort((a, b) => a.every(x => bankState(x) === 'off') - b.every(x => bankState(x) === 'off')); };
function renderBankAdmin() {
  const G = bankSets(), kept = new Set($$('#bList details[open]').map(d => d.dataset.t));
  $('#bList').innerHTML = G.length ? G.map((g, i) => {
    const c = s => g.filter(b => bankState(b) === s).length, sum = [[c('open'), 'เปิดอยู่'], [c('wait'), 'รอเวลา'], [c('off'), 'ปิด']].filter(x => x[0]).map(x => `${x[1]} ${x[0]}`).join(' · '), modes = new Set(g.map(bankMode));
    return `<div class="bset"><div class="bh"><div><b>${esc(g[0].title)}</b><span class="mute">${sum}</span></div>${segHtml(`data-all="${i}"`, modes.size === 1 ? [...modes][0] : '', 'ทุกชั้น ' + g[0].title)}</div>
    <details data-t="${esc(g[0].title)}" ${kept.has(g[0].title) || g.some(b => b.id === bankPanel) ? 'open' : ''}><summary>แยกทีละชั้น · ดูเฉลย</summary>${g.map(b => `<div class="br"><div class="bl"><b>ม.${b.grade}</b><span class="mute">${stateText(b)}</span></div>${segHtml(`data-one="${esc(b.id)}"`, bankMode(b), bankName(b))}${bankPanel === b.id ? `<div class="bp">
      <label>เปิดเอง<input type="datetime-local" class="pO" value="${toLocal(guessAt(b))}"></label><label>ปิดเอง (ไม่บังคับ)<input type="datetime-local" class="pC" value="${toLocal(b.closeAt)}"></label>
      <button class="bpS" data-id="${esc(b.id)}">บันทึกเวลา</button><button class="ghost bpX">ยกเลิก</button></div>` : ''}<div class="bx"><button class="link bEdit" data-id="${esc(b.id)}">ดู/แก้เฉลย</button><button class="link bDel" data-id="${esc(b.id)}" style="color:var(--red)">ลบ</button></div></div>`).join('')}</details></div>`;
  }).join('') : '<p class="mute" style="margin:0">ภาคเรียนนี้ยังไม่มีชุดข้อสอบกลาง</p>';
  $('#bRep').classList.toggle('hide', !bankNow().some(b => b.report === 'rw'));
}
async function saveBank(list, make, done) {
  try {
    await Promise.all(list.map(async b => { const v = { ...b, ...make(b) }, { id, ...rec } = v; await api.putRoom(id, rec); Object.assign(b, v); }));
    msg(done, 3500);
  } catch (e) { console.error(e); msg('บันทึกไม่ครบ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', 4000); }
  bankPanel = null; renderBankAdmin(); if (idle()) pickScan(cur && cur.id); else renderBank();
  fillExamSelects(); renderDash();
}
$('#bList').addEventListener('click', async e => {
  const el = e.target.closest('button'); if (!el) return;
  if (el.dataset.all !== undefined) {
    const g = bankSets()[+el.dataset.all], m = el.dataset.m;
    if (m === 'auto' && g.some(b => !guessAt(b))) { bankPanel = g.find(b => !guessAt(b)).id; renderBankAdmin(); msg('ตั้งเวลาของชั้นแรกก่อน แล้วแตะ "ตั้งเวลา" ของทุกชั้นอีกครั้ง', 4000); return; }
    $$('#bList .seg button').forEach(x => x.disabled = true);
    await saveBank(g, b => (m === 'auto' ? { mode: m, openAt: guessAt(b) } : { mode: m }), m === 'off' ? 'ปิดทุกชั้นแล้ว ครูไม่เห็นชุดนี้ คะแนนยังอยู่ครบ' : m === 'open' ? 'เปิดทุกชั้นแล้ว' : 'ทุกชั้นเปิดเองตามเวลาแล้ว'); return;
  }
  if (el.dataset.one !== undefined) {
    const b = bank.find(x => x.id === el.dataset.one), m = el.dataset.m; if (!b) return;
    if (m === 'auto') { bankPanel = b.id; renderBankAdmin(); return; }
    $$('#bList .seg button').forEach(x => x.disabled = true);
    await saveBank([b], () => ({ mode: m }), m === 'off' ? `ปิด ม.${b.grade} แล้ว คะแนนยังอยู่ครบ` : `เปิด ม.${b.grade} แล้ว`); return;
  }
  if (el.classList.contains('bpX')) { bankPanel = null; renderBankAdmin(); return; }
  const b = bank.find(x => x.id === el.dataset.id); if (!b) return;
  if (el.classList.contains('bpS')) {
    const o = fromLocal($('#bList .pO').value), c = fromLocal($('#bList .pC').value);
    if (!o) { msg('เลือกวันและเวลาที่จะเปิด'); return; } if (c && c <= o) { msg('เวลาปิดต้องอยู่หลังเวลาเปิด'); return; }
    el.disabled = true; await saveBank([b], () => ({ mode: 'auto', openAt: o, closeAt: c }), `ตั้งเวลา ม.${b.grade} แล้ว`); return;
  }
  if (el.classList.contains('bEdit')) { $('nav button[data-t=tKey]').click(); $('#kEx').value = ''; bankEdit = b; loadKeyForm(); return; }
  if (!el.dataset.arm) { el.dataset.arm = 1; el.textContent = 'ยืนยันลบ'; el.style.background = 'var(--red)'; el.style.color = '#fff'; return; }
  el.disabled = true;
  try { await api.delRoom(b.id); await loadAll(); msg('ลบชุดกลางแล้ว (คะแนนที่ครูตรวจไว้ยังอยู่)', 4000); }
  catch (err) { console.error(err); el.disabled = false; msg('ลบไม่สำเร็จ'); }
});
// screening workbook: reading scores from every teacher's scans, blank writing columns that add up and grade themselves
const RW = [['การตั้งชื่อเรื่อง', 5], ['เนื้อหา', 15], ['การใช้ภาษา', 4], ['ความเรียบร้อย', 3], ['การเขียนสะกดคำ', 5]];
async function screeningBook() {
  const L = bankNow().filter(b => b.report === 'rw'), all = (await api.listAllExams()).filter(e => L.some(b => b.id === e.bankId)), best = {};
  for (const ex of all) for (const r of await api.listResultsAdmin(ex.id)) { const o = best[r.sid]; if (!STU[r.sid] || +STU[r.sid].grade !== +ex.grade) continue; if (!o || r.at > o.at) best[r.sid] = r; }
  const wb = XLSX.utils.book_new(), S = [[`สรุปผลการคัดกรองความสามารถในการอ่านและการเขียน ภาคเรียนที่ ${term()}`], ['โรงเรียนปัญญาวุธ'], [], ['ชั้น', 'นักเรียน', 'มีคะแนนอ่าน', 'มีคะแนนเขียน', 'ดีมาก', 'ดี', 'พอใช้', 'ปรับปรุง']];
  const lvl = (c, max) => `IF(${c}/${max}>=0.75,"ดีมาก",IF(${c}/${max}>=0.5,"ดี",IF(${c}/${max}>=0.25,"พอใช้","ปรับปรุง")))`, sheets = [];
  for (const rm of rooms.filter(r => L.some(b => +b.grade === +r.grade))) {
    const b = L.find(x => +x.grade === +rm.grade), full = b.n * b.pts;
    const A = [[`แบบสรุปผลการคัดกรองความสามารถในการอ่านและการเขียน ชั้น ${rm.name} ภาคเรียนที่ ${term()}`], ['กรอกเฉพาะช่องคะแนนการเขียน 5 ช่อง ระบบรวมคะแนนและแปลผลให้เอง'], [],
      ['เลขที่', 'เลขประจำตัว', 'ชื่อ - สกุล', `การอ่าน (${full})`, 'แปลผลอ่าน', ...RW.map(r => `${r[0]} (${r[1]})`), 'รวมเขียน (32)', 'แปลผลเขียน', `รวม 2 ฉบับ (${full + 32})`, 'แปลผลรวม']];
    const st = rm.students.slice().sort((a, c) => a.no - c.no), f0 = 5, f1 = 4 + st.length;
    st.forEach((s, i) => { const n = f0 + i, r = best[s.id];
      A.push([s.no, s.id, s.name, r ? r.mc : null, { t: 's', v: '', f: `IF(D${n}="","",${lvl('D' + n, full)})` }, null, null, null, null, null,
        { t: 's', v: '', f: `IF(COUNT(F${n}:J${n})<5,"",SUM(F${n}:J${n}))` }, { t: 's', v: '', f: `IF(K${n}="","",${lvl('K' + n, 32)})` },
        { t: 's', v: '', f: `IF(OR(D${n}="",K${n}=""),"",D${n}+K${n})` }, { t: 's', v: '', f: `IF(M${n}="","",${lvl('M' + n, full + 32)})` }]); });
    const ws = XLSX.utils.aoa_to_sheet(A), sn = rm.name.replace('/', '-').replace('ม.', 'ม');
    ws['!cols'] = [6, 11, 28, 11, 11, 15, 11, 13, 14, 17, 12, 12, 14, 11].map(w => ({ wch: w })); sheets.push([ws, sn]);
    const q = `'${sn}'!`, cnt = v => ({ t: 'n', f: `COUNTIF(${q}N${f0}:N${f1},"${v}")` });
    S.push([rm.name, st.length, { t: 'n', f: `COUNT(${q}D${f0}:D${f1})` }, { t: 'n', f: `COUNT(${q}K${f0}:K${f1})` }, cnt('ดีมาก'), cnt('ดี'), cnt('พอใช้'), cnt('ปรับปรุง')]);
  }
  const last = S.length; S.push(['รวม', ...'BCDEFGH'.split('').map(c => ({ t: 'n', f: `SUM(${c}5:${c}${last})` }))]);
  const s0 = XLSX.utils.aoa_to_sheet(S); s0['!cols'] = [10, 10, 14, 14, 9, 9, 9, 10].map(w => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, s0, 'สรุป'); sheets.forEach(([w, n]) => XLSX.utils.book_append_sheet(wb, w, n));
  return wb;
}
let repFile = null;   // built on the first tap, saved or shared on the second (phones need a fresh tap to share)
$('#bRep').addEventListener('click', async () => {
  const b = $('#bRep'); if (!XL()) return;
  if (repFile) { const f = repFile; repFile = null; b.textContent = 'สรุปผลคัดกรองอ่าน-เขียน (Excel)'; share(f, 'สรุปผลคัดกรอง'); return; }
  b.disabled = true; b.textContent = 'กำลังรวมคะแนน…';
  try { repFile = toFile(await screeningBook(), safeName('สรุปผลคัดกรองการอ่านการเขียน ' + term().replace('/', '-')) + '.xlsx'); b.textContent = 'ไฟล์พร้อมแล้ว · แตะเพื่อบันทึกหรือแชร์'; }
  catch (e) { console.error(e); b.textContent = 'สรุปผลคัดกรองอ่าน-เขียน (Excel)'; msg('สร้างไฟล์ไม่สำเร็จ ลองอีกครั้ง'); }
  b.disabled = false;
});

function renderAllow() {
  const ad = adminsOf();
  const role = a => a.id === cfg.adminEmail ? 'owner' : ad.includes(a.id) ? 'admin' : 'teacher';
  const rank = { owner: 0, admin: 1, teacher: 2 };
  $('#aAdmNote').textContent = `ผู้ดูแลระบบ ${1 + ad.length}/5 คน` + (isOwner ? ' · แตะ "ตั้งเป็นผู้ดูแล" เพื่อเพิ่ม' : ' · เฉพาะผู้ดูแลหลักเพิ่มหรือถอนผู้ดูแลได้');
  $('#aList').innerHTML = allow.length ? allow.slice().sort((a, b) => (rank[role(a)] - rank[role(b)]) || (a.name || '').localeCompare(b.name || '', 'th')).map(a => {
    const r = role(a);
    const tag = r === 'owner' ? ' <span class="pill">ผู้ดูแลหลัก</span>' : r === 'admin' ? ' <span class="pill">ผู้ดูแล</span>' : '';
    let btn = '';
    if (r !== 'owner') {
      if (isOwner) btn += r === 'admin' ? `<button class="ghost aAdm" data-e="${esc(a.id)}" data-v="0" style="min-height:38px;padding:0 10px">ถอนผู้ดูแล</button>` : `<button class="ghost aAdm" data-e="${esc(a.id)}" data-v="1" style="min-height:38px;padding:0 10px">ตั้งเป็นผู้ดูแล</button>`;
      if (r === 'teacher' || isOwner) btn += `<button class="ghost aDel" data-e="${esc(a.id)}" style="color:var(--red);min-height:38px;padding:0 10px">ลบ</button>`;
    }
    return `<div class="it"><div><b>${esc(a.name)}</b>${tag}<br><span class="mute">${esc(a.id)}</span></div><div class="row" style="flex:none;gap:6px">${btn}</div></div>`;
  }).join('') : '<p class="mute">กดโหลดใหม่เพื่อดูรายชื่อครู</p>';
}
$('#aList').addEventListener('click', async e => {
  const b = e.target.closest('.aAdm'); if (!b || !isOwner) return;
  const email = b.dataset.e, on = b.dataset.v === '1', ad = adminsOf().filter(x => x !== email);
  if (on && ad.length >= MAX_EXTRA_ADMINS) { msg('มีผู้ดูแลระบบครบ 5 คนแล้ว ถอนคนเดิมออกก่อน', 4000); return; }
  if (on) ad.push(email);
  b.disabled = true;
  try { await api.setConfig({ admins: ad }); cfg.admins = ad; renderAllow(); msg(on ? 'ตั้งเป็นผู้ดูแลระบบแล้ว' : 'ถอนสิทธิ์ผู้ดูแลแล้ว (ยังเป็นครูในระบบตามเดิม)'); }
  catch (err) { console.error(err); msg('บันทึกไม่สำเร็จ ตรวจว่าวางกฎ Firestore ชุดใหม่แล้ว', 5000); b.disabled = false; }
});
$('#aAdd').addEventListener('click', async () => {
  const name = $('#aName').value.trim(), email = $('#aEmail').value.trim().toLowerCase();
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { msg('กรอกชื่อและอีเมลให้ถูกต้อง'); return; }
  try { await api.putAllow(email, { name, role: 'teacher', addedAt: Date.now() }); allow = allow.filter(a => a.id !== email); allow.push({ id: email, name, role: 'teacher' }); $('#aName').value = ''; $('#aEmail').value = ''; renderAllow(); msg('เพิ่ม ' + name + ' แล้ว'); }
  catch (e) { msg('เพิ่มไม่สำเร็จ'); }
});
$('#aList').addEventListener('click', async e => {
  const b = e.target.closest('.aDel'); if (!b) return;
  if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'ยืนยันลบ'; b.style.background = 'var(--red)'; b.style.color = '#fff'; return; }
  try { if (adminsOf().includes(b.dataset.e)) { const ad = adminsOf().filter(x => x !== b.dataset.e); await api.setConfig({ admins: ad }); cfg.admins = ad; } await api.delAllow(b.dataset.e); allow = allow.filter(a => a.id !== b.dataset.e); renderAllow(); msg('นำครูออกจากระบบแล้ว (คะแนนที่ตรวจไว้ยังอยู่)'); } catch (err) { msg('ลบไม่สำเร็จ'); }
});
$('#aInvite').addEventListener('click', async () => {
  const t = `ชวนคุณครูใช้ระบบตรวจข้อสอบปัญญาวุธ\nเปิดลิงก์: ${SITE}?openExternalBrowser=1\nกด "เข้าสู่ระบบด้วย Gmail" ด้วย Gmail ที่แจ้งหัวหน้างานวัดผลไว้\nกระดาษคำตอบสำหรับพิมพ์: ${SITE}answer-sheet.pdf (แบบ A5) หรือ ${SITE}answer-sheet-a4.pdf (แบบ A4 แนวนอน) หรือ ${SITE}answer-sheet-100.pdf (แบบ A4 100 ข้อ 5 ตัวเลือก)`;
  try { await navigator.clipboard.writeText(t); msg('คัดลอกแล้ว วางในกลุ่ม LINE ครูได้เลย'); } catch (e) { msg('คัดลอกไม่ได้'); }
});
$('#aTermSave').addEventListener('click', async () => {
  const t = $('#aTerm').value.trim(); if (!/^\d\/\d{4}$/.test(t)) { msg('รูปแบบภาคเรียน เช่น 1/2570'); return; }
  try { await api.setConfig({ term: t, terms: [...new Set([...(cfg.terms || []), t])] }); cfg.term = t; await loadAll(); msg('ตั้งภาคเรียนปัจจุบันเป็น ' + t); } catch (e) { msg('บันทึกไม่สำเร็จ'); }
});

function renderRooms() {
  $('#rList').innerHTML = rooms.length ? `<p class="mute" style="margin:0 0 6px">ทั้งหมด ${rooms.reduce((a, r) => a + r.students.length, 0)} คน ใน ${rooms.length} ห้อง</p>` + rooms.map(r => `<details class="card" style="margin-bottom:8px;padding:8px 14px"><summary><b>${esc(r.name)}</b> <span class="mute">· ${r.students.length} คน</span></summary><div class="scroll"><table><tbody>${r.students.map(s => `<tr><td>${esc(s.no)}</td><td>${esc(s.id)}</td><td>${esc(s.name)}</td></tr>`).join('')}</tbody></table></div></details>`).join('') : '<p class="mute">ยังไม่มีรายชื่อนักเรียน</p>';
}
$('#rFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !XL()) return;
  try {
    const wb = XLSX.read(await f.arrayBuffer()); let n = 0, ns = 0;
    for (const sn of wb.SheetNames) {
      const m = sn.trim().match(/^(?:ม\.?\s*)?(\d)\s*[-/]\s*(\d+)$/); if (!m) continue;
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null }), st = [];
      for (const r of rows.slice(3)) {
        const no = typeof r[0] === 'number' ? r[0] : parseInt(r[0]); if (!no || r[1] == null || !r[2]) continue;
        let id = String(r[1]).trim(); if (/^\d+(\.0)?$/.test(id)) id = String(parseInt(id)).padStart(5, '0');
        st.push({ no, id, name: String(r[2]).replace(/\s+/g, ' ').trim() });
      }
      if (!st.length) continue;
      await api.putRoom(`r${m[1]}-${m[2]}`, { name: `ม.${m[1]}/${m[2]}`, grade: +m[1], room: +m[2], students: st, updatedAt: Date.now() }); n++; ns += st.length;
    }
    await loadAll(); msg(n ? `นำเข้า ${n} ห้อง ${ns} คนแล้ว` : 'ไม่พบแผ่นงานชื่อ 1-1, 1-2 … ในไฟล์นี้', 4000);
  } catch (err) { console.error(err); msg('อ่านไฟล์ไม่สำเร็จ'); }
});
$('#rTpl').addEventListener('click', () => {
  if (!XL()) return;
  const wb = XLSX.utils.book_new();
  const help = [['วิธีกรอกแบบฟอร์มนำเข้ารายชื่อนักเรียน'], [''], ['1. หนึ่งห้อง = หนึ่งแผ่นงาน ตั้งชื่อแผ่นงานเป็น ชั้น-ห้อง เช่น 1-1, 1-2, 2-1 (เลขอารบิก มีขีดกลางคั่น)'], ['2. แถวที่ 1–3 เป็นหัวตาราง ให้เริ่มกรอกตั้งแต่แถวที่ 4'], ['3. คอลัมน์ A = เลขที่, คอลัมน์ B = เลขประจำตัวนักเรียน 5 หลัก, คอลัมน์ C = คำนำหน้าและชื่อ - สกุล'], ['4. เลขประจำตัวต้องตรงกับที่นักเรียนระบายในกระดาษคำตอบ (5 หลัก เช่น 03316)'], ['5. แผ่นงานที่ชื่อไม่ตรงรูปแบบ (เช่น แผ่นนี้) ระบบจะข้ามไป'], ['6. นำเข้าซ้ำจะแทนที่รายชื่อเดิมของห้องนั้น']];
  const h = XLSX.utils.aoa_to_sheet(help); h['!cols'] = [{ wch: 100 }]; XLSX.utils.book_append_sheet(wb, h, 'วิธีกรอก');
  ['1-1', '1-2'].forEach((sn, k) => {
    const ws = XLSX.utils.aoa_to_sheet([[`รายชื่อนักเรียนชั้นมัธยมศึกษาปีที่ ${sn.replace('-', '/')}`], ['ภาคเรียนที่ ...... ปีการศึกษา ........'], ['เลขที่', 'เลขประจำตัว', 'ชื่อ - สกุล'], [1, k ? '00011' : '00001', 'เด็กชายตัวอย่าง ใจดี'], [2, k ? '00012' : '00002', 'เด็กหญิงตัวอย่าง รักเรียน']]);
    ws['!cols'] = [{ wch: 8 }, { wch: 14 }, { wch: 36 }]; XLSX.utils.book_append_sheet(wb, ws, sn);
  });
  download(toFile(wb, 'แบบฟอร์มนำเข้ารายชื่อนักเรียน.xlsx'));
});
['#aSeed', '#bFile'].forEach(q => $(q).addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); let nr = 0, ne = 0, nb = 0;
    for (const r of d.rooms || []) { await api.putRoom(r.id, { name: r.name, grade: r.grade, room: r.room, students: r.students, updatedAt: Date.now() }); nr++; }
    for (const x of d.exams || []) {
      const id = x.id || 'x' + Date.now().toString(36) + ne;
      await api.putExam(id, { owner: me.uid, ownerName: myName, ownerEmail: me.email, term: x.term || term(), title: x.title, subject: x.subject, code: x.code, grade: x.grade, rooms: [], n: x.key.length, pts: x.pts, essayMax: x.essayMax || 0, key: x.key, createdAt: Date.now(), updatedAt: Date.now() }); ne++;
    }
    for (const x of d.bank || []) {
      if (!Array.isArray(x.key) || !x.key.length || x.key.some(k => !(k >= 0 && k <= 4))) throw new Error('bad key');
      await api.putRoom('bank_' + x.id, { kind: 'bank', name: 'ชุดข้อสอบกลาง', students: [], title: x.title, subject: x.subject, code: x.code || '', grade: x.grade, term: x.term || term(), n: x.key.length, pts: x.pts || 1, essayMax: x.essayMax || 0, key: x.key, sheet: x.sheet || 'std', ch: x.ch || 4, report: x.report || '', mode: x.openAt ? 'auto' : 'open', openAt: x.openAt ? Date.parse(x.openAt) : 0, closeAt: x.closeAt ? Date.parse(x.closeAt) : 0, by: myName, updatedAt: Date.now() }); nb++;
    }
    await loadAll(); msg('นำเข้าแล้ว: ' + [nr && `รายชื่อ ${nr} ห้อง`, ne && `ชุดข้อสอบ ${ne} ชุด`, nb && `ชุดข้อสอบกลาง ${nb} ชุด`].filter(Boolean).join(' · '), 4000);
  } catch (err) { console.error(err); msg('อ่านไฟล์ไม่สำเร็จ'); }
}));
