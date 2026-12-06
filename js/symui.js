// 対称（ミラー・点対称・回転対称・万華鏡）の操作、ガイドと定規、吸い付き
'use strict';
const SYMCOL = '#b48cff', GUIDECOL = '#3ad6e8';
const SYM_TYPES = { mirror: 'ミラー', radial: '回転対称', kaleido: '万華鏡' };
const symMap = () => Object.fromEntries((P.syms || []).map((s) => [s.id, s]));
const symOf = (b) => (b && b.sym && (P.syms || []).find((s) => s.id === b.sym)) || null;
// 縫い方（対称ごと。古いデータでブロックにだけ入っているときはそれ）
const symMode = (b) => { const s = symOf(b); return (s && s.stitch) || b.symStitch || 'auto'; };
// 対称の名前（自分で付けた名前があればそれ）
function symName(s) { return (s.nm && s.nm.trim()) || symAutoName(s); }
function symAutoName(s) {
  if (s.type === 'mirror') { const a = ((s.a % 180) + 180) % 180; return `ミラー（${a === 90 ? '縦' : a === 0 ? '横' : Math.round(a) + '°'}）`; }
  if (s.type === 'radial') return s.n === 2 ? '点対称' : `回転対称 ×${s.n}`;
  return `万華鏡 ×${s.n}`;
}
function newSym(type, c, a = 90, n) { const s = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), type, c: c.slice(), a, n: n || (type === 'radial' ? 2 : type === 'kaleido' ? 3 : 2), snap: true, clip: true, merge: true, mergeDist: 2, stitch: 'auto' }; (P.syms = P.syms || []).push(s); return s; }
function selCenter() { const pts = [].concat(...selBlocks().map(blockPts)); if (!pts.length) return [0, 0]; const bb = G.bboxOf(pts); return [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2]; }
// 選んだブロックに対称をつける（同じ対称をこのブロックたちだけが使っていれば、その対称を直す）
function assignSym(type, c, a, n) {
  const bs = selBlocks(); if (!bs.length) { toast('先にブロックを選んでください'); return; }
  change(`${type === 'mirror' ? 'ミラー' : type === 'radial' ? (n === 2 ? '点対称' : '回転対称') : '万華鏡'}をつける`, () => {
    const cur = symOf(bs[0]), mine = cur && bs.every((b) => b.sym === cur.id) && P.blocks.filter((b) => b.sym === cur.id).length === bs.length;
    // 同じ軸（種類・中心・角度・数が同じ）の対称がもうあれば、それを使う（押すたびに同じ対称が増えないように）
    const angSame = (x) => { const d = (((x.a - a) % 180) + 180) % 180; return d < 0.5 || d > 179.5; };
    const same = !mine && (P.syms || []).find((x) => x.type === type && angSame(x) && (type === 'mirror' ? ES.sym.distToAxis(c, x) < 1 : G.dist(x.c, c) < 1 && x.n === (n || x.n)));
    if (same) { bs.forEach((b) => { b.sym = same.id; }); cleanSyms(); return; }
    const s = mine ? Object.assign(cur, { type, c: c.slice(), a, n: n || cur.n }) : newSym(type, c, a, n);
    bs.forEach((b) => { b.sym = s.id; }); cleanSyms();
  });
}
function clearSym() { const bs = selBlocks(); if (!bs.length) return; change('対称を外す', () => { bs.forEach((b) => { b.sym = null; }); cleanSyms(); }); }
// どのブロックもガイドも使っていない対称は消す（「これから作る形に使う」に選ばれているものは残す）
function cleanSyms() { P.syms = (P.syms || []).filter((s) => s.id === P.symAuto || P.blocks.some((b) => b.sym === s.id) || (P.guides || []).some((g) => g.sym === s.id)); }
// ---- 点の編集中の軸：越えない（クリップ。ミラーのみ）・近ければ軸の上へ（結合と同じ距離） ----
// rings で「元の側」を決める（点の多い側）
function symGuard(s, rings) {
  if (!s || s.type === 'radial' || (s.clip === false && s.merge === false) || !rings.length) return null;
  const dom = ES.sym.domain(s, s.type === 'mirror' ? ES.sym.majorSide(rings, s) : 1), tol = ES.sym.tolOf(s), clip = s.type === 'mirror' && s.clip !== false;
  return (q) => { let r = q; for (const h of dom) { const d = (r[0] - h.p[0]) * h.n[0] + (r[1] - h.p[1]) * h.n[1]; if ((clip && d < 0) || (tol && Math.abs(d) <= tol)) r = [r[0] - h.n[0] * d, r[1] - h.n[1] * d]; } return r; };
}
function guardOf(b) { const s = symOf(b); if (!s) return null; return symGuard(s, (b.paths || []).map((p) => G.flatten(p, 2)).filter((r) => r.length)); }
// 半分の形（軸の上に辺が1本乗っている閉じたパス）を、点とハンドルのまま写してつなぐ。角が丸まらず、点も増えない
// できないとき（軸をまたぐ・軸の上の辺が無い・2本以上）は null
function mirrorClosedPaths(paths, s) {
  if (!s || s.type !== 'mirror') return null;
  const tol = Math.max(ES.sym.tolOf(s), 1), t = s.a * Math.PI / 180, sd = (m) => (m.x - s.c[0]) * -Math.sin(t) + (m.y - s.c[1]) * Math.cos(t), out = [];
  for (const p of paths) {
    if (!p.closed || p.nodes.length < 3) return null;
    const n = p.nodes.length, d = p.nodes.map(sd), on = d.map((v) => Math.abs(v) <= tol);
    if (d.some((v) => v > tol) && d.some((v) => v < -tol)) return null;   // 軸をまたいでいる
    let k = -1; for (let i = 0; i < n; i++) if (on[i] && on[(i + 1) % n]) { if (k >= 0) return null; k = i; }
    if (k < 0) return null;
    const nodes = []; for (let j = 1; j <= n; j++) nodes.push(JSON.parse(JSON.stringify(p.nodes[(k + j) % n])));
    nodes[0].ix = nodes[0].x; nodes[0].iy = nodes[0].y; const z = nodes[n - 1]; z.ox = z.x; z.oy = z.y;   // 開いた辺の側のハンドルは消す
    const j = ES.sym.symPaths([{ closed: false, nodes }], s, tol); if (j.length !== 1 || !j[0].closed) return null;
    out.push(j[0]);
  }
  return out.length ? out : null;
}
// 対称を確定：写しを本物の形にする（あとから点を編集できる）
function applySym() {
  const bs = selBlocks().filter((b) => symOf(b)); if (!bs.length) return;
  if (bs.some((b) => b.kind === 'text')) { toast('文字の対称は確定できません（文字のまま残します）'); }
  const extra = [];
  change('対称を確定', () => bs.forEach((b) => {
    const s = symOf(b); if (b.kind === 'text') return;
    if (symMode(b) === 'mirror') {
      // 縫い目の対称を保つため、写しごとに別のブロックにして、向き線・入口も写す
      const half = b.kind === 'fill' ? ES.sym.domainPieces(ES.stitch.ringsOf(b), s) : null;
      const basePaths = half ? half.map((r) => G.smoothPath(G.simplifyRing(r, 0.8), true, 0)) : b.paths;
      ES.sym.transforms(s).forEach((t, i) => {
        const nb = i === 0 ? b : JSON.parse(JSON.stringify({ ...b, bb: undefined }));
        if (i > 0) { nb.id = ES.model.newId(); nb.nm = b.nm + ' 写し' + i; nb.pin = null; }
        nb.paths = JSON.parse(JSON.stringify(basePaths)); nb.sym = null;
        if (i > 0) { nb.paths.forEach((p) => { G.transformPath(p, t.f); if (t.mirrored) G.reversePath(p); }); if (nb.dirs) nb.dirs = nb.dirs.map((g) => g.map(t.f)); if (nb.pins) nb.pins = nb.pins.map(t.f); extra.push(nb); }
      });
      return;
    }
    if (b.kind === 'line' || b.kind === 'column') b.paths = ES.sym.symPaths(b.paths, s);
    else if (b.kind === 'fill' && mirrorClosedPaths(b.paths, s)) b.paths = mirrorClosedPaths(b.paths, s);
    else if (b.kind === 'punch') {
      // 帯：つながるときは1本の帯に。つながらないときは、写しを別の帯（ブロック）にする
      const j = ES.sym.symPunch(b.paths, s);
      if (j) b.paths = j;
      else ES.sym.transforms(s).slice(1).forEach((t, i) => { const nb = JSON.parse(JSON.stringify(b)); nb.id = ES.model.newId(); nb.nm = b.nm + ' 写し' + (i + 1); nb.pin = null; nb.sym = null;
        nb.paths.forEach((p) => G.transformPath(p, t.f)); if (nb.dirs) nb.dirs = nb.dirs.map((g) => g.map(t.f)); if (nb.pins) nb.pins = nb.pins.map(t.f); extra.push(nb); });
    }
    else { const merged = ES.sym.symRings(ES.stitch.ringsOf(b), s);
      if (merged) b.paths = merged.map((r) => G.smoothPath(G.simplifyRing(r, 0.8), true, 0));
      else { const out = []; ES.sym.transforms(s).forEach((t) => b.paths.forEach((p) => { const q = JSON.parse(JSON.stringify(p)); G.transformPath(q, t.f); if (t.mirrored) G.reversePath(q); out.push(q); })); b.paths = out; } }
    b.sym = null;
  }));
  // 写しのブロックも同じ「対称を確定」に入れる（⌘Z 1回で確定の前にもどる）
  if (extra.length) { extra.forEach(insertBlock); S.sel = S.sel.concat(extra.map((x) => x.id)); invalidate({ all: true }); scheduleSave(); }
  cleanSyms(); toast('対称を確定しました。写しの部分も点の編集ができます');
}
// 画面に出す、対称を反映した形（d 文字列）
function effectiveD(b) {
  const s = symOf(b); if (!s) return null;
  if (b.kind === 'line' || b.kind === 'column') return ES.sym.symPaths(b.paths, s).map((p) => G.pathD(p)).join('');
  // 帯：つながるときは1本の帯の形、つながらないときは帯の形を写す（ふちの線そのものは塗らない）
  if (b.kind === 'punch') {
    const ringD = (r) => (r ? 'M' + r.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z' : '');
    const j = symMode(b) !== 'mirror' && ES.sym.symPunch(b.paths, s); if (j) return ringD(ES.stitch.ringsOf({ kind: 'punch', paths: j })[0]);
    const r = ES.stitch.ringsOf(b)[0]; if (!r) return null; return ES.sym.transforms(s).slice(1).map((t) => ringD(r.map(t.f))).join('');
  }
  if (b.kind === 'fill') { const m = ES.sym.symRings(ES.stitch.ringsOf(b), s); if (m) return m.map((r) => 'M' + r.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z').join(''); }
  let d = ''; ES.sym.transforms(s).slice(1).forEach((t) => b.paths.forEach((p) => { const q = JSON.parse(JSON.stringify(p)); G.transformPath(q, t.f); d += G.pathD(q); }));
  return d;
}

// ---- 対称の軸の表示と操作 ----
// 選んでいるブロックの対称（なければ選んでいる対称）。軸の中心と向きのハンドルを出す
function activeSym() { const b = selBlocks()[0]; return symOf(b) || (S.symSel && (P.syms || []).find((s) => s.id === S.symSel)) || null; }
function drawSyms(o, k) {
  if (S.ws > 2 || !P.syms || !P.syms.length) return;
  const act = activeSym(), R = Math.max(S.vb.w, S.vb.h) * 2;
  for (const s of P.syms) {
    const on = act && act.id === s.id, g = el('g', { class: 'symax' + (on ? ' on' : ''), opacity: on ? 1 : 0.45 }, o);
    const line = (a) => { const t = a * Math.PI / 180, dx = Math.cos(t) * R, dy = Math.sin(t) * R; el('line', { x1: s.c[0] - dx, y1: s.c[1] - dy, x2: s.c[0] + dx, y2: s.c[1] + dy }, g); };
    const ray = (a) => { const t = a * Math.PI / 180; el('line', { x1: s.c[0], y1: s.c[1], x2: s.c[0] + Math.cos(t) * R, y2: s.c[1] + Math.sin(t) * R }, g); };
    if (s.type === 'mirror') line(s.a);
    else if (s.type === 'kaleido') for (let i = 0; i < s.n; i++) line(s.a + i * 180 / s.n);
    else for (let i = 0; i < s.n; i++) ray(s.a + i * 360 / s.n);
    if (!on) continue;
    // 中心と向きのハンドル
    const t = s.a * Math.PI / 180, L2 = 60 * k, hp = [s.c[0] + Math.cos(t) * L2, s.c[1] + Math.sin(t) * L2];
    el('circle', { cx: s.c[0], cy: s.c[1], r: 6 * k, class: 'symh', 'data-symc': s.id }, o);
    el('circle', { cx: hp[0], cy: hp[1], r: 5 * k, class: 'symh rot', 'data-syma': s.id }, o);
    el('text', { x: s.c[0] + 10 * k, y: s.c[1] - 10 * k, class: 'ovtext', 'font-size': 11 * k }, o, symName(s));
  }
}
function startSymHandle(e, t, p) {
  const s = (P.syms || []).find((x) => x.id === (t.dataset.symc || t.dataset.syma)); if (!s) return;
  let pushed = false; const once = () => { if (!pushed) { pushUndo('対称の軸を動かす'); pushed = true; } };
  if (t.dataset.symc) begin(e, { move: (q, ev) => { once(); s.c = snapPt(q, ev, true); invalidate({ shapes: true }); }, up: () => { if (pushed) { scheduleSave(); invalidate({ all: true }); } else if (S.symSel !== s.id || S.sel.length) openSymPanel(s.id); } });
  else begin(e, { move: (q, ev) => { once(); let a = Math.atan2(q[1] - s.c[1], q[0] - s.c[0]) * 180 / Math.PI; if (!ev.altKey) a = Math.round(a / 15) * 15; s.a = a; invalidate({ shapes: true }); }, up: () => { if (pushed) { scheduleSave(); invalidate({ all: true }); } } });
}

// ---- 軸を置く（ミラーツール O・右パネルのボタン・メニューは、どれもこれ） ----
// 種類：mirror（角度 S.mirrorAngle。省略時は縦）／point（点対称）／radial／kaleido。クリックで置く、ドラッグで向き（ミラー）、Enter で選んだものの中心
const MIRROR_KINDS = { mirror: 'ミラー', point: '点対称', radial: '回転対称', kaleido: '万華鏡' };
function startMirrorPlace(kind, angle, n) {
  if (!S.sel.length) { toast('先に対称にしたいブロックを選んでください'); return; }
  S.mirrorKind = kind; if (angle != null) S.mirrorAngle = angle; if (n) S.mirrorN = n;
  if (S.tool !== 'mirror') S.mirrorReturn = S.tool;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // ボタンのフォーカスを外す（Enter で置いたあと、もう一度押されないように）
  setTool('mirror');
  toast(`${kind === 'mirror' ? (S.mirrorAngle === 0 ? '横の軸' : '縦の軸') : MIRROR_KINDS[kind] + 'の中心'}を置く所をクリックしてください（選んだもののふち・中心・枠の中心に吸い付きます。Enter で選んだものの中心）`);
}
// 軸の置き場所の吸い付き：ガイド・対称の軸 → 選んだもののふちと中心・枠の中心（画面で 8px 以内）
function mirrorSnap(p, ev) {
  if (ev && ev.ctrlKey) return p;
  const q = snapPt(p, ev, true); if (q !== p && (q[0] !== p[0] || q[1] !== p[1])) return q;
  const pts = [].concat(...selBlocks().map(blockPts)); if (!pts.length) return p;
  const bb = G.bboxOf(pts), tol = 8 * px(), kind = S.mirrorKind || 'mirror', ang = S.mirrorAngle != null ? S.mirrorAngle : 90;
  const near = (v, cands) => { let best = null, bd = tol; for (const c of cands) { const d = Math.abs(v - c); if (d < bd) { bd = d; best = c; } } return best; };
  if (kind === 'mirror' && ang === 90) { const x = near(p[0], [bb.x0, (bb.x0 + bb.x1) / 2, bb.x1, 0]); return x == null ? p : [x, p[1]]; }
  if (kind === 'mirror' && ang === 0) { const y = near(p[1], [bb.y0, (bb.y0 + bb.y1) / 2, bb.y1, 0]); return y == null ? p : [p[0], y]; }
  for (const c of [[(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], [0, 0], [bb.x0, bb.y0], [bb.x1, bb.y0], [bb.x0, bb.y1], [bb.x1, bb.y1]]) if (G.dist(p, c) < tol) return c.slice();
  return p;
}
function placeMirror(c, a) {
  const kind = S.mirrorKind || 'mirror';
  if (kind === 'point') assignSym('radial', c, 0, 2);
  else if (kind === 'radial' || kind === 'kaleido') assignSym(kind, c, -90, S.mirrorN || (kind === 'radial' ? 6 : 3));
  else assignSym('mirror', c, a != null ? a : (S.mirrorAngle != null ? S.mirrorAngle : 90));
  L.draw.innerHTML = '';
  if (S.mirrorReturn) { const t = S.mirrorReturn; S.mirrorReturn = null; setTool(t); }
}
// 置く前の見本（マウスについてくる軸）
function drawMirrorPreview(p, ev) {
  if (S.tool !== 'mirror' || !S.sel.length || drag) return;
  const c = mirrorSnap(p, ev), kind = S.mirrorKind || 'mirror', R = Math.max(S.vb.w, S.vb.h) * 2, k = px(); L.draw.innerHTML = '';
  const st = { stroke: SYMCOL, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke' };
  if (kind === 'mirror') { const t = (S.mirrorAngle != null ? S.mirrorAngle : 90) * Math.PI / 180; el('line', { x1: c[0] - Math.cos(t) * R, y1: c[1] - Math.sin(t) * R, x2: c[0] + Math.cos(t) * R, y2: c[1] + Math.sin(t) * R, ...st }, L.draw); }
  el('circle', { cx: c[0], cy: c[1], r: 5 * k, fill: SYMCOL }, L.draw);
}
function downMirror(e, p, hitB) {
  if (!S.sel.length) { if (hitB) { selectBlock(hitB); toast('もう一度クリックした所に、対称の軸を置きます'); } else toast('先に対称にしたいブロックを選んでください'); return; }
  const kind = S.mirrorKind || 'mirror', c = mirrorSnap(p, e);
  if (e.altKey || kind !== 'mirror') { if (e.altKey) S.mirrorKind = 'point'; placeMirror(c); return; }
  let moved = false;
  begin(e, {
    move: (q, ev) => { moved = true; let a = Math.atan2(q[1] - c[1], q[0] - c[0]) * 180 / Math.PI; if (!ev.altKey) a = Math.round(a / 15) * 15;
      S.symDraft = { c, a }; L.draw.innerHTML = ''; const R = Math.max(S.vb.w, S.vb.h) * 2, t = a * Math.PI / 180;
      el('line', { x1: c[0] - Math.cos(t) * R, y1: c[1] - Math.sin(t) * R, x2: c[0] + Math.cos(t) * R, y2: c[1] + Math.sin(t) * R, stroke: SYMCOL, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke' }, L.draw); },
    up: () => { const a = moved && S.symDraft ? S.symDraft.a : null; S.symDraft = null; placeMirror(c, a); },
  });
}

// ---- ガイド（無限の直線。回転でき、対称もつけられる） ----
const guideLines = () => {
  // 対称つきのガイドは写しも含める
  const out = [];
  for (const g of (P.guides || [])) {
    out.push({ g, p: g.p, a: g.a });
    const s = g.sym && (P.syms || []).find((x) => x.id === g.sym);
    if (s) ES.sym.transforms(s).slice(1).forEach((t) => { const p2 = t.f(g.p), q2 = t.f([g.p[0] + Math.cos(g.a * Math.PI / 180) * 100, g.p[1] + Math.sin(g.a * Math.PI / 180) * 100]); out.push({ g, p: p2, a: Math.atan2(q2[1] - p2[1], q2[0] - p2[0]) * 180 / Math.PI, copy: true }); });
  }
  return out;
};
function drawGuides(o, k) {
  if (S.showGuides === false || S.ws > 2) return;
  const R = Math.max(S.vb.w, S.vb.h) * 3;
  for (const l of guideLines()) {
    const t = l.a * Math.PI / 180, on = S.guideSel === l.g.id && !l.copy;
    el('line', { x1: l.p[0] - Math.cos(t) * R, y1: l.p[1] - Math.sin(t) * R, x2: l.p[0] + Math.cos(t) * R, y2: l.p[1] + Math.sin(t) * R, class: 'guide' + (on ? ' on' : '') + (l.copy ? ' copy' : '') }, o);
  }
  const g = (P.guides || []).find((x) => x.id === S.guideSel);
  if (g) { const t = g.a * Math.PI / 180, hp = [g.p[0] + Math.cos(t) * 50 * k, g.p[1] + Math.sin(t) * 50 * k];
    el('circle', { cx: g.p[0], cy: g.p[1], r: 5 * k, class: 'guideh', 'data-gc': g.id }, o); el('circle', { cx: hp[0], cy: hp[1], r: 4.5 * k, class: 'guideh rot', 'data-ga': g.id }, o);
    el('text', { x: g.p[0] + 9 * k, y: g.p[1] - 9 * k, class: 'ovtext', 'font-size': 11 * k }, o, `ガイド ${fx(((g.a % 180) + 180) % 180)}°`); }
}
// 画面上の距離で、いちばん近いガイド
function hitGuide(e) {
  if (S.showGuides === false || S.guidesLocked || !P.guides || !P.guides.length) return null;
  const m = [e.clientX, e.clientY]; let best = null, bd = 5;
  for (const l of guideLines()) { if (l.copy) continue; const a = scr(l.p), t = l.a * Math.PI / 180, b = scr([l.p[0] + Math.cos(t) * 1000, l.p[1] + Math.sin(t) * 1000]);
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = Math.hypot(dx, dy) || 1, d = Math.abs((m[0] - a[0]) * dy - (m[1] - a[1]) * dx) / L2; if (d < bd) { bd = d; best = l.g; } }
  return best;
}
function addGuide(p, a) { const g = { id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), p: p.slice(), a, sym: null }; (P.guides = P.guides || []).push(g); return g; }
function startGuideDrag(e, g, p) {
  S.guideSel = g.id; S.sel = []; invalidate({ side: true, tools: true });
  const o = g.p.slice(); let pushed = false;
  begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('ガイドを動かす'); pushed = true; } g.p = [o[0] + q[0] - p[0], o[1] + q[1] - p[1]]; if (ev.shiftKey) { const t = g.a * Math.PI / 180, nx = -Math.sin(t), ny = Math.cos(t), d = (q[0] - p[0]) * nx + (q[1] - p[1]) * ny; g.p = [o[0] + nx * d, o[1] + ny * d]; } renderOverlay(); },
    up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
}
function startGuideHandle(e, t) {
  const g = (P.guides || []).find((x) => x.id === (t.dataset.gc || t.dataset.ga)); if (!g) return; let pushed = false;
  if (t.dataset.gc) begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('ガイドを動かす'); pushed = true; } g.p = snapPt(q, ev, true, g.id); renderOverlay(); }, up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
  else begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('ガイドを回す'); pushed = true; } let a = Math.atan2(q[1] - g.p[1], q[0] - g.p[0]) * 180 / Math.PI; if (!ev.altKey) a = Math.round(a / 15) * 15; g.a = a; renderOverlay(); }, up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
}
function delGuide() { if (!S.guideSel) return false; change('ガイドを消す', () => { P.guides = P.guides.filter((g) => g.id !== S.guideSel); S.guideSel = null; cleanSyms(); }); return true; }
function guidesFromSel() {
  const bs = selBlocks(); if (!bs.length) { toast('ブロックを選ぶと、その中心と上下左右にガイドを引きます'); return; }
  const bb = G.bboxOf([].concat(...bs.map(blockPts))), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  change('選んだものからガイド', () => { addGuide([cx, cy], 90); addGuide([cx, cy], 0); });
  toast('選んだものの中心に、縦と横のガイドを引きました');
}

// ---- 吸い付き（ガイド・対称の軸・その交点） ----
// screenOnly の距離 6px 以内なら線の上へ。交点はさらに優先
function snapPt(p, ev, always, skipId) {
  if (S.snap === false || (ev && ev.ctrlKey)) return p;
  const lines = [];
  if (S.showGuides !== false) for (const l of guideLines()) if (l.g.id !== skipId) lines.push(l);
  for (const s of (P.syms || [])) { if (s.snap === false) continue; if (s.type === 'mirror') lines.push({ p: s.c, a: s.a }); else if (s.type === 'kaleido') for (let i = 0; i < s.n; i++) lines.push({ p: s.c, a: s.a + i * 180 / s.n }); }
  if (!lines.length) return p;
  const tol = 6 * px(), near = [];
  for (const l of lines) { const t = l.a * Math.PI / 180, dx = Math.cos(t), dy = Math.sin(t), u = (p[0] - l.p[0]) * dx + (p[1] - l.p[1]) * dy, q = [l.p[0] + dx * u, l.p[1] + dy * u]; if (G.dist(p, q) < tol) near.push({ l, q, d: G.dist(p, q) }); }
  if (!near.length) { for (const s of (P.syms || [])) if (s.snap !== false && G.dist(p, s.c) < tol) return s.c.slice(); return p; }
  if (near.length >= 2) {
    // 交点
    const A = near[0].l, B = near[1].l, ta = A.a * Math.PI / 180, tb = B.a * Math.PI / 180, d1 = [Math.cos(ta), Math.sin(ta)], d2 = [Math.cos(tb), Math.sin(tb)];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) > 1e-6) { const w = [B.p[0] - A.p[0], B.p[1] - A.p[1]], s1 = (w[0] * d2[1] - w[1] * d2[0]) / den, x = [A.p[0] + d1[0] * s1, A.p[1] + d1[1] * s1]; if (G.dist(x, p) < tol * 1.5) return x; }
  }
  near.sort((x, y) => x.d - y.d); return near[0].q;
}

// ---- 定規（画面の上と左。mm の目盛り。ドラッグでガイドを出す） ----
function renderRulers() {
  const on = S.rulers !== false && S.ws <= 2;
  ['#rulerTop', '#rulerLeft', '#rulerCorner'].forEach((id) => { const e2 = $(id); if (e2) e2.classList.toggle('hidden', !on); });
  if (!on || !S.vb) return;
  const draw = (cvEl, horiz) => {
    const r = cvEl.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, W = Math.max(1, r.width), H = Math.max(1, r.height);
    cvEl.width = W * dpr; cvEl.height = H * dpr; const x = cvEl.getContext('2d'); x.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement); x.fillStyle = css.getPropertyValue('--panel'); x.fillRect(0, 0, W, H);
    x.strokeStyle = css.getPropertyValue('--sub'); x.fillStyle = css.getPropertyValue('--sub'); x.font = '9.5px -apple-system,sans-serif'; x.lineWidth = 1;
    const m = cv.getScreenCTM(), sr = cv.getBoundingClientRect(), k = horiz ? m.a : m.d, off = horiz ? m.e - r.left : m.f - r.top;
    // 目盛りの間隔（mm）を倍率に合わせて選ぶ
    const pxPerMM = k * MM, steps = [1, 2, 5, 10, 20, 50, 100]; let st = steps.find((s) => s * pxPerMM >= 40) || 100;
    const len = horiz ? W : H, v0 = (-off) / k / MM, v1 = (len - off) / k / MM;
    x.beginPath();
    for (let v = Math.floor(v0 / (st / 5)) * (st / 5); v <= v1; v += st / 5) {
      const s = off + v * MM * k, major = Math.abs(v / st - Math.round(v / st)) < 1e-6, h = major ? 9 : 4;
      if (horiz) { x.moveTo(s + 0.5, H); x.lineTo(s + 0.5, H - h); if (major) x.fillText(Math.round(v), s + 2, 9); }
      else { x.moveTo(W, s + 0.5); x.lineTo(W - h, s + 0.5); if (major) { x.save(); x.translate(9, s - 2); x.rotate(-Math.PI / 2); x.fillText(Math.round(v), 0, 0); x.restore(); } }
    }
    x.stroke();
    // マウスの位置
    if (S.mouseScr) { x.strokeStyle = css.getPropertyValue('--hl'); x.beginPath(); if (horiz) { const s = S.mouseScr[0] - r.left; x.moveTo(s + 0.5, 0); x.lineTo(s + 0.5, H); } else { const s = S.mouseScr[1] - r.top; x.moveTo(0, s + 0.5); x.lineTo(W, s + 0.5); } x.stroke(); }
  };
  draw($('#rulerTop'), true); draw($('#rulerLeft'), false);
}
function bindRulers() {
  // 定規からドラッグしてガイドを出す（上の定規は横のガイド、左は縦のガイド）
  [['#rulerTop', 0], ['#rulerLeft', 90]].forEach(([id, a]) => {
    const r = $(id); if (!r) return;
    r.onpointerdown = (e) => {
      e.preventDefault(); r.setPointerCapture(e.pointerId); pushUndo('ガイドを引く');
      const g = addGuide(svgPt(e), a); S.guideSel = g.id; S.showGuides = true;
      r.onpointermove = (ev) => { const q = svgPt(ev); g.p = snapPt(q, ev, true, g.id); renderOverlay(); };
      r.onpointerup = (ev) => { r.onpointermove = null; const sr = cv.getBoundingClientRect();
        if (ev.clientX < sr.left + 18 || ev.clientY < sr.top + 18) { undoStack.pop(); P.guides = P.guides.filter((x) => x.id !== g.id); S.guideSel = null; }   // 定規の上で離したら取り消し
        scheduleSave(); invalidate({ side: true }); };
    };
  });
}
