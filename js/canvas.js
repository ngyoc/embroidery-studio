// キャンバスの描画：刺繍枠、下絵、形、縫い目、選択や向き線などの重ね表示、縫いの再生
'use strict';
const NS = 'http://www.w3.org/2000/svg';
const cv = $('#cv');
const L = { hoop: $('#g-hoop'), photo: $('#g-photo'), under: $('#g-under'), stitch: $('#g-stitch'), sim: $('#g-sim'), dens: $('#g-dens'), shapes: $('#g-shapes'), ov: $('#g-ov'), draw: $('#g-draw') };
function el(tag, a, parent, text) { const e = document.createElementNS(NS, tag); for (const k in a) if (a[k] != null) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; if (parent) parent.appendChild(e); return e; }
function svgPt(e) { const p = cv.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(cv.getScreenCTM().inverse()); return [q.x, q.y]; }
// 画面の 1px が何単位か（ハンドルの大きさをズームに合わせる）
const px = () => S.vb.w / Math.max(1, cv.clientWidth);

// ---- 表示範囲 ----
function fitView() {
  const h = hoopOf(), w = h.w * MM / 2 + 80, hh = h.h * MM / 2 + 80, r = cv.clientWidth / Math.max(1, cv.clientHeight) || 1;
  let vw = w * 2, vh = hh * 2; if (vw / vh < r) vw = vh * r; else vh = vw / r;
  S.vb = { x: -vw / 2, y: -vh / 2, w: vw, h: vh, base: vw }; applyVB();
}
function applyVB() { const v = S.vb; cv.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`); $('#zLbl').textContent = Math.round(v.base / v.w * 100) + '%'; renderOverlay(); renderRulers(); if (typeof RV !== 'undefined') RV.view(); }
function zoomAt(f, cx, cy) { const v = S.vb, nw = Math.min(v.base * 4, Math.max(v.base / 40, v.w / f)), k = nw / v.w; v.x = cx - (cx - v.x) * k; v.y = cy - (cy - v.y) * k; v.h = v.h * k; v.w = nw; applyVB(); }
function zoomBy(f) { zoomAt(f, S.vb.x + S.vb.w / 2, S.vb.y + S.vb.h / 2); }
function zoomTo(z) { zoomBy(S.vb.w / (S.vb.base / z)); }
function zoomToSel() {
  const bs = selBlocks(); if (!bs.length) return;
  const bb = G.bboxOf([].concat(...bs.map((b) => blockPts(b)))); if (!isFinite(bb.x0)) return;
  const m = Math.max(bb.w, bb.h) * 0.25 + 40, r = cv.clientWidth / cv.clientHeight;
  let w = bb.w + m * 2, h = bb.h + m * 2; if (w / h < r) w = h * r; else h = w / r;
  S.vb = { ...S.vb, x: (bb.x0 + bb.x1) / 2 - w / 2, y: (bb.y0 + bb.y1) / 2 - h / 2, w, h }; applyVB();
}
function blockPts(b) { if (b.kind === 'stitch') return [].concat(...(b.st || [])); return [].concat(...(b.paths || []).map((p) => G.flatten(p, 2))); }

// ---- 刺繍枠 ----
function renderHoop() {
  document.documentElement.style.setProperty('--fab', P.fabColor || '#f3efe6');   // 生地の色（下絵を消したときの背景）
  const g = L.hoop; g.innerHTML = ''; const h = hoopOf(), W = h.w * MM / 2, H = h.h * MM / 2;
  el('rect', { x: -W - 46, y: -H - 46, width: W * 2 + 92, height: H * 2 + 92, rx: 70, fill: 'none', stroke: '#6b6f76', 'stroke-width': 22, opacity: 0.55 }, g);
  el('rect', { x: -W, y: -H, width: W * 2, height: H * 2, fill: 'url(#fabric)', class: 'fab' }, g);   // 仕上がり表示（canvas）では隠し、canvas に生地を描く
  let grid = ''; for (let x = -W + (W % 100); x <= W; x += 100) grid += `M${x},${-H}V${H}`; for (let y = -H + (H % 100); y <= H; y += 100) grid += `M${-W},${y}H${W}`;
  el('path', { d: grid, stroke: '#000', 'stroke-opacity': 0.06, fill: 'none', class: 'grid' }, g);
  el('rect', { x: -W, y: -H, width: W * 2, height: H * 2, fill: 'none', stroke: '#3d8bfd', 'stroke-dasharray': '10 8', 'stroke-width': 2, opacity: 0.7 }, g);
  el('path', { d: `M0,${-H - 30}V${-H - 6}M0,${H + 6}V${H + 30}M${-W - 30},0H${-W - 6}M${W + 6},0H${W + 30}`, stroke: '#3d8bfd', 'stroke-width': 3 }, g);
  // 目盛りは画面の上と左の定規に出す（枠の中心が 0。X・Y の数値と同じ）
  const t = el('g', { 'font-size': 18, fill: 'var(--sub)' }, g);
  el('text', { x: W, y: H + 62, 'text-anchor': 'end' }, t, `枠 ${h.nm}`);
  if (typeof RV !== 'undefined') RV.mark(true);
}
// ---- 下絵 ----
function renderPhoto() {
  const g = L.photo; g.innerHTML = ''; const u = P.underlay;
  if (S.ulSel) renderOverlay();
  if (!u || !u.src) return;
  el('image', { href: u.src, x: u.x, y: u.y, width: u.w, height: u.h, preserveAspectRatio: 'none', opacity: u.opacity }, g);
  g.style.display = $('#chkPhoto').checked && u.visible !== false ? '' : 'none';
  if (typeof RV !== 'undefined') RV.mark(true);
}
// ---- 形 ----
const stD = (b) => (b.st || []).map((r) => 'M' + r.map((q) => q[0] + ',' + q[1]).join('L')).join('');
const blockD = (b) => { if (b.kind === 'stitch') return stD(b); if (b.kind === 'punch') { const r = ES.stitch.ringsOf(b)[0]; return r ? 'M' + r.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z' : ''; } return (b.paths || []).map((p) => G.pathD(p)).join(''); };
function renderShapes() {
  const g = L.shapes; g.innerHTML = '';
  for (const b of P.blocks) {
    if (!b.vis || b.hidden) continue;
    const d = blockD(b), col = hexOf(b.c);
    if (b.kind === 'feed') { const s2 = el('path', { d, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-dasharray': '6 5', class: 'shp', 'pointer-events': b.locked ? 'none' : 'stroke', 'vector-effect': 'non-scaling-stroke' }, g); s2.dataset.b = b.id; if (!b.locked) { const hit = el('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 24, class: 'shp', 'pointer-events': 'stroke' }, g); hit.dataset.b = b.id; } continue; }
    if (b.kind === 'stitch') { const s3 = el('path', { d, fill: 'none', stroke: col, 'stroke-width': 3, 'stroke-linejoin': 'round', class: 'shp', 'pointer-events': b.locked ? 'none' : 'stroke' }, g); s3.dataset.b = b.id; if (!b.locked) { const hit = el('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 16, class: 'shp', 'pointer-events': 'stroke' }, g); hit.dataset.b = b.id; } continue; }
    const lineish = b.kind === 'line' || b.kind === 'column';
    // 対称の写し（クリックでは選べない、少し薄い表示）
    const ed = effectiveD(b);
    if (ed) el('path', lineish ? { d: ed, fill: 'none', stroke: col, 'stroke-width': b.kind === 'column' ? (b.width || 3) * MM : (b.rows || 1) > 1 ? Math.max(8, ((b.rows - 1) * (b.rowGap || 0.6) + 0.4) * MM) : 8, 'stroke-linecap': 'round', class: 'shpcopy' } : { d: ed, fill: col, 'fill-rule': 'evenodd', class: 'shpcopy' }, g);
    const s = el('path', isTapered(b) ? { d: columnOutlineD(b), fill: col, class: 'shp', 'pointer-events': 'none' } : lineish ? { d, fill: 'none', stroke: col, 'stroke-width': b.kind === 'column' ? (b.width || 3) * MM : (b.rows || 1) > 1 ? Math.max(8, ((b.rows - 1) * (b.rowGap || 0.6) + 0.4) * MM) : 8, 'stroke-linecap': 'round', class: 'shp', 'pointer-events': 'stroke' }
      : { d, fill: col, 'fill-rule': 'evenodd', class: 'shp', ...(b.fillOff ? { 'fill-opacity': 0.12 } : {}) }, g);
    if (!lineish && b.edge && b.edge.on) { const e = edgeOf(b), pv = e.shape === 'visible' && perEdge(b), ep = pv ? runsD(pv.top) : edgePaths(b).map((q) => G.pathD(q)).join('');   // 見えている形のふちは、縫い目の線で見せる
      el('path', { d: ep, fill: 'none', stroke: hexOf(e.c || b.c), 'stroke-width': e.type === 'satin' ? e.width * MM : 6, 'stroke-linejoin': 'round', class: 'shpedge', 'pointer-events': 'none' }, g); }
    if (lineish) { const hit = el('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(24, (b.width || 0) * MM), class: 'shp', 'pointer-events': 'stroke' }, g); hit.dataset.b = b.id; }
    s.dataset.b = b.id;
    // ロックしたものはクリックが下へ抜ける（選べない）
    if (b.locked) g.querySelectorAll(`[data-b="${b.id}"]`).forEach((x) => { x.setAttribute('pointer-events', 'none'); x.classList.add('locked'); });
  }
}
// ---- 縫い目 ----
const runsD = (runs) => runs.map((r) => 'M' + r.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')).join('');
function darken(h, a) { const n = parseInt(h.slice(1), 16), m = (v) => Math.round(v * (1 - a)); return `rgb(${m(n >> 16)},${m(n >> 8 & 255)},${m(n & 255)})`; }
function lighten(h, a) { const n = parseInt(h.slice(1), 16), m = (v) => Math.round(v + (255 - v) * a); return `rgb(${m(n >> 16)},${m(n >> 8 & 255)},${m(n & 255)})`; }
const drawnRes = new Map();   // ブロックごとに、いま描いている計算結果（同じなら描き直さない）
function renderStitches() {
  const live = new Set();
  for (const b of P.blocks) {
    const p0 = perOf(b), pe = perEdge(b); if (!b.vis || b.hidden || (!p0 && !pe)) continue; live.add(b.id);
    const p = p0 && !b.fillOff ? p0 : { ul: [], top: [], count: 0, start: null };
    const key = p.top.length + ':' + p.count + ':' + b.c + ':' + (p.start || []).join(',') + ':' + (pe ? pe.count + pe.top.length + (b.edge.c || '') : '') + (b.fillOff ? 'f' : '');
    const prev = drawnRes.get(b.id);
    if (prev && prev.res === p.top && prev.key === key) continue;
    [L.stitch, L.under].forEach((g) => { const o = g.querySelector(`[data-b="${b.id}"]`); if (o) o.remove(); });
    const col = hexOf(b.c), gs = el('g', { 'data-b': b.id }, L.stitch), gu = el('g', { 'data-b': b.id }, L.under);
    // 仕上がり表示で糸のすき間が透けないよう、少し暗い下地を敷く
    if ((b.kind === 'fill' || b.kind === 'punch' || b.kind === 'text') && !b.fillOff && !['run', 'motif', 'stipple', 'cross', 'hatch'].includes(b.type) && !b.grad) {
      el('path', { d: blockD(b), class: 'base', fill: darken(col, 0.18), 'fill-rule': 'evenodd' }, gs);
      const ed = effectiveD(b); if (ed) el('path', { d: ed, class: 'base', fill: darken(col, 0.18), 'fill-rule': 'evenodd' }, gs);
    }
    if (b.kind === 'column' && b.type !== 'estitch') el('path', isTapered(b) ? { d: columnOutlineD(b), class: 'base', fill: darken(col, 0.18) } : { d: blockD(b), class: 'base', fill: 'none', stroke: darken(col, 0.18), 'stroke-width': (b.width || 3) * MM - 2 }, gs);
    if (p.ul.length) el('path', { d: runsD(p.ul), class: 'st ul', stroke: lighten(col, 0.35), 'stroke-width': 1 }, gu);
    el('path', { d: runsD(p.top), class: 'st', stroke: col, 'stroke-linejoin': 'round' }, gs);
    // 針の落ちる点（表示の「針の点」で出す）
    el('path', { d: p.top.map((r) => r.map((q) => 'M' + q[0].toFixed(1) + ',' + q[1].toFixed(1) + 'h0').join('')).join(''), class: 'pts', stroke: darken(col, 0.5) }, gs);
    // ふち（線）：面と同じグループの中で、面の上に描く
    if (pe) { const ec = hexOf(b.edge.c || b.c);
      if (pe.ul.length) el('path', { d: runsD(pe.ul), class: 'st ul', stroke: lighten(ec, 0.35), 'stroke-width': 1 }, gu);
      el('path', { d: runsD(pe.top), class: 'st', stroke: ec, 'stroke-linejoin': 'round' }, gs); }
    drawnRes.set(b.id, { res: p.top, key });
  }
  // 消えたブロック・並びの変化を反映（重なり順＝縫い順）
  for (const [id] of drawnRes) if (!live.has(id)) { drawnRes.delete(id); [L.stitch, L.under].forEach((g) => { const o = g.querySelector(`[data-b="${id}"]`); if (o) o.remove(); }); }
  for (const b of P.blocks) { if (!live.has(b.id)) continue; [L.stitch, L.under].forEach((g) => { const o = g.querySelector(`[data-b="${b.id}"]`); if (o) g.appendChild(o); }); }
  if (typeof RV !== 'undefined') RV.mark(false);   // 仕上がり表示の canvas（中身が同じなら描き直さない）
}

// ---- 重ね表示（選択・点・向き線・入口出口・縫い順） ----
const DIRCOL = '#ff5fa2';
function renderOverlay() {
  const o = L.ov; o.innerHTML = ''; if (!S.vb) return; const k = px();
  if (S.ws === 4) return;
  if (S.ws === 3) drawOrderOverlay(o, k);
  drawGuides(o, k); drawSyms(o, k);
  // 選んでいるブロックの輪郭（細い実線。ズームしても太さは変わらない）
  const editing = ['direct', 'anchor', 'addpt', 'delpt', 'pen'].includes(S.tool);
  // 白い縁取りを下に敷いて、どの糸の色の上でも見えるようにする
  for (const b of selBlocks()) { if (!b.hidden && !editing) el('path', { d: blockD(b), class: 'selbg' }, o); }
  for (const b of selBlocks()) {
    if (b.hidden) continue;
    el('path', { d: blockD(b), class: 'selol' + (editing ? ' edit' : '') }, o);
    const ed = symOf(b) ? effectiveD(b) : null; if (ed) el('path', { d: ed, class: 'selol copy' }, o);
  }
  // 選択の道具のとき：選んだもの全体を囲む枠と四隅の印（Illustrator と同じく、何を選んでいるかが一目で分かるように）
  if (S.tool === 'select' && !S.modal && selBlocks().length) { const pts = [].concat(...selBlocks().filter((b) => !b.hidden).map(blockPts));
    if (pts.length) { const bb = G.bboxOf(pts), m = 4 * k, r = { x: bb.x0 - m, y: bb.y0 - m, width: bb.w + 2 * m, height: bb.h + 2 * m };
      el('rect', { ...r, class: 'selbox bg' }, o); el('rect', { ...r, class: 'selbox' }, o);
      const h = 6 * k; [[r.x, r.y], [r.x + r.width, r.y], [r.x, r.y + r.height], [r.x + r.width, r.y + r.height]].forEach(([x, y]) => el('rect', { x: x - h / 2, y: y - h / 2, width: h, height: h, class: 'selhd' }, o)); } }
  if (S.ulSel && P.underlay) drawUnderlayBox(o, k);
  if (S.marquee) { const m = S.marquee; el('rect', { x: Math.min(m[0], m[2]), y: Math.min(m[1], m[3]), width: Math.abs(m[2] - m[0]), height: Math.abs(m[3] - m[1]), class: 'marq' }, o); }
  if (S.modal) drawModal(o, k);
  const bs = selBlocks(); if (bs.length !== 1 || S.ws === 3) return;
  const b = bs[0];
  if (b.kind === 'punch' && b.paths[1]) { const L = b.paths[0].nodes, R = b.paths[1].nodes; let d = ''; for (let i = 0; i < Math.min(L.length, R.length); i++) d += `M${L[i].x},${L[i].y}L${R[i].x},${R[i].y}`; el('path', { d, class: 'rung' }, o); }
  if (editing && b.kind !== 'text') drawNodes(b, o, k);
  if (S.ws === 2 || S.tool === 'dir' || S.tool === 'pin') {
    if (b.dirs && (b.kind === 'fill' || b.kind === 'text') && ['tatami', 'satin'].includes(b.type)) drawDirs(b, o, k);
    drawPins(b, o, k);
    drawGrad(b, o, k);
  }
}
// 密度のグラデーション：円形は中心（ドラッグで動かす）と、変わりきる半径の円。直線は向きの矢印
function drawGrad(b, o, k) {
  if (!b.grad || !GRAD_TYPES.includes(b.type)) return;
  const g = ES.stitch.gradOf(b.grad, ES.stitch.ringsOf(b), b.density); if (!g) return;
  const st = { fill: 'none', stroke: '#2ec4b6', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke', 'stroke-dasharray': '5 4', 'pointer-events': 'none' };
  if (g.type === 'radial') {
    el('circle', { cx: g.c[0], cy: g.c[1], r: g.r, ...st }, o);
    el('circle', { cx: g.c[0], cy: g.c[1], r: 6 * k, fill: '#2ec4b6', stroke: '#fff', 'stroke-width': 1.5 * k, class: 'gradh', 'data-gradc': b.id }, o);
    el('text', { x: g.c[0] + 9 * k, y: g.c[1] - 9 * k, class: 'ovtext', 'font-size': 11 * k }, o, `密度 ${(g.from / MM).toFixed(2)}→${(g.to / MM).toFixed(2)}mm`);
  } else {
    const a = (+b.grad.a || 0) * Math.PI / 180, L2 = g.len / 2, c = g.anchor, p0 = [c[0] - Math.cos(a) * L2, c[1] - Math.sin(a) * L2], p1 = [c[0] + Math.cos(a) * L2, c[1] + Math.sin(a) * L2];
    el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], ...st, 'stroke-dasharray': null }, o);
    el('circle', { cx: p1[0], cy: p1[1], r: 4 * k, fill: '#2ec4b6', 'pointer-events': 'none' }, o);
    el('text', { x: p0[0] + 6 * k, y: p0[1] - 8 * k, class: 'ovtext', 'font-size': 11 * k }, o, `${(g.from / MM).toFixed(2)}mm → ${(g.to / MM).toFixed(2)}mm`);
  }
}
// 点とハンドル（当たり判定は tools.js の距離計算。ここは見た目だけ）
function drawNodes(b, o, k) {
  const g = el('g', { class: 'nodes' }, o);
  for (const h of visibleHandles(b)) {
    const n = b.paths[h.pi].nodes[h.ni];
    el('line', { x1: n.x, y1: n.y, x2: h.p[0], y2: h.p[1], class: 'hline' }, g);
    el('circle', { cx: h.p[0], cy: h.p[1], r: 3.4 * k, class: 'hdot' }, g);
  }
  b.paths.forEach((p, pi) => p.nodes.forEach((n, ni) => {
    const on = S.nsel.has(pi + ',' + ni), s = (on ? 8 : 7) * k;
    el(n.smooth ? 'circle' : 'rect', n.smooth ? { cx: n.x, cy: n.y, r: s / 2, class: 'anc' + (on ? ' on' : '') } : { x: n.x - s / 2, y: n.y - s / 2, width: s, height: s, class: 'anc' + (on ? ' on' : '') }, g);
  }));
}
// 下絵の枠と角のハンドル（固定を外したとき）
function drawUnderlayBox(o, k) {
  const u = P.underlay;
  el('rect', { x: u.x, y: u.y, width: u.w, height: u.h, class: 'selol' }, o);
  [['tl', u.x, u.y], ['tr', u.x + u.w, u.y], ['bl', u.x, u.y + u.h], ['br', u.x + u.w, u.y + u.h]].forEach(([c, x, y]) => {
    const h = el('rect', { x: x - 5 * k, y: y - 5 * k, width: 10 * k, height: 10 * k, class: 'anc', style: 'cursor:nwse-resize' }, o); h.dataset.ulh = c; });
  el('text', { x: u.x, y: u.y - 8 * k, class: 'ovtext', 'font-size': 12 * k }, o, `下絵 ${fx(u.w / MM)} × ${fx(u.h / MM)}mm`);
}
// その場で変形中の表示（中心と、向きを固定しているときの軸）
function drawModal(o, k) {
  const m = S.modal, c = m.c, R = Math.max(S.vb.w, S.vb.h);
  if (m.axis === 'x') el('line', { x1: c[0] - R, y1: c[1], x2: c[0] + R, y2: c[1], stroke: '#ff5b5b', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }, o);
  if (m.axis === 'y') el('line', { x1: c[0], y1: c[1] - R, x2: c[0], y2: c[1] + R, stroke: '#7ed957', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }, o);
  el('circle', { cx: c[0], cy: c[1], r: 3 * k, fill: 'var(--hl)' }, o);
  if (m.type !== 'G' && S.mouse) el('line', { x1: c[0], y1: c[1], x2: S.mouse[0], y2: S.mouse[1], stroke: 'var(--hl)', 'stroke-width': 1, 'stroke-dasharray': '3 3', 'vector-effect': 'non-scaling-stroke' }, o);
}
function drawDirs(b, o, k) {
  const straight = b.dirs.length === 1, sy = symOf(b);
  if (sy && (symMode(b) === 'mirror' || (symMode(b) === 'auto' && !(b.kind === 'fill' && ES.sym.symRings(ES.stitch.ringsOf(b), sy)))))
    ES.sym.transforms(sy).slice(1).forEach((t) => b.dirs.forEach((g) => { const q = g.map(t.f); el('path', { d: `M${q[0]}C${q[1]} ${q[2]} ${q[3]}`, fill: 'none', stroke: DIRCOL, 'stroke-width': 1.5, 'stroke-dasharray': '4 3', opacity: 0.6, 'vector-effect': 'non-scaling-stroke' }, o); }));
  b.dirs.forEach((g, gi) => {
    const d = `M${g[0]}C${g[1]} ${g[2]} ${g[3]}`;
    if (!straight) el('path', { d: `M${g[0]}L${g[1]}L${g[2]}L${g[3]}`, fill: 'none', stroke: '#fff', 'stroke-width': k, 'stroke-dasharray': `${3 * k} ${3 * k}`, opacity: 0.8 }, o);
    el('path', { d, fill: 'none', stroke: '#000', 'stroke-width': 6 * k, opacity: 0.25 }, o);
    const lineSel = [0, 1, 2, 3].every((i) => S.dsel && S.dsel.has(gi + ',' + i));
    el('path', { d, fill: 'none', stroke: DIRCOL, 'stroke-width': (lineSel ? 4.5 : 3.2) * k }, o);
    const hitL = el('path', { d, fill: 'none', stroke: 'transparent', 'stroke-width': 12 * k, class: 'hnd', style: 'cursor:pointer' }, o); hitL.dataset.dirline = gi + ',0';
    const a = Math.atan2(g[3][1] - g[2][1], g[3][0] - g[2][0]), e = g[3], al = 14 * k;
    el('path', { d: `M${e}l${Math.cos(a + 2.6) * al},${Math.sin(a + 2.6) * al}M${e}l${Math.cos(a - 2.6) * al},${Math.sin(a - 2.6) * al}`, stroke: DIRCOL, 'stroke-width': 3.2 * k, fill: 'none', 'stroke-linecap': 'round' }, o);
    g.forEach((p, pi) => {
      if (straight && pi % 3) return;
      const on = S.dsel && S.dsel.has(gi + ',' + pi);
      const h = el('circle', { cx: p[0], cy: p[1], r: (pi % 3 ? 5.5 : 7) * k * (on ? 1.25 : 1), fill: on ? '#fff' : pi % 3 ? '#fff' : DIRCOL, stroke: on ? 'var(--hl)' : DIRCOL, 'stroke-width': (on ? 3 : 2) * k, class: 'hnd' }, o);
      h.dataset.dir = `${gi},${pi}`;
    });
    const lab = straight ? Math.round(((Math.atan2(g[3][1] - g[0][1], g[3][0] - g[0][0]) * 180 / Math.PI % 180) + 180) % 180) + '°' : '向き' + (gi + 1);
    const m = straight ? G.lerp(g[0], g[3], 0.5) : g[0];
    el('text', { x: m[0] + 10 * k, y: m[1] - 10 * k, fill: straight ? '#fff' : DIRCOL, 'font-size': 14 * k, 'font-weight': 700, stroke: '#000', 'stroke-width': 3 * k, 'paint-order': 'stroke' }, o, lab);
  });
}
function drawPins(b, o, k) {
  const p = perOf(b); if (!p || !p.start) return;
  [[p.start, '#3fb950', '入', 0], [p.end, '#f85149', '出', 1]].forEach(([pt, c, t, i]) => {
    const h = el('circle', { cx: pt[0], cy: pt[1], r: 9 * k, fill: c, stroke: '#fff', 'stroke-width': 2 * k, class: 'hnd' }, o);
    if (i === 0) h.dataset.pin = '0';
    el('text', { x: pt[0], y: pt[1] + 4 * k, 'text-anchor': 'middle', 'font-size': 11 * k, 'font-weight': 800, fill: '#fff', 'pointer-events': 'none' }, o, t);
  });
}
function drawOrderOverlay(o, k) {
  const seq = sewBlocks().filter((b) => b.vis && perOf(b) && perOf(b).start);
  for (let i = 0; i < seq.length - 1; i++) {
    const a = perOf(seq[i]).end, c = perOf(seq[i + 1]).start, same = seq[i].c === seq[i + 1].c;
    if (same && G.dist(a, c) <= 30) continue;   // 3mm 以内は縫ってつなぐので線は出さない
    el('line', { x1: a[0], y1: a[1], x2: c[0], y2: c[1], stroke: same ? '#f85149' : '#d29922', 'stroke-width': 2 * k, 'stroke-dasharray': `${7 * k} ${5 * k}`, opacity: 0.9 }, o);
  }
  const placed = [];
  seq.forEach((b, i) => {
    let [cx, cy] = perOf(b).start, on = S.sel.includes(b.id) || S.hover === b.id;
    while (placed.some((q) => Math.hypot(q[0] - cx, q[1] - cy) < 30 * k)) cy += 30 * k;
    placed.push([cx, cy]);
    const pn = S.pick ? S.pick.indexOf(b.id) : -1;
    const c = el('circle', { cx, cy, r: (on ? 15 : 12) * k, fill: pn >= 0 ? '#3fb950' : on ? '#3d8bfd' : '#111', stroke: '#fff', 'stroke-width': 2 * k, opacity: 0.94, class: 'badge' }, o);
    c.dataset.b = b.id;
    el('text', { x: cx, y: cy + 4.5 * k, 'text-anchor': 'middle', 'font-size': 12.5 * k, 'font-weight': 800, fill: '#fff', 'pointer-events': 'none' }, o, pn >= 0 ? pn + 1 : S.pick ? '' : P.blocks.indexOf(b) + 1);
  });
}

// ---- 縫いの再生（針の単位で少しずつ） ----
let simParts = null;  // 色ごとの全体パスと、針の開始番号
function renderSimBase() {
  if (!R) { simParts = null; return; }
  simParts = []; let n = 0;
  // 「選んだものだけ」のときは、選んだブロックの縫い目だけで並べ直す
  const only = $('#simOnly') && $('#simOnly').checked && S.sel.length;
  if (only) { P.blocks.forEach((b) => { if (!S.sel.includes(b.id) || !b.vis) return; const p = perOf(b); if (!p) return; const runs = [...(p.ul || []), ...(p.top || [])].filter((r) => r.length);
      const cnt = runs.reduce((a, r) => a + r.length, 0); if (cnt) { simParts.push({ c: b.c, from: n, to: n + cnt, runs, stop: !!b.stopBefore, note: b.stopNote || '' }); n += cnt; } }); }
  else R.design.colors.forEach((c) => { const cnt = c.runs.reduce((a, r) => a + r.length, 0); simParts.push({ c: c.c, from: n, to: n + cnt, runs: c.runs, stop: c.stop, note: c.note }); n += cnt; });
  S.simTotal = n;
}
function updSim() {
  const total = simParts ? S.simTotal : 0; if (S.simV == null || S.simV > total) S.simV = total;
  const v = S.simV; $('#simR').max = total; $('#simR').value = v; $('#simCnt').textContent = `/ ${total.toLocaleString()}針`;
  const sn = $('#simN'); if (sn && document.activeElement !== sn) sn.value = Math.round(v);
  L.sim.innerHTML = '';
  const playing = S.ws === 3 && v < total;
  L.stitch.style.display = playing ? 'none' : ''; L.under.style.visibility = playing ? 'hidden' : '';
  // 仕上がり表示（canvas）のときは、縫い目を canvas に描き、ここでは針の位置の印だけを出す
  const rv = typeof RV !== 'undefined' && RV.on();
  if (rv) RV.sim(playing && simParts ? v : null);
  if (!playing || !simParts) { S.simCur = null; return; }
  let needle = null; S.simCur = null;
  for (const part of simParts) {
    if (part.from >= v) break;
    const col = hexOf(part.c);
    if (part.to <= v) { if (!rv) el('path', { d: runsD(part.runs), class: 'st', stroke: col, 'stroke-linejoin': 'round' }, L.sim); continue; }
    // 途中の色：v 針目まで
    let left = v - part.from; const runs = [];
    for (const r of part.runs) { if (left <= 0) break; const take = Math.min(r.length, left); runs.push(r.slice(0, Math.max(1, take))); left -= take; }
    if (!rv) el('path', { d: runsD(runs), class: 'st', stroke: col, 'stroke-linejoin': 'round' }, L.sim);
    const lr = runs[runs.length - 1]; needle = lr[lr.length - 1]; S.simCur = part;
  }
  if (needle) { const k = px(), g = el('g', {}, L.sim); el('circle', { cx: needle[0], cy: needle[1], r: 7 * k, fill: 'none', stroke: '#fff', 'stroke-width': 2 * k }, g); el('circle', { cx: needle[0], cy: needle[1], r: 2.5 * k, fill: '#f85149' }, g); }
}
let simT = 0;
function stopSim() { if (simT) { clearInterval(simT); simT = 0; $('#simPlay').textContent = '▶ 再生'; } }
function playSim() {
  if (simT) { stopSim(); return; }
  const total = simParts ? S.simTotal : 0; if (!total) return; if (S.simV >= total) S.simV = 0;
  $('#simPlay').textContent = '❚❚ 停止';
  simT = setInterval(() => {
    const prev = S.simCur; let nv = Math.min(total, S.simV + 6 * +$('#simSpd').value);
    // 「糸替えで止める」ときは、次の色の始めでぴったり止まる（行き過ぎない）
    if ($('#simStop').checked && simParts) { const nx = simParts.find((p) => p.from > S.simV && p.from < nv); if (nx) nv = nx.from + 1; }
    S.simV = nv; updSim();
    if ($('#simStop').checked && prev && S.simCur && prev !== S.simCur) { stopSim(); toast(S.simCur.stop && S.simCur.note ? `⏸ ${S.simCur.note}` : `糸替え：次は ${S.simCur.c} ${TH[S.simCur.c].nm}`); }
    if (S.simV >= total) { stopSim(); updSim(); }
  }, 33);
}

function setView(v) { S.view = v; const vw = document.getElementById('views'); if (vw) vw.classList.toggle('real', v === 'real'); cv.classList.remove('v-shape', 'v-stitch', 'v-real'); cv.classList.add('v-' + v); document.querySelectorAll('#views button').forEach((x) => x.classList.toggle('on', x.dataset.v === v)); if (typeof RV !== 'undefined') RV.mode(); }
// 色（止める所）の境目へ飛ぶ
function simJump(dir) {
  if (!simParts || !simParts.length) return; stopSim(); const v = S.simV;
  if (dir > 0) { const nx = simParts.find((p) => p.from > v); S.simV = nx ? nx.from + 1 : S.simTotal; }
  else { const cur = [...simParts].reverse().find((p) => p.from + 1 < v); S.simV = cur ? cur.from + 1 : 0; }
  updSim(); if (S.simCur && S.simCur.stop && S.simCur.note) toast(`⏸ ${S.simCur.note}`);
}
