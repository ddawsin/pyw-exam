// ตัวช่วยกรอกคะแนนลง SGS — ทำงานในหน้า SGS ที่ครูล็อกอินไว้เอง ไม่ส่งข้อมูลไปที่ใด
(function () {
  if (window.__pywSgs) { window.__pywSgs.remove(); }
  const ID_RE = /^\d{4,6}$/;
  const norm = t => String(t || '').replace(/\s+/g, ' ').trim();
  const css = `#pywS{position:fixed;inset:auto 8px 8px 8px;max-height:82vh;overflow:auto;z-index:2147483647;background:#fff;color:#121a33;border-radius:16px;box-shadow:0 8px 40px #0006;font:16px/1.5 system-ui,sans-serif;padding:14px;border:3px solid #16306b} #pywS h3{margin:0 0 6px;font-size:18px;color:#16306b}#pywS p{margin:6px 0}#pywS .m{color:#5b6584;font-size:14px} #pywS button{font:inherit;font-weight:600;border:0;border-radius:10px;min-height:44px;padding:0 14px;margin:4px 4px 0 0;background:#16306b;color:#fff;cursor:pointer} #pywS button.g{background:#fff;color:#16306b;border:1.5px solid #dde2ee}#pywS button.r{background:#c8102e} #pywS .cols{display:flex;flex-wrap:wrap;gap:6px}#pywS .cols button{margin:0;background:#e8edf9;color:#16306b} #pywS .w{background:#fff1dc;color:#6b4300;border-radius:10px;padding:8px 10px;font-size:14px;margin:6px 0} #pywS .ok{background:#e3f4ea;color:#14804a;border-radius:10px;padding:8px 10px;margin:6px 0} .pywHi{outline:3px solid #ffd400!important;background:#fffbe0!important}.pywDone{outline:3px solid #14b85a!important;background:#e3f4ea!important}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  const box = document.createElement('div'); box.id = 'pywS'; document.body.appendChild(box);
  window.__pywSgs = { remove() { box.remove(); st.remove(); document.querySelectorAll('.pywHi,.pywDone').forEach(e => e.classList.remove('pywHi', 'pywDone')); window.__pywSgs = null; } };
  const close = () => window.__pywSgs && window.__pywSgs.remove();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const show = (html, binds) => { box.innerHTML = html; Object.entries(binds || {}).forEach(([id, fn]) => { const b = box.querySelector('#' + id); if (b) b.onclick = fn; }); };

  // ---- 1. read the data copied from the app ----
  function ask() {
    show(`<h3>กรอกคะแนนจากแอปตรวจข้อสอบปัญญาวุธ</h3> <p>1) ในแอป กด <b>ส่งคะแนนเข้า SGS</b> (คัดลอกให้แล้ว)<br>2) แตะช่องด้านล่างค้างไว้ แล้วเลือก <b>วาง</b></p> <textarea id="pywT" rows="3" style="width:100%;font:inherit;border:1.5px solid #dde2ee;border-radius:10px;padding:8px;box-sizing:border-box" placeholder="วางข้อมูลที่นี่"></textarea> <button id="pywGo">ต่อไป</button><button id="pywX" class="g">ยกเลิก</button>`, { pywGo: () => parse(box.querySelector('#pywT').value), pywX: close });
    if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(t => { if (/^PYW-SGS\|/.test(t.trim())) parse(t); }).catch(() => { });
  }
  let data = null;
  function parse(raw) {
    raw = String(raw || '').trim();
    if (!/^PYW-SGS\|/.test(raw)) { alert('ยังไม่ใช่ข้อมูลจากแอป ให้กด "ส่งคะแนนเข้า SGS" ในแอปก่อน แล้ววางใหม่'); return; }
    const parts = raw.split('|'), title = parts[1] || '', full = parseFloat(parts[2]) || 0, sc = {};
    parts.slice(3).forEach(p => { const [id, v] = p.split(':'); if (id && ID_RE.test(id)) sc[id] = v === '' || v == null ? null : +v; });
    data = { title, full, sc };
    pickColumn();
  }

  // ---- 2. find the SGS table: rows with a student id and their text boxes ----
  function scan() {
    const rows = {};
    document.querySelectorAll('tr').forEach(tr => {
      const cells = [...tr.children];
      const idCell = cells.find(td => ID_RE.test(norm(td.innerText)) && !td.querySelector('input'));
      if (!idCell) return;
      const inputs = [...tr.querySelectorAll('input')].filter(i => !/^(checkbox|radio|hidden|button|submit|image)$/i.test(i.type) && i.offsetParent !== null);
      if (inputs.length) rows[norm(idCell.innerText)] = { tr, inputs, no: norm((cells[cells.indexOf(idCell) - 1] || {}).innerText || '') };
    });
    return rows;
  }
  // label of a column = header cell above the input, found by screen position
  function labelFor(input) {
    const r = input.getBoundingClientRect(), x = r.left + r.width / 2;
    const table = input.closest('table'); let best = null;
    const heads = [...document.querySelectorAll('th, td')].filter(c => { const b = c.getBoundingClientRect(); return b.bottom <= r.top + 2 && b.left <= x && b.right >= x && !c.querySelector('input:not([type=checkbox])') && norm(c.innerText); });
    heads.forEach(c => { const b = c.getBoundingClientRect(); if (!best || b.bottom > best.b) best = { c, b: b.bottom }; });
    return best ? norm(best.c.innerText) : '';
  }
  let rows = null, cols = [];
  function pickColumn() {
    rows = scan();
    const ids = Object.keys(rows);
    if (!ids.length) { show(`<h3>ไม่พบตารางคะแนนในหน้านี้</h3><p>เปิดหน้า <b>บันทึกผลการเรียน</b> เลือกรายวิชาและกลุ่มให้เห็นรายชื่อนักเรียนก่อน แล้วกดปุ่มลัดอีกครั้ง</p><button id="pywX">ปิด</button>`, { pywX: close }); return; }
    const first = rows[ids[0]].inputs;
    cols = first.map((inp, k) => { const lab = labelFor(inp), nums = lab.match(/\d+(\.\d+)?/g) || []; return { k, lab: lab || ('ช่องที่ ' + (k + 1)), max: nums.length ? +nums[nums.length - 1] : null }; })
      .filter(c => !/%|ปกติ|แก้ตัว|เรียนซ้ำ|remark|หมายเหตุ/i.test(c.lab));
    const sugg = cols.find(c => data.full && c.max === data.full && /กลาง|ปลาย/.test(c.lab) === /กลาง|ปลาย/.test(data.title));
    show(`<h3>${esc(data.title)}</h3><p class="m">คะแนนเต็มในแอป ${data.full} · พบนักเรียนในหน้านี้ ${ids.length} คน</p> <p><b>เลือกช่องใน SGS ที่จะกรอก</b></p><div class="cols">${cols.map(c => `<button data-k="${c.k}"${sugg && sugg.k === c.k ? ' style="outline:3px solid #14b85a"' : ''}>${esc(c.lab)}</button>`).join('')}</div> <button id="pywX" class="g" style="margin-top:10px">ยกเลิก</button>`, { pywX: close });
    box.querySelectorAll('.cols button').forEach(b => b.onclick = () => preview(+b.dataset.k));
  }

  // ---- 3. show what will happen before touching anything ----
  let plan = [];
  function preview(k) {
    const col = cols.find(c => c.k === k), ids = Object.keys(rows);
    document.querySelectorAll('.pywHi').forEach(e => e.classList.remove('pywHi'));
    plan = []; let blank = 0, over = 0, filled = 0, dec = 0;
    ids.forEach(id => {
      const inp = rows[id].inputs[k]; if (!inp) return;
      if (!(id in data.sc) || data.sc[id] == null) { blank++; return; }
      const v = data.sc[id];
      if (col.max != null && v > col.max) over++;
      if (Math.floor(v) !== v) dec++;
      if (norm(inp.value)) filled++;
      plan.push({ id, inp, v }); inp.classList.add('pywHi');
    });
    const notHere = Object.keys(data.sc).filter(id => data.sc[id] != null && !rows[id]).length;
    const warn = [];
    if (col.max != null && data.full && col.max !== data.full) warn.push(`ช่องนี้เต็ม ${col.max} แต่ข้อสอบในแอปเต็ม ${data.full} ตรวจว่าเลือกช่องถูก`);
    if (over) warn.push(`มี ${over} คนที่คะแนนเกินคะแนนเต็มของช่องนี้ SGS จะไม่รับ`);
    if (dec) warn.push(`มี ${dec} คนที่คะแนนมีทศนิยม ถ้า SGS ไม่รับทศนิยมจะขึ้นเตือน`);
    if (filled) warn.push(`มี ${filled} ช่องที่มีคะแนนเดิมอยู่แล้ว จะถูกแทนที่`);
    show(`<h3>ตรวจก่อนกรอก: ช่อง "${esc(col.lab)}"</h3> <p>จะกรอก <b>${plan.length}</b> คน (ไฮไลต์สีเหลืองในตาราง) · เว้นว่าง ${blank} คน (ไม่มีคะแนนในแอป)${notHere ? ` · ไม่อยู่ในหน้านี้ ${notHere} คน` : ''}</p> ${warn.map(w => `<div class="w">⚠️ ${esc(w)}</div>`).join('')} <button id="pywGo"${over ? ' disabled style="opacity:.5"' : ''}>กรอกเลย</button><button id="pywB" class="g">เลือกช่องใหม่</button><button id="pywX" class="g">ยกเลิก</button>`,
      { pywGo: () => !over && fill(col), pywB: () => { document.querySelectorAll('.pywHi').forEach(e => e.classList.remove('pywHi')); pickColumn(); }, pywX: close });
  }

  // ---- 4. type each score like a person would, one box at a time ----
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const key = (el, type) => { try { el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, key: 'Tab', keyCode: 9 })); } catch (e) { } };
  const setVal = (el, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); d && d.set ? d.set.call(el, v) : el.value = v; };
  async function fill(col) {
    show(`<h3>กำลังกรอก…</h3><p id="pywP">0 / ${plan.length}</p><p class="m">อย่าปิดหรือเลื่อนหน้านี้จนกว่าจะเสร็จ</p>`);
    let n = 0;
    for (const p of plan) {
      const el = p.inp;
      el.scrollIntoView({ block: 'center' });
      el.focus(); fire(el, 'focus');
      setVal(el, String(p.v));
      fire(el, 'input'); key(el, 'keyup'); fire(el, 'change');
      el.blur(); fire(el, 'blur'); fire(el, 'focusout');
      el.classList.remove('pywHi'); el.classList.add('pywDone');
      n++; const pr = box.querySelector('#pywP'); if (pr) pr.textContent = `${n} / ${plan.length}`;
      await new Promise(r => setTimeout(r, 350));
    }
    show(`<h3>กรอกเสร็จ ${n} คน ✓</h3><div class="ok">ช่องที่กรอกแล้วเป็นกรอบสีเขียว</div> <div class="w" style="font-size:16px">💾 <b>กดปุ่มบันทึก (รูปแผ่นดิสก์) ของ SGS อีกครั้ง</b> เพื่อความชัวร์</div><p><b>แล้วกดรีเฟรชหน้า SGS</b> ดูว่าคะแนนยังอยู่ครบ</p> <button id="pywX">ปิด</button>`, { pywX: close });
  }

  ask();
})();
