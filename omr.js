// OMR core: works on a grayscale Uint8Array (w*h). No DOM dependencies.
(function (root) {
  function integral(g, w, h) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = 0; x < w; x++) {
        s += g[y * w + x];
        I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s;
      }
    }
    return I;
  }
  function binarize(g, w, h) {
    const I = integral(g, w, h), W = w + 1;
    const r = Math.max(8, Math.round(Math.min(w, h) / 12));
    const b = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
        const m = s / ((x1 - x0) * (y1 - y0));
        b[y * w + x] = g[y * w + x] < m * 0.72 && g[y * w + x] < 150 ? 1 : 0;
      }
    }
    return b;
  }
  function components(b, w, h) {
    const lab = new Int32Array(w * h), comps = [], stack = new Int32Array(w * h);
    let n = 0;
    for (let i = 0; i < w * h; i++) {
      if (!b[i] || lab[i]) continue;
      n++;
      let sp = 0; stack[sp++] = i; lab[i] = n;
      let area = 0, sx = 0, sy = 0, minx = w, miny = h, maxx = 0, maxy = 0;
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p / w) | 0;
        area++; sx += x; sy += y;
        if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (x > 0 && b[p - 1] && !lab[p - 1]) { lab[p - 1] = n; stack[sp++] = p - 1; }
        if (x < w - 1 && b[p + 1] && !lab[p + 1]) { lab[p + 1] = n; stack[sp++] = p + 1; }
        if (y > 0 && b[p - w] && !lab[p - w]) { lab[p - w] = n; stack[sp++] = p - w; }
        if (y < h - 1 && b[p + w] && !lab[p + w]) { lab[p + w] = n; stack[sp++] = p + w; }
      }
      comps.push({ area, cx: sx / area, cy: sy / area, bw: maxx - minx + 1, bh: maxy - miny + 1 });
    }
    return comps;
  }
  function solve(A, bv) { // gaussian elimination
    const n = bv.length, M = A.map((r, i) => r.concat([bv[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      if (Math.abs(M[c][c]) < 1e-12) return null;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function homography(src, dst) {
    const A = [], bv = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bv.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bv.push(v);
    }
    const h = solve(A, bv); if (!h) return null;
    h.push(1);
    return (x, y) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; };
  }
  function findMarkers(g, w, h) {
    const b = binarize(g, w, h), comps = components(b, w, h), A = w * h;
    let c = comps.filter(o => o.area > A * 0.00008 && o.area < A * 0.02 && o.bw / o.bh > 0.6 && o.bw / o.bh < 1.65 && o.area / (o.bw * o.bh) > 0.6);
    if (c.length < 4) return [];
    c.sort((a, b) => b.area - a.area);
    c = c.slice(0, 14);
    const d = (p, q) => Math.hypot(p.cx - q.cx, p.cy - q.cy);
    const quads = [], n = c.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) for (let l = k + 1; l < n; l++) {
      const q = [c[i], c[j], c[k], c[l]];
      const ar = q.map(o => o.area); if (Math.max(...ar) / Math.min(...ar) > 3.2) continue;
      const by = f => q.reduce((a, o) => (f(o) > f(a) ? o : a));
      const TL = by(o => -(o.cx + o.cy)), BR = by(o => o.cx + o.cy), TR = by(o => o.cx - o.cy), BL = by(o => o.cy - o.cx);
      if (new Set([TL, TR, BL, BR]).size < 4) continue;
      const top = d(TL, TR), bot = d(BL, BR), lef = d(TL, BL), rig = d(TR, BR);
      if (Math.min(top, bot, lef, rig) < Math.min(w, h) * 0.15) continue;
      if (top / bot > 1.7 || bot / top > 1.7 || lef / rig > 1.7 || rig / lef > 1.7) continue;
      const cosAt = (o, p, q) => { const ax = p.cx - o.cx, ay = p.cy - o.cy, bx = q.cx - o.cx, by2 = q.cy - o.cy; return Math.abs((ax * bx + ay * by2) / (Math.hypot(ax, ay) * Math.hypot(bx, by2))); };
      if (Math.max(cosAt(TL, TR, BL), cosAt(TR, TL, BR), cosAt(BL, TL, BR), cosAt(BR, TR, BL)) > 0.42) continue;
      const asp = (top + bot) / (lef + rig);           // template: 130/192 = 0.68
      if (asp < 0.45 || asp > 1.0) continue;
      // marker size should match sheet scale: marker 7mm vs 130mm width
      const ms = Math.sqrt(ar.reduce((x, y) => x + y) / 4), exp = (top + bot) / 2 * 7 / 130;
      if (ms < exp * 0.45 || ms > exp * 1.8) continue;
      quads.push({ pts: [TL, TR, BL, BR].map(o => [o.cx, o.cy]), area: (top + bot) * (lef + rig) / 4 });
    }
    if (!quads.length) return [];
    const amax = Math.max(...quads.map(q => q.area)), cx0 = w / 2, cy0 = h / 2;
    const off = q => { const mx = q.pts.reduce((a, p) => a + p[0], 0) / 4, my = q.pts.reduce((a, p) => a + p[1], 0) / 4; return Math.hypot(mx - cx0, my - cy0) / Math.hypot(w, h); };
    quads.forEach(q => q.score = q.area / amax - off(q) * 1.5);
    quads.sort((x, y) => y.score - x.score);
    return quads.slice(0, 8).map(q => q.pts);
  }
  function sampler(g, w, h) {
    return (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return 255; return g[y * w + x]; };
  }
  function disk(px, H, cx, cy, rr) {
    let s = 0, n = 0;
    for (let dy = -rr; dy <= rr + 1e-9; dy += rr / 3) for (let dx = -rr; dx <= rr + 1e-9; dx += rr / 3) {
      if (dx * dx + dy * dy > rr * rr) continue;
      const [x, y] = H(cx + dx, cy + dy); s += px(x, y); n++;
    }
    return s / n;
  }
  function read(g, w, h, T, opts) {
    opts = opts || {};
    const cands = findMarkers(g, w, h);
    if (!cands.length) return { ok: false, reason: 'markers' };
    const px = sampler(g, w, h), tm = T.markers; // TL,TR,BL,BR template
    const tries = [[0, 1, 2, 3], [3, 2, 1, 0]];
    const valid = [];
    for (const mk of cands) {
      for (let t = 0; t < tries.length; t++) {
        const src = tries[t].map(i => tm[i]);
        const Hc = homography(src, mk); if (!Hc) continue;
        const b = T.bar, cy = (b[1] + b[3]) / 2; let mx = 0;
        for (let k = 0; k < 9; k++) mx = Math.max(mx, px(...Hc(b[0] + 1.5 + k * (b[2] - b[0] - 3) / 8, cy)));
        const bg = Math.min(px(...Hc(b[0] - 4, cy)), px(...Hc(b[2] + 4, cy)), px(...Hc((b[0] + b[2]) / 2, b[1] - 3)), px(...Hc((b[0] + b[2]) / 2, b[3] + 3)));
        let mk2 = 0; tm.forEach(([x, y]) => { mk2 = Math.max(mk2, px(...Hc(x, y))); });
        const dark = Math.min(bg - mx, bg - mk2);
        if (dark >= 40) valid.push({ H: Hc, rot: t, m: mk, dark });
      }
    }
    if (!valid.length) return { ok: false, reason: 'orientation' };
    let best = null;
    for (const v of valid.slice(0, 6)) {
      const r = evalSheet(v.H);
      r.rot = v.rot; r.markers = v.m;
      r.filled = r.answers.filter(a => a >= 0).length + r.idDetail.filter(a => a >= 0).length * 2;
      if (!best || r.filled > best.filled) best = r;
    }
    return best;
    function evalSheet(H) {
    let black = 0; tm.forEach(([x, y]) => black += disk(px, H, x, y, T.marker * 0.3)); black /= 4;
    const rr = T.r * 0.58;
    const nq = Math.min(opts.nq || T.q.length, T.q.length);
    const qv = T.q.slice(0, nq).map(row => row.map(([x, y]) => disk(px, H, x, y, rr)));
    const iv = T.id.map(col => col.map(([x, y]) => disk(px, H, x, y, rr)));
    const all = qv.flat().concat(iv.flat()).sort((a, b) => a - b);
    const white = all[Math.floor(all.length * 0.7)];
    const span = Math.max(30, white - black);
    const sc = v => (white - v) / span;
    const tops = qv.concat(iv).map(v => Math.max(...v.map(sc))).sort((a, b) => a - b);
    const F = Math.max(0.22, tops[Math.floor(tops.length * 0.6)]);
    function decide(vals) {
      const s = vals.map(sc), idx = s.map((v, i) => i).sort((a, b) => s[b] - s[a]);
      const t = s[idx[0]], u = s[idx[1]];
      if (t < 0.45 * F) return { a: -1, s };
      if (u >= 0.62 * F) return { a: -2, s };
      if (t - u >= 0.25 * F) return { a: idx[0], s };
      return { a: -3, s };
    }
    const answers = qv.map(decide);
    const idd = iv.map(decide);
    const id = idd.map(d => (d.a >= 0 ? String(d.a) : '?')).join('');
    return { ok: true, H, answers: answers.map(d => d.a), ascore: answers.map(d => d.s), id, idDetail: idd.map(d => d.a), white, black };
    }
  }
  const OMR = { read, findMarkers, homography };
  OMR._fm = findMarkers;
  if (typeof module !== 'undefined') module.exports = OMR; else root.OMR = OMR;
})(window);
