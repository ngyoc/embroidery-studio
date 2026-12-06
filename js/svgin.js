// SVG の形を、刺繍スタジオのパス（点とハンドル）に直す
// DOM には触らない（Node でテストできる）。色や変形の取り出しは craft.js で行う
'use strict';
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;

  // 円弧（SVG の A コマンド）を 3次ベジェの並びにする。戻り値は [c1x, c1y, c2x, c2y, x, y] の配列
  function arcToCubics(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
    if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
    rx = Math.abs(rx); ry = Math.abs(ry);
    const t = phi * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = cs * dx + sn * dy, yp = -sn * dx + cs * dy;
    const lam = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
    if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
    const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
    let co = Math.sqrt(Math.max(0, num / den)); if (fa === fs) co = -co;
    const cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx;
    const cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    let th1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry), dth = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
    if (!fs && dth > 0) dth -= 2 * Math.PI; else if (fs && dth < 0) dth += 2 * Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2))), d = dth / n, k = 4 / 3 * Math.tan(d / 4), out = [];
    const pt = (a) => [cx + rx * Math.cos(a) * cs - ry * Math.sin(a) * sn, cy + rx * Math.cos(a) * sn + ry * Math.sin(a) * cs];
    const dv = (a) => [-rx * Math.sin(a) * cs - ry * Math.cos(a) * sn, -rx * Math.sin(a) * sn + ry * Math.cos(a) * cs];
    for (let i = 0; i < n; i++) {
      const a0 = th1 + i * d, a1 = a0 + d, p0 = pt(a0), p1 = pt(a1), d0 = dv(a0), d1 = dv(a1);
      out.push([p0[0] + k * d0[0], p0[1] + k * d0[1], p1[0] - k * d1[0], p1[1] - k * d1[1], p1[0], p1[1]]);
    }
    return out;
  }

  // path の d を、サブパスの配列 [{ closed, nodes }] にする
  function parseD(d) {
    const toks = String(d).match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
    const subs = []; let i = 0, cmd = '', cur = null, cx = 0, cy = 0, sx = 0, sy = 0, lastC = null, lastQ = null;
    const isCmd = (t) => /^[a-zA-Z]$/.test(t), num = () => +toks[i++];
    const start = (x, y) => { cur = { closed: false, nodes: [G.mkNode(x, y)] }; subs.push(cur); sx = x; sy = y; };
    const ensure = () => { if (!cur || cur.closed) start(cx, cy); };
    const last = () => cur.nodes[cur.nodes.length - 1];
    const lineTo = (x, y) => { ensure(); cur.nodes.push(G.mkNode(x, y)); };
    const cubic = (x1, y1, x2, y2, x, y) => { ensure(); const a = last(); a.ox = x1; a.oy = y1; const n = G.mkNode(x, y); n.ix = x2; n.iy = y2; cur.nodes.push(n); };
    while (i < toks.length) {
      if (isCmd(toks[i])) cmd = toks[i++]; else if (!cmd) { i++; continue; }
      const rel = cmd !== cmd.toUpperCase(), C = cmd.toUpperCase(), ox = rel ? cx : 0, oy = rel ? cy : 0;
      if (C === 'Z') { if (cur && cur.nodes.length) { const f = cur.nodes[0], l = last();
          if (cur.nodes.length > 1 && Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { f.ix = l.ix; f.iy = l.iy; cur.nodes.pop(); }
          cur.closed = true; }
        cx = sx; cy = sy; lastC = lastQ = null; continue; }
      if (i >= toks.length || isCmd(toks[i])) continue;   // 数が足りない
      if (C === 'M') { const x = num() + ox, y = num() + oy; start(x, y); cx = x; cy = y; cmd = rel ? 'l' : 'L'; lastC = lastQ = null; continue; }
      if (C === 'L') { const x = num() + ox, y = num() + oy; lineTo(x, y); cx = x; cy = y; lastC = lastQ = null; continue; }
      if (C === 'H') { const x = num() + ox; lineTo(x, cy); cx = x; lastC = lastQ = null; continue; }
      if (C === 'V') { const y = num() + oy; lineTo(cx, y); cy = y; lastC = lastQ = null; continue; }
      if (C === 'C') { const x1 = num() + ox, y1 = num() + oy, x2 = num() + ox, y2 = num() + oy, x = num() + ox, y = num() + oy; cubic(x1, y1, x2, y2, x, y); lastC = [x2, y2]; lastQ = null; cx = x; cy = y; continue; }
      if (C === 'S') { const x2 = num() + ox, y2 = num() + oy, x = num() + ox, y = num() + oy, r = lastC ? [2 * cx - lastC[0], 2 * cy - lastC[1]] : [cx, cy];
        cubic(r[0], r[1], x2, y2, x, y); lastC = [x2, y2]; lastQ = null; cx = x; cy = y; continue; }
      if (C === 'Q' || C === 'T') {
        let qx, qy; if (C === 'Q') { qx = num() + ox; qy = num() + oy; } else { qx = lastQ ? 2 * cx - lastQ[0] : cx; qy = lastQ ? 2 * cy - lastQ[1] : cy; }
        const x = num() + ox, y = num() + oy;
        cubic(cx + 2 / 3 * (qx - cx), cy + 2 / 3 * (qy - cy), x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x, y); lastQ = [qx, qy]; lastC = null; cx = x; cy = y; continue; }
      if (C === 'A') { const rx = num(), ry = num(), ph = num(), fa = num(), fs = num(), x = num() + ox, y = num() + oy;
        for (const c of arcToCubics(cx, cy, rx, ry, ph, fa ? 1 : 0, fs ? 1 : 0, x, y)) cubic(...c);
        cx = x; cy = y; lastC = lastQ = null; continue; }
      i++;   // 知らない命令は読み飛ばす
    }
    subs.forEach(markSmooth);
    return subs.filter((p) => p.nodes.length > 1 || p.closed);
  }
  // 両側のハンドルが一直線なら「なめらかな点」にする（ダイレクト選択で片方を動かすともう片方もついてくる）
  function markSmooth(p) {
    p.nodes.forEach((n) => {
      const a = [n.ix - n.x, n.iy - n.y], b = [n.ox - n.x, n.oy - n.y], la = Math.hypot(...a), lb = Math.hypot(...b);
      n.smooth = la > 1e-6 && lb > 1e-6 && (a[0] * b[0] + a[1] * b[1]) / (la * lb) < -0.996;
    });
  }
  // 点の並び（polygon / polyline の points）
  function pointsPath(str, closed) {
    const v = (String(str).match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number), nodes = [];
    for (let k = 0; k + 1 < v.length; k += 2) nodes.push(G.mkNode(v[k], v[k + 1]));
    return nodes.length > 1 ? [{ closed, nodes }] : [];
  }
  // 長さの単位を mm に（SVG の width="80mm" など。単位なしは px＝1/96 インチ）
  function lengthMM(s) {
    const m = String(s || '').trim().match(/^([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(mm|cm|in|pt|pc|px|q)?$/i); if (!m) return null;
    const v = +m[1], u = (m[2] || 'px').toLowerCase();
    return v * { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, q: 0.25 }[u];
  }
  ES.svgin = { parseD, pointsPath, arcToCubics, lengthMM, markSmooth };
})(typeof window !== 'undefined' ? window : globalThis);
