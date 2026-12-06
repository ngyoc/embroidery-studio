// ツールの操作（キャンバス上のマウス・キー）
// キーは Illustrator を基本に、Blender・Plasticity の「その場で変形（G/R/S）」を混ぜる（docs/keymap.md）
'use strict';
const TOOLS = {
  select: ['選択', 'V', 'クリック：選ぶ ／ Shift：追加で選ぶ ／ ドラッグ：動かす ／ 何もない所からドラッグ：囲んで選ぶ ／ G・R・S：移動・回転・拡大 ／ ダブルクリック：点の編集へ'],
  direct: ['ダイレクト選択', 'A', '点・ハンドルをドラッグ ／ 線をドラッグ：曲げる ／ Alt＋点をドラッグ：ハンドルを出す ／ 点をダブルクリック：角⇔曲線 ／ G・R・S：選んだ点を変形 ／ Esc：選択へもどる'],
  anchor: ['アンカーポイント', 'Shift+C', '点からドラッグ：ハンドルを出す ／ 点をクリック：角にする（ハンドルを消す） ／ ハンドルをドラッグ：片側だけ動かす'],
  addpt: ['点を追加', '+', '線の上をクリック：形を変えずに点を足す'],
  delpt: ['点を削除', '-', '点をクリック：消す'],
  pen: ['ペン', 'P', 'クリック：角 ／ ドラッグ：曲線 ／ Alt＋ドラッグ：片側のハンドルだけ ／ 始点をクリック：閉じる ／ 端点をクリック：続きを描く ／ Enter：確定 ／ Backspace：1点もどす ／ Esc：中止'],
  punch: ['マニュアルパンチ', 'K', '点を順にクリック ／ Z：直線ブロック（帯の左右を交互に）、X：曲線ブロック、V：走り、B：送り ／ Enter かダブルクリック：確定 ／ 右クリックか Backspace：1点もどす ／ Esc：中止'],
  column: ['柱', 'C', '中心の線をペンと同じ要領で描く ／ Enter：確定 ／ 幅は上のバーで指定'],
  lasso: ['投げ縄', 'Q', 'ドラッグで囲む ／ 離すと面ブロックになる'],
  wand: ['色で選ぶ', 'Y', '下絵の色をクリック：近い色の範囲 ／ Shift＋クリック：足す ／ Enter：面ブロックにする（糸は近い色を自動で選ぶ） ／ Esc：やめる'],
  rect: ['長方形', 'M', 'ドラッグ：描く ／ Shift：正方形 ／ Alt：中心から ／ 角の丸みは上のバーで'],
  ellipse: ['楕円', 'L', 'ドラッグ：描く ／ Shift：正円 ／ Alt：中心から'],
  polygon: ['多角形', 'Shift+M', 'ドラッグ：中心から描く ／ ドラッグ中に ↑↓：辺の数 ／ Shift：まっすぐ立てる'],
  star: ['星', 'Shift+L', 'ドラッグ：中心から描く ／ ドラッグ中に ↑↓：角の数 ／ Shift：まっすぐ立てる'],
  text: ['文字', 'T', 'クリック：そこに文字を置く ／ 文字・フォント・大きさは右のパネルで'],
  mirror: ['ミラー', 'O', 'ブロックを選んでクリック：そこに縦の対称軸 ／ ドラッグ：好きな向きの軸 ／ Alt＋クリック：点対称 ／ 上のバーで回転対称・万華鏡'],
  dir: ['向き線', 'D', '面を選んでドラッグ：糸の向きを引く ／ 1本＝一定の角度 ／ 2本以上＝線の間をなめらかに変化'],
  pin: ['入口', 'E', '緑の「入」をドラッグ：縫い始め ／ ダブルクリック：自動にもどす'],
  order: ['クリックした順に並べる', 'Shift+O', '縫いたい順にブロックをクリック ／ Enter：決定 ／ Esc：中止 ／ Backspace：1つもどす'],
  hand: ['手のひら', 'Space', 'ドラッグ：画面を動かす（Space を押している間・中ボタンでも同じ）'],
  zoom: ['ズーム', 'Z', 'クリック：拡大 ／ Alt＋クリック：縮小 ／ ⌘＋ホイールでも'],
};
const READY = {};
// ツールバーに出す短い名前
const SHORT = { punch: 'パンチ', mirror: 'ミラー', select: '選択', direct: 'ダイレクト', anchor: 'ハンドル', addpt: '点を足す', delpt: '点を消す', pen: 'ペン', column: '柱', lasso: '投げ縄', wand: '色で選ぶ', rect: '長方形', ellipse: '楕円', polygon: '多角形', star: '星', text: '文字', dir: '向き線', pin: '入口', order: '順番', hand: '手のひら', zoom: 'ズーム' };
// ツールバーの枠。複数あるものは長押しか右クリックで切り替える（Illustrator の隠れツールと同じ）
const SLOTS = [['選ぶ', [['select'], ['direct']]], ['作る', [['pen', 'addpt', 'delpt', 'anchor'], ['punch'], ['column'], ['rect', 'ellipse', 'polygon', 'star'], ['lasso'], ['wand'], ['text'], ['mirror']]], ['縫い', [['dir'], ['pin'], ['order']]], ['見る', [['zoom'], ['hand']]]];
const TOOLGROUPS = SLOTS.map(([g, slots]) => [g, [].concat(...slots)]);
// e.key そのまま（Shift つきは大文字）
const KEYMAP = { v: 'select', a: 'direct', p: 'pen', '+': 'addpt', '=': 'addpt', '-': 'delpt', C: 'anchor', c: 'column', q: 'lasso', y: 'wand', m: 'rect', l: 'ellipse', M: 'polygon', L: 'star', t: 'text', d: 'dir', e: 'pin', o: 'mirror', k: 'punch', O: 'order', z: 'zoom' };
const SHAPES = ['rect', 'ellipse', 'polygon', 'star'], PENS = ['pen', 'addpt', 'delpt', 'anchor'];
const isShape = (t) => SHAPES.includes(t);

function setTool(t) {
  if (t === 'order') { startPick(); return; }
  if (S.modal) cancelModal();
  if (S.wand && t !== 'wand') { S.wand = null; L.draw.innerHTML = ''; }
  if (S.draw && S.draw.punch && t !== 'punch') { finishPunch(); S.draw = null; L.draw.innerHTML = ''; }
  if (S.draw && !S.draw.punch && t !== S.tool && !(S.tool === 'pen' && PENS.includes(t))) finishDraw(true);
  if (S.measure && t !== S.tool) { S.measure = null; L.draw.innerHTML = ''; }
  // マニュアルパンチに入り直すときは、いつも「直線ブロック」から（前に使った走り・送りのまま始まって迷わないように）
  if (t === 'punch' && S.tool !== 'punch') { S.punchMode = 'line'; if (S.draw && S.draw.punch) S.draw = null; }
  if (['pen', 'addpt', 'delpt'].includes(S.tool) && t !== S.tool && !S.draw) L.draw.innerHTML = '';
  if (S.tool === 'mirror' && t !== 'mirror') { L.draw.innerHTML = ''; if (t !== S.mirrorReturn) S.mirrorReturn = null; }
  S.tool = t; if (!['direct', 'anchor', 'addpt', 'delpt', 'pen'].includes(t)) S.nsel = new Set();
  S.slotPick = S.slotPick || {}; SLOTS.forEach(([, slots]) => slots.forEach((s) => { if (s.includes(t)) S.slotPick[s[0]] = t; }));
  invalidate({ tools: true });
}

// ---- 画面座標での当たり判定（ハンドルを掴みやすくするため、DOM ではなく距離で判定） ----
const HIT_NODE = 9, HIT_HANDLE = 10, HIT_SEG = 7;
function scr(p) { const m = cv.getScreenCTM(); return [p[0] * m.a + m.e, p[1] * m.d + m.f]; }
const sdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const hasH = (n, w) => Math.abs(n[w + 'x'] - n.x) + Math.abs(n[w + 'y'] - n.y) > 0.01;
function editBlock() { const bs = selBlocks(); return bs.length === 1 && bs[0].kind !== 'text' ? bs[0] : null; }
// 表示中のハンドル（点の編集中は、選んだ点とその隣のハンドル。点を選んでいなければ全部）
function visibleHandles(b) {
  const out = [];
  b.paths.forEach((p, pi) => p.nodes.forEach((n, ni) => {
    const N = p.nodes.length, near = !S.nsel.size || S.nsel.has(pi + ',' + ni) || S.nsel.has(pi + ',' + ((ni + 1) % N)) || S.nsel.has(pi + ',' + ((ni - 1 + N) % N));
    if (!near) return;
    ['i', 'o'].forEach((w) => { if (hasH(n, w)) out.push({ pi, ni, w, p: [n[w + 'x'], n[w + 'y']] }); });
  }));
  return out;
}
function hitHandle(b, e) { const m = [e.clientX, e.clientY]; let best = null, bd = HIT_HANDLE; for (const h of visibleHandles(b)) { const d = sdist(scr(h.p), m); if (d < bd) { bd = d; best = h; } } return best; }
function hitNode(b, e) { const m = [e.clientX, e.clientY]; let best = null, bd = HIT_NODE; b.paths.forEach((p, pi) => p.nodes.forEach((n, ni) => { const d = sdist(scr([n.x, n.y]), m); if (d < bd) { bd = d; best = { pi, ni }; } })); return best; }
function hitSeg(b, e) {
  const m = [e.clientX, e.clientY]; let best = null, bd = HIT_SEG;
  b.paths.forEach((p, pi) => { for (let i = 0; i < G.segCount(p); i++) {
    const c = G.segPts(p, i).map(scr); let bt = 0, bdd = Infinity;
    for (let k = 0; k <= 32; k++) { const t = k / 32, d = sdist(G.bez(c[0], c[1], c[2], c[3], t), m); if (d < bdd) { bdd = d; bt = t; } }
    for (let st = 1 / 64; st > 1e-4; st /= 2) for (const t of [bt - st, bt + st]) { if (t < 0 || t > 1) continue; const d = sdist(G.bez(c[0], c[1], c[2], c[3], t), m); if (d < bdd) { bdd = d; bt = t; } }
    if (bdd < bd) { bd = bdd; best = { pi, seg: i, t: bt }; }
  } });
  return best;
}
const nodeAt = (b, k) => b.paths[k.pi].nodes[k.ni];
function moveNode(n, dx, dy) { n.x += dx; n.y += dy; n.ix += dx; n.iy += dy; n.ox += dx; n.oy += dy; }
// 45°刻みに固定
function constrain(from, to) { const dx = to[0] - from[0], dy = to[1] - from[1], l = Math.hypot(dx, dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); return [from[0] + Math.cos(a) * l, from[1] + Math.sin(a) * l]; }
// なめらかな点なら反対側のハンドルを一直線に保つ（長さはそのまま）
function alignOpposite(n, w) {
  if (!n.smooth) return; const o = w === 'o' ? 'i' : 'o', len = Math.hypot(n[o + 'x'] - n.x, n[o + 'y'] - n.y), hl = Math.hypot(n[w + 'x'] - n.x, n[w + 'y'] - n.y);
  if (len < 0.01 || hl < 0.01) return; n[o + 'x'] = n.x - (n[w + 'x'] - n.x) / hl * len; n[o + 'y'] = n.y - (n[w + 'y'] - n.y) / hl * len;
}
// 形を変えずに点を足す（ド・カステリョの分割）
function splitSeg(p, seg, t) {
  const N = p.nodes.length, a = p.nodes[seg], b = p.nodes[(seg + 1) % N], c = G.segPts(p, seg), L = (u, v) => G.lerp(u, v, t);
  const p01 = L(c[0], c[1]), p12 = L(c[1], c[2]), p23 = L(c[2], c[3]), p012 = L(p01, p12), p123 = L(p12, p23), q = L(p012, p123);
  const line = Math.abs(a.ox - a.x) + Math.abs(a.oy - a.y) + Math.abs(b.ix - b.x) + Math.abs(b.iy - b.y) < 0.02;
  const n = G.mkNode(q[0], q[1]);
  if (!line) { [a.ox, a.oy] = p01; [n.ix, n.iy] = p012; [n.ox, n.oy] = p123; [b.ix, b.iy] = p23; n.smooth = true; }
  p.nodes.splice(seg + 1, 0, n); return seg + 1;
}
function toggleSmooth(path, ni) {
  const n = path.nodes[ni], N = path.nodes.length;
  if (hasH(n, 'i') || hasH(n, 'o')) { n.ix = n.ox = n.x; n.iy = n.oy = n.y; n.smooth = false; return; }
  const prev = path.nodes[(ni - 1 + N) % N], next = path.nodes[(ni + 1) % N];
  const tx = (next.x - prev.x) / 6, ty = (next.y - prev.y) / 6;
  n.ix = n.x - tx; n.iy = n.y - ty; n.ox = n.x + tx; n.oy = n.y + ty; n.smooth = true;
}
// 向き線を消す（4点とも選んでいる線。最後の1本は残す）
function deleteDirs() {
  const b = editBlock(); if (!b || !b.dirs || !S.dsel || !S.dsel.size) return false;
  const full = b.dirs.map((g, gi) => [0, 1, 2, 3].every((i) => S.dsel.has(gi + ',' + i)));
  if (!full.some(Boolean)) return false;
  if (full.every(Boolean)) { toast('向き線は1本は残します'); return true; }
  change('向き線を消す', () => { b.dirs = b.dirs.filter((g, gi) => !full[gi]); S.dsel = new Set(); });
  return true;
}
function deleteNode() {
  const b = editBlock(); if (!b || !S.nsel.size) return false;
  if (b.kind === 'punch') { const idx = [...new Set([...S.nsel].map((k) => +k.split(',')[1]))].sort((x, y) => y - x); if (b.paths[0].nodes.length - idx.length < 2) { toast('帯は縫い方向線が2本以上必要です'); return true; } change('縫い方向線を消す', () => { idx.forEach((i) => { b.paths[0].nodes.splice(i, 1); b.paths[1].nodes.splice(i, 1); }); S.nsel = new Set(); }); return true; }
  const keys = [...S.nsel].map((k) => k.split(',').map(Number)).sort((x, y) => y[1] - x[1]);
  for (const [pi] of keys) { const p = b.paths[pi], cnt = keys.filter((k) => k[0] === pi).length; if (p.nodes.length - cnt < (p.closed ? 3 : 2) && !(p.closed && p.nodes.length - cnt === 2 && p.nodes.some((n) => n.smooth))) { toast('これ以上は点を消せません（形がなくなります）'); return true; } }
  change('点を消す', () => { keys.forEach(([pi, ni]) => b.paths[pi].nodes.splice(ni, 1)); S.nsel = new Set(); });
  return true;
}

// ---- ポインター ----
let drag = null, space = false;
cv.addEventListener('pointerdown', (e) => {
  if (e.button === 2) { if (S.modal) { e.preventDefault(); cancelModal(); } return; }
  if (document.activeElement && document.activeElement.matches('input,select,textarea')) document.activeElement.blur();
  const p = svgPt(e), t = e.target;
  if (S.modal) { e.preventDefault(); confirmModal(); return; }
  hideAdjust(); closePops();
  if (space || S.tool === 'hand' || e.button === 1) { startPan(e); return; }
  if (S.measure) { measureClick(p); return; }
  // 重ね表示のハンドル（向き線・入口・下絵の角）
  if (t.dataset && (t.dataset.dir || t.dataset.dirline || t.dataset.pin || t.dataset.ulh)) { e.preventDefault(); startOverlayHandle(e, t, p); return; }
  // 密度のグラデーションの中心
  if (t.dataset && t.dataset.gradc) { e.preventDefault(); const b = byId(t.dataset.gradc); let pushed = false;
    begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('グラデーションの中心'); pushed = true; } b.grad.c = snapPt(q, ev); invalidate({}); }, up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } }); return; }
  // 対称の軸・ガイドのハンドルは選択系のツールのときだけ（ミラーツールやペンの操作を横取りしない）
  const selTool = ['select', 'direct', 'anchor', 'dir', 'pin'].includes(S.tool);
  if (selTool && t.dataset && (t.dataset.symc || t.dataset.syma)) { e.preventDefault(); startSymHandle(e, t, p); return; }
  if (selTool && t.dataset && (t.dataset.gc || t.dataset.ga)) { e.preventDefault(); startGuideHandle(e, t); return; }
  if (t.classList && t.classList.contains('badge') && S.ws === 3) { if (S.pick) pickAdd(t.dataset.b); else selectBlock(t.dataset.b, e.shiftKey); return; }
  const hitEl = t.closest && t.closest('#g-shapes [data-b]'), hitB = hitEl ? hitEl.dataset.b : null;
  if (S.eyedrop) { pickColorAt(p); return; }
  if (S.pick) { if (hitB) pickAdd(hitB); return; }
  if (S.ws === 4) return;
  const tool = S.tool;
  if (tool === 'select') downSelect(e, p, hitB);
  else if (tool === 'direct') downDirect(e, p, hitB);
  else if (tool === 'anchor') downAnchorTool(e, p, hitB);
  else if (tool === 'addpt') downAddPt(e, p, hitB);
  else if (tool === 'delpt') downDelPt(e, p, hitB);
  else if (tool === 'punch') downPunch(e, p);
  else if (tool === 'pen' || tool === 'column') downPen(e, p);
  else if (tool === 'lasso') downLasso(e, p);
  else if (isShape(tool)) downShape(e, p);
  else if (tool === 'mirror') downMirror(e, p, hitB);
  else if (tool === 'dir') downDir(e, p, hitB);
  else if (tool === 'pin') downPin(e, p, hitB);
  else if (tool === 'zoom') zoomAt(e.altKey ? 0.8 : 1.25, p[0], p[1]);
  else if (tool === 'wand') wandClick(p, e.shiftKey);
  else if (tool === 'text') { const tb = (hitB && byId(hitB).kind === 'text') ? byId(hitB) : P.blocks.slice().reverse().find((b) => b.kind === 'text' && b.vis && !b.hidden && !b.locked && (() => { const q = G.bboxOf(blockPts(b)); return p[0] >= q.x0 - 10 && p[0] <= q.x1 + 10 && p[1] >= q.y0 - 10 && p[1] <= q.y1 + 10; })());
    if (tb) { selectBlock(tb.id, false, true); setTimeout(() => { const i = document.getElementById('txIn'); if (i) { i.focus(); i.select(); } }, 60); } else addText(p); }
});
window.addEventListener('pointermove', (e) => {
  const p = svgPt(e); S.mouse = p; S.mouseScr = [e.clientX, e.clientY];
  if (S.ws !== 4) { const pos = $('#pos'); if (pos) pos.textContent = `X ${fx(p[0] / MM)} Y ${fx(p[1] / MM)}mm`; }
  if (S.modal) { updateModal(e); return; }
  if (drag) { if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 3) return; drag.moved = true; drag.move && drag.move(p, e); }
  else if (S.draw) { S.draw.mouse = p; renderDraw(); cv.style.cursor = S.draw.nodes && penHot(S.draw, S.mouseScr) ? 'pointer' : ''; }
  else if (S.measure) { S.measure.mouse = p; drawMeasure(); }
  else { hoverCursor(e); if (S.tool === 'mirror') drawMirrorPreview(p, e); else if (['pen', 'addpt', 'delpt'].includes(S.tool)) drawPenHover(e); }
});
window.addEventListener('pointerup', (e) => { if (!drag) return; const d = drag; drag = null; d.up && d.up(svgPt(e), e); });
cv.addEventListener('dblclick', (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.pin) { const b = selBlocks()[0]; if (b) change('入口を自動にもどす', () => { b.start = 'auto'; b.pins = null; }); return; }
  if (S.draw && S.draw.punch) { finishPunch(); return; }   // マニュアルパンチ：ダブルクリックで確定
  // 選択ツールでブロックをダブルクリック：そのブロックの点の編集へ（文字なら文字の欄へ）
  if (S.tool === 'select') { const h = t.closest && t.closest('#g-shapes [data-b]'); if (h) { const hb = byId(h.dataset.b);
    if (hb && hb.kind === 'text') { selectBlock(hb.id, false, true); setTimeout(() => { const i = document.getElementById('txIn'); if (i) { i.focus(); i.select(); } }, 60); return; }
    if (hb && hb.kind !== 'stitch' && hb.kind !== 'feed') { selectBlock(hb.id, false, true); setTool('direct'); return; } } }
  // 点をダブルクリック：角⇔曲線（Plasticity と同じ感覚）
  const b = editBlock(); if (b && (S.tool === 'direct' || S.tool === 'anchor')) { const h = hitNode(b, e); if (h) change('角と曲線の切り替え', () => toggleSmooth(b.paths[h.pi], h.ni)); }
});
// スクロール：ふつうは画面を動かす（トラックパッドの2本指もそのまま動く）。Shift で横に。
// ズーム：⌥（Option・Alt）か ⌘（Ctrl）を押しながらスクロール、またはトラックパッドのピンチ（Illustrator・Figma と同じ）
cv.addEventListener('wheel', (e) => {
  e.preventDefault(); const p = svgPt(e);
  // 行・ページ単位（マウスのホイールの一部）は画素に直す
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.ctrlKey || e.metaKey || e.altKey) {
    // ピンチ（ctrlKey つきの細かい値）はそのまま、ホイールの1目盛り（大きい値）は1段 1.15 倍くらいに抑える
    const d = e.ctrlKey && !e.metaKey && Math.abs(dy) < 50 ? dy * 0.01 : Math.sign(dy || dx) * Math.min(0.14, Math.abs(dy || dx) * 0.0015);
    zoomAt(Math.exp(-d), p[0], p[1]);
  } else { const k = px(); const sx = e.shiftKey && !dx ? dy : dx, sy = e.shiftKey && !dx ? 0 : dy; S.vb.x += sx * k; S.vb.y += sy * k; applyVB(); }
}, { passive: false });
cv.addEventListener('contextmenu', (e) => {
  e.preventDefault(); if (S.modal) return;
  if (e.ctrlKey && e.button === 0) { const x = e.clientX, y = e.clientY, t0 = e.target; S.ctxWait = { x, y };
    const up = (ev) => { window.removeEventListener('pointerup', up, true); const w = S.ctxWait; S.ctxWait = null; if (w && Math.hypot(ev.clientX - x, ev.clientY - y) < 4) { const t = t0.closest && t0.closest('#g-shapes [data-b]'); if (t) { if (!S.sel.includes(t.dataset.b)) selectBlock(t.dataset.b); openCtxMenu(x, y); } } };
    window.addEventListener('pointerup', up, true); return; }
  if (S.draw && S.draw.punch) { S.draw.pts.pop(); renderDraw(); return; }   // マニュアルパンチ：右クリックで1点もどす
  const t = e.target.closest && e.target.closest('#g-shapes [data-b]');
  if (t) { if (!S.sel.includes(t.dataset.b)) selectBlock(t.dataset.b); openCtxMenu(e.clientX, e.clientY); }
});
function begin(e, extra) { drag = { sx: e.clientX, sy: e.clientY, moved: false, ...extra }; }
function startPan(e) {
  const v0 = { ...S.vb }; cv.classList.add('pan');
  begin(e, { move: (p, ev) => { const k = px(); S.vb.x = v0.x - (ev.clientX - drag.sx) * k; S.vb.y = v0.y - (ev.clientY - drag.sy) * k; applyVB(); }, up: () => { if (!space) cv.classList.remove('pan'); } });
}
// カーソルの形で「ここで何が起きるか」を知らせる
function hoverCursor(e) {
  const b = editBlock(); let c = '';
  if (b && ['direct', 'anchor', 'addpt', 'delpt', 'pen'].includes(S.tool)) {
    if (hitHandle(b, e) && S.tool !== 'addpt' && S.tool !== 'delpt') c = 'move';
    else if (hitNode(b, e)) c = S.tool === 'delpt' || (S.tool === 'pen' && !S.draw) ? 'not-allowed' : S.tool === 'anchor' ? 'alias' : 'move';
    else if (hitSeg(b, e)) c = S.tool === 'addpt' || (S.tool === 'pen' && !S.draw) ? 'copy' : S.tool === 'direct' ? 'grab' : '';
  }
  cv.style.cursor = c;
}

// ---- 選択・移動・囲んで選ぶ ----
// グループの仲間はまとめて選ぶ（single のとき、ダイレクト選択のときは1つだけ）
function selectBlock(id, add, single) {
  const ids = groupIds(id, single);
  if (add) S.sel = S.sel.includes(id) ? S.sel.filter((x) => !ids.includes(x)) : [...new Set([...S.sel, ...ids])];
  else if (!(S.sel.length === ids.length && ids.every((x) => S.sel.includes(x)))) S.sel = ids;
  S.nsel = new Set(); S.dsel = new Set(); S.ulSel = false; S.guideSel = null; invalidate({ side: true, tools: true });
}
function translateBlock(b, dx, dy) { transformBlock(b, ([x, y]) => [x + dx, y + dy]); }
// ブロックの形・向き線・入口・文字の位置をまとめて変換する
function transformBlock(b, f, scale) {
  if (b.kind === 'stitch') { b.st = (b.st || []).map((r) => r.map((p) => f(p).map(Math.round))); if (scale) b.scl = (b.scl || 1) * scale; return; }
  b.paths.forEach((p) => G.transformPath(p, f));
  if (b.dirs) b.dirs = b.dirs.map((g) => g.map(f));
  if (b.pins) b.pins = b.pins.map(f);
  if (b.kind === 'text') { [b.x, b.y] = f([b.x, b.y]); if (scale) { b.size = Math.round(b.size * scale * 10) / 10; if (b.radius) b.radius = Math.round(b.radius * scale * 10) / 10; } }
}
function downSelect(e, p, hitB) {
  // 下絵を動かせるとき（固定を外したとき）
  if (!hitB && P.underlay && P.underlay.locked === false && inUnderlay(p)) { startUnderlayMove(e, p); return; }
  if (hitB) {
    if (e.shiftKey) { selectBlock(hitB, true, e.altKey); return; }
    if (!S.sel.includes(hitB) || e.altKey) selectBlock(hitB, false, e.altKey);
    startMoveDrag(e, p, S.sel.filter((id) => byId(id) && !byId(id).locked));
    return;
  }
  // ガイドの上なら、ガイドを選んで動かす
  const hg = hitGuide(e); if (hg) { startGuideDrag(e, hg, p); return; }
  if (S.guideSel) { S.guideSel = null; invalidate({ side: true }); }
  if (!e.shiftKey && (S.sel.length || S.ulSel)) { S.sel = []; S.ulSel = false; invalidate({ side: true, tools: true }); }
  marquee(e, p, (x0, y0, x1, y1) => {
    const hit = [].concat(...P.blocks.filter((b) => b.vis && !b.hidden && !b.locked && blockPts(b).some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)).map((b) => groupIds(b.id)));
    S.sel = [...new Set(e.shiftKey ? [...S.sel, ...hit] : hit)];
  });
}
// 動かしている間は見た目だけずらし、離したときに形を書き換える（重い再計算を1回にする）
function startMoveDrag(e, p, ids) {
  const groups = []; ids.forEach((id) => [L.shapes, L.stitch, L.under].forEach((g) => g.querySelectorAll(`[data-b="${id}"]`).forEach((x) => groups.push(x))));
  let d = [0, 0];
  begin(e, {
    move: (q, ev) => { d = [q[0] - p[0], q[1] - p[1]]; if (ev.shiftKey) { if (Math.abs(d[0]) > Math.abs(d[1])) d[1] = 0; else d[0] = 0; }
      groups.forEach((x) => x.setAttribute('transform', `translate(${d[0]},${d[1]})`)); L.ov.setAttribute('transform', `translate(${d[0]},${d[1]})`); },
    up: () => { groups.forEach((x) => x.removeAttribute('transform')); L.ov.removeAttribute('transform');
      if (d[0] || d[1]) change('動かす', () => ids.forEach((id) => translateBlock(byId(id), d[0], d[1]))); },
  });
}
function marquee(e, p, onDone) {
  begin(e, {
    move: (q) => { S.marquee = [p[0], p[1], q[0], q[1]]; renderOverlay(); },
    up: () => { const m = S.marquee; S.marquee = null;
      if (m) onDone(Math.min(m[0], m[2]), Math.min(m[1], m[3]), Math.max(m[0], m[2]), Math.max(m[1], m[3]));
      invalidate({ side: true, tools: true }); },
  });
}
function nudge(dx, dy) {
  const b = editBlock();
  if (b && S.dsel && S.dsel.size && b.dirs) { change('向き線を動かす', () => { S.dsel.forEach((k) => { const [g, i] = k.split(',').map(Number); if (b.dirs[g]) b.dirs[g][i] = [b.dirs[g][i][0] + dx, b.dirs[g][i][1] + dy]; }); b.dirsAuto = false; }); return; }
  if (S.tool === 'direct' && b && S.nsel.size) { const gd = guardOf(b);   // 矢印キーでも対称の軸を越えない・軸の近くは軸の上へ
    change('点を動かす', () => S.nsel.forEach((k) => { const n = nodeAt(b, toKey(k)); let t = [n.x + dx, n.y + dy]; if (gd) t = gd(t); moveNode(n, t[0] - n.x, t[1] - n.y); }), { shapes: true }); return; }
  if (!S.sel.length) return; const bs = selBlocks().filter((b2) => !b2.locked); if (!bs.length) { toast('ロックしているので動かせません'); return; }
  change('動かす', () => bs.forEach((b2) => translateBlock(b2, dx, dy)));
}
const toKey = (k) => { const [pi, ni] = k.split(',').map(Number); return { pi, ni }; };

// ---- ダイレクト選択（点・ハンドル・線） ----
function downDirect(e, p, hitB) {
  const b = editBlock();
  if (b) {
    const hh = hitHandle(b, e); if (hh) { startHandleDrag(e, b, hh, e.altKey); return; }
    const hn = hitNode(b, e);
    if (hn) {
      if (e.altKey) { pullHandles(e, b, hn); return; }     // Alt＋点のドラッグ：ハンドルを出す
      const k = hn.pi + ',' + hn.ni;
      if (e.shiftKey) { if (S.nsel.has(k)) S.nsel.delete(k); else S.nsel.add(k); renderOverlay(); renderCtx(); return; }
      if (!S.nsel.has(k)) { S.nsel = new Set([k]); renderOverlay(); renderCtx(); }
      startNodesDrag(e, b, p); return;
    }
    const hs = hitSeg(b, e); if (hs) { startSegDrag(e, b, hs, p); return; }
  }
  if (hitB && (!b || hitB !== b.id)) { selectBlock(hitB, false); return; }
  // 何もない所：点を囲んで選ぶ（ブロックを選んでいなければブロックを選ぶ）
  if (!e.shiftKey) S.nsel = new Set();
  marquee(e, p, (x0, y0, x1, y1) => {
    const eb = editBlock();
    if (eb) eb.paths.forEach((pp, pi) => pp.nodes.forEach((n, ni) => { if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1) S.nsel.add(pi + ',' + ni); }));
    if (!eb || !S.nsel.size) { const hit = P.blocks.filter((x) => x.vis && !x.hidden && blockPts(x).some(([x2, y2]) => x2 >= x0 && x2 <= x1 && y2 >= y0 && y2 <= y1)).map((x) => x.id); if (hit.length) S.sel = hit.slice(0, 1); }
  });
}
function startNodesDrag(e, b, p) {
  // ドラッグを始めた時の位置から動かす（対称の軸で止まった点が、マウスからずれないように）。Ctrl で軸の制限なし
  let pushed = false; const start = p, keys = [...S.nsel].map(toKey), orig = keys.map((k) => { const n = nodeAt(b, k); return [n.x, n.y]; }), guard = guardOf(b);
  begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('点を動かす'); pushed = true; }
      const tgt = ev.shiftKey ? constrain(start, q) : (keys.length === 1 ? snapPt(q, ev) : q), dx = tgt[0] - start[0], dy = tgt[1] - start[1];
      keys.forEach((k, i) => { const n = nodeAt(b, k); let t = [orig[i][0] + dx, orig[i][1] + dy]; if (guard && !ev.ctrlKey) t = guard(t); moveNode(n, t[0] - n.x, t[1] - n.y); });
      invalidate({ shapes: true, noCalc: true }); },
    up: () => { if (pushed) { invalidate({ shapes: true }); scheduleSave(); } } });
}
function startHandleDrag(e, b, h, breakIt) {
  const n = b.paths[h.pi].nodes[h.ni]; let pushed = false;
  begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('ハンドルを動かす'); pushed = true; }
      if (breakIt || ev.altKey) n.smooth = false;
      const t = ev.shiftKey ? constrain([n.x, n.y], q) : q; n[h.w + 'x'] = t[0]; n[h.w + 'y'] = t[1]; alignOpposite(n, h.w);
      invalidate({ shapes: true, noCalc: true }); },
    up: () => { if (pushed) { invalidate({ shapes: true }); scheduleSave(); } } });
}
// 点からドラッグしてハンドルを出す（反対側は左右対称）
function pullHandles(e, b, hn) {
  const n = b.paths[hn.pi].nodes[hn.ni]; let pushed = false; S.nsel = new Set([hn.pi + ',' + hn.ni]);
  begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('ハンドルを出す'); pushed = true; }
      const t = ev.shiftKey ? constrain([n.x, n.y], q) : q; n.ox = t[0]; n.oy = t[1]; n.ix = 2 * n.x - t[0]; n.iy = 2 * n.y - t[1]; n.smooth = true;
      invalidate({ shapes: true, noCalc: true }); },
    up: () => { if (pushed) { invalidate({ shapes: true }); scheduleSave(); } } });
}
// 線をドラッグして曲げる（曲線）・動かす（直線）
function startSegDrag(e, b, hs, p) {
  const path = b.paths[hs.pi], a = path.nodes[hs.seg], c = path.nodes[(hs.seg + 1) % path.nodes.length];
  S.nsel = new Set([hs.pi + ',' + hs.seg, hs.pi + ',' + ((hs.seg + 1) % path.nodes.length)]); renderOverlay();
  const straight = !hasH(a, 'o') && !hasH(c, 'i'), a0 = [a.x, a.y], c0 = [c.x, c.y], gd = guardOf(b); let pushed = false;
  const t = Math.min(0.9, Math.max(0.1, hs.t)), k = 1 / (3 * t * (1 - t) * ((1 - t) ** 2 + t * t)), h1 = [a.ox, a.oy], h2 = [c.ix, c.iy];
  begin(e, { move: (q, ev) => {
      if (!pushed) { pushUndo(straight && !ev.altKey ? '線を動かす' : '線を曲げる'); pushed = true; }
      // 直線の辺を動かす：始めの位置から動かし、対称の軸は越えない（Ctrl で越えられる）
      if (straight && !ev.altKey) { const dx = q[0] - p[0], dy = q[1] - p[1], to = (n, o) => { let t2 = [o[0] + dx, o[1] + dy]; if (gd && !ev.ctrlKey) t2 = gd(t2); moveNode(n, t2[0] - n.x, t2[1] - n.y); }; to(a, a0); if (c !== a) to(c, c0); }
      else { const dx = q[0] - p[0], dy = q[1] - p[1]; a.ox = h1[0] + dx * k * (1 - t); a.oy = h1[1] + dy * k * (1 - t); c.ix = h2[0] + dx * k * t; c.iy = h2[1] + dy * k * t; alignOpposite(a, 'o'); alignOpposite(c, 'i'); }
      invalidate({ shapes: true, noCalc: true }); },
    up: () => { if (pushed) { invalidate({ shapes: true }); scheduleSave(); } } });
}
// ---- アンカーポイント・点の追加・点の削除 ----
function downAnchorTool(e, p, hitB) {
  const b = editBlock(); if (!b) { if (hitB) selectBlock(hitB); return; }
  const hh = hitHandle(b, e); if (hh) { startHandleDrag(e, b, hh, true); return; }
  const hn = hitNode(b, e);
  if (hn) {
    const n = b.paths[hn.pi].nodes[hn.ni]; S.nsel = new Set([hn.pi + ',' + hn.ni]);
    // ドラッグならハンドルを出す、クリックだけなら角にする
    let moved = false, pushed = false;
    begin(e, { move: (q, ev) => { moved = true; if (!pushed) { pushUndo('ハンドルを出す'); pushed = true; }
        const t = ev.shiftKey ? constrain([n.x, n.y], q) : q; n.ox = t[0]; n.oy = t[1]; n.ix = 2 * n.x - t[0]; n.iy = 2 * n.y - t[1]; n.smooth = true; invalidate({ shapes: true, noCalc: true }); },
      up: () => { if (!moved) change('角にする', () => { n.ix = n.ox = n.x; n.iy = n.oy = n.y; n.smooth = false; }); else { invalidate({ shapes: true }); scheduleSave(); } } });
    return;
  }
  if (hitB && hitB !== b.id) selectBlock(hitB);
}
function downAddPt(e, p, hitB) {
  const b = editBlock(); if (!b) { if (hitB) selectBlock(hitB); return; }
  const hs = hitSeg(b, e); if (!hs) { if (hitB && hitB !== b.id) selectBlock(hitB); return; }
  if (b.kind === 'punch') { change('縫い方向線を足す', () => { splitSeg(b.paths[0], hs.seg, hs.t); splitSeg(b.paths[1], hs.seg, hs.t); }, { shapes: true }); return; }
  change('点を足す', () => { const ni = splitSeg(b.paths[hs.pi], hs.seg, hs.t); S.nsel = new Set([hs.pi + ',' + ni]); }, { shapes: true });
}
function downDelPt(e, p, hitB) {
  const b = editBlock(); if (!b) { if (hitB) selectBlock(hitB); return; }
  const hn = hitNode(b, e); if (!hn) { if (hitB && hitB !== b.id) selectBlock(hitB); return; }
  S.nsel = new Set([hn.pi + ',' + hn.ni]); deleteNode();
}

// ---- 重ね表示のハンドル（向き線・入口・下絵の角） ----
function startOverlayHandle(e, t, p) {
  let pushed = false; const once = (label) => { if (!pushed) { pushUndo(label); pushed = true; } };
  if (t.dataset.ulh) { startUnderlayScale(e, t.dataset.ulh, p); return; }
  const b = selBlocks()[0]; if (!b) return;
  if (t.dataset.dir || t.dataset.dirline) {
    // 向き線の点（線そのものなら4点まとめて）を選ぶ。Shift で足す。選んだ点はまとめてドラッグ・G/R/S・矢印・Delete
    const gi = +(t.dataset.dir || t.dataset.dirline).split(',')[0], keys = t.dataset.dir ? [t.dataset.dir] : [0, 1, 2, 3].map((i) => gi + ',' + i);
    if (e.shiftKey) { keys.forEach((k) => { if (S.dsel.has(k) && keys.length === 1) S.dsel.delete(k); else S.dsel.add(k); }); renderOverlay(); renderCtx(); return; }
    if (!keys.every((k) => S.dsel.has(k))) S.dsel = new Set(keys);
    renderOverlay(); renderCtx();
    let last = p;
    begin(e, { move: (q) => { once('向き線を動かす'); const dx = q[0] - last[0], dy = q[1] - last[1]; last = q;
      S.dsel.forEach((k) => { const [g2, i2] = k.split(',').map(Number), g = b.dirs[g2]; if (g) g[i2] = [g[i2][0] + dx, g[i2][1] + dy]; });
      if (b.dirs.length === 1) { const g = b.dirs[0]; g[1] = G.lerp(g[0], g[3], 1 / 3); g[2] = G.lerp(g[0], g[3], 2 / 3); }
      b.dirsAuto = false; invalidate({}); }, up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
  } else if (t.dataset.pin) {
    begin(e, { move: (q) => { once('入口を動かす'); b.pins = [q, q]; b.start = 'pin'; invalidate({}); }, up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
  }
}

// ---- その場で変形（Blender・Plasticity の G / R / S） ----
// 対象：ダイレクト選択で点を選んでいれば点、そうでなければ選んだブロック（下絵を選んでいれば下絵）
function startModal(type, opt = {}) {
  if (S.modal || S.draw) return;
  const b = editBlock(), dpts = b && S.dsel && S.dsel.size && b.dirs ? [...S.dsel].map((k) => k.split(',').map(Number)).filter(([g, i]) => b.dirs[g]) : null;
  const nodes = !dpts && S.tool === 'direct' && b && S.nsel.size ? [...S.nsel].map(toKey) : null;
  if (!dpts && !nodes && !S.sel.length && !S.ulSel) { toast('先にブロックを選んでください'); return; }
  if (S.ulSel && !S.sel.length) { if (type === 'R') { toast('下絵は回転できません'); return; } }
  if (!dpts && !nodes && selBlocks().some((x) => x.locked)) { S.sel = S.sel.filter((id) => !byId(id).locked); if (!S.sel.length) { toast('ロックしているので動かせません'); invalidate({ side: true }); return; } }
  if (!S.mouse) { toast('キャンバスの上で押してください'); return; }
  let pts;
  if (dpts) pts = dpts.map(([g, i]) => b.dirs[g][i]);
  else if (nodes) pts = nodes.map((k) => { const n = nodeAt(b, k); return [n.x, n.y]; });
  else if (S.ulSel && !S.sel.length) { const u = P.underlay; pts = [[u.x, u.y], [u.x + u.w, u.y + u.h]]; }
  else pts = [].concat(...selBlocks().map(blockPts));
  const bb = G.bboxOf(pts), c = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2];
  if (!opt.noUndo) pushUndo({ G: '移動', R: '回転', S: '拡大縮小' }[type]);
  S.modal = { type, c, dup: !!opt.dup, selBefore: opt.selBefore, start: S.mouse.slice(), axis: null, num: '', nodes, dpts, b, guard: nodes ? guardOf(b) : null, ul: S.ulSel && !S.sel.length, orig: snap(), ulOrig: P.underlay ? { ...P.underlay } : null };
  cv.classList.add('modal'); updateModal();
}
function modalValue(ev) {
  const m = S.modal, cur = S.mouse || m.start, fine = ev && ev.shiftKey ? 0.1 : 1, snapOn = ev && (ev.ctrlKey || ev.metaKey);
  const typed = m.num !== '' && m.num !== '-' ? parseFloat(m.num) : null;
  if (m.type === 'G') {
    let d = [(cur[0] - m.start[0]) * fine, (cur[1] - m.start[1]) * fine];
    if (typed != null) d = m.axis === 'y' ? [0, typed * MM] : m.axis === 'x' ? [typed * MM, 0] : [typed * MM, 0];
    if (m.axis === 'x') d[1] = 0; if (m.axis === 'y') d[0] = 0;
    if (snapOn && typed == null) d = d.map((v) => Math.round(v / MM) * MM);
    return { d, label: `移動  X ${fx(d[0] / MM)}mm  Y ${fx(d[1] / MM)}mm` };
  }
  if (m.type === 'R') {
    let a = (Math.atan2(cur[1] - m.c[1], cur[0] - m.c[0]) - Math.atan2(m.start[1] - m.c[1], m.start[0] - m.c[0])) * 180 / Math.PI * fine;
    if (typed != null) a = typed; else if (snapOn) a = Math.round(a / 15) * 15;
    return { a, label: `回転  ${fx(a)}°` };
  }
  const d0 = Math.max(1, G.dist(m.start, m.c)); let k = 1 + (G.dist(cur, m.c) / d0 - 1) * fine;
  if (typed != null) k = typed; else if (snapOn) k = Math.round(k * 10) / 10;
  return { k, label: `拡大縮小  ×${k.toFixed(3)}${m.axis ? `（${m.axis.toUpperCase()}だけ）` : ''}` };
}
function modalFn(v) {
  const m = S.modal, c = m.c;
  if (m.type === 'G') return ([x, y]) => [x + v.d[0], y + v.d[1]];
  if (m.type === 'R') { const a = v.a * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a); return ([x, y]) => [c[0] + (x - c[0]) * cs - (y - c[1]) * sn, c[1] + (x - c[0]) * sn + (y - c[1]) * cs]; }
  const kx = m.axis === 'y' ? 1 : v.k, ky = m.axis === 'x' ? 1 : v.k;
  return ([x, y]) => [c[0] + (x - c[0]) * kx, c[1] + (y - c[1]) * ky];
}
function updateModal(ev) {
  const m = S.modal; if (!m) return;
  const v = modalValue(ev || S.lastModalEv); if (ev) S.lastModalEv = ev;
  const f = modalFn(v);
  // 毎回もとの形から変換し直す（誤差がたまらない）
  const d = JSON.parse(m.orig); P.blocks = d.blocks;
  if (m.ul) { const u = P.underlay, o = m.ulOrig, a = f([o.x, o.y]), z = f([o.x + o.w, o.y + o.h]); u.x = Math.min(a[0], z[0]); u.y = Math.min(a[1], z[1]); u.w = Math.abs(z[0] - a[0]); u.h = Math.abs(z[1] - a[1]); invalidate({ photo: true, noCalc: true }); }
  else if (m.dpts) { const b = byId(m.b.id); m.dpts.forEach(([g, i]) => { b.dirs[g][i] = f(b.dirs[g][i]); }); if (b.dirs.length === 1) { const g = b.dirs[0]; g[1] = G.lerp(g[0], g[3], 1 / 3); g[2] = G.lerp(g[0], g[3], 2 / 3); } b.dirsAuto = false; invalidate({}); }
  else if (m.nodes) { const b = byId(m.b.id), guard = ev && ev.ctrlKey ? null : m.guard;
    m.nodes.forEach((k) => { const n = nodeAt(b, k); [n.x, n.y] = f([n.x, n.y]); [n.ix, n.iy] = f([n.ix, n.iy]); [n.ox, n.oy] = f([n.ox, n.oy]); if (guard) { const g = guard([n.x, n.y]); moveNode(n, g[0] - n.x, g[1] - n.y); } }); }
  else if (m.type === 'S' && v.k === 0 && selBlocks().length > 1) {
    // ブロックを複数選んで S→0（→X/Y）：形はつぶさず、中心の位置をそろえる
    selBlocks().forEach((b) => { const bb = G.bboxOf(blockPts(b)), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
      translateBlock(b, m.axis === 'y' ? 0 : m.c[0] - cx, m.axis === 'x' ? 0 : m.c[1] - cy); });
    v.label = m.axis === 'x' ? 'X の位置（左右）をそろえる' : m.axis === 'y' ? 'Y の位置（上下）をそろえる' : '中心をそろえる（X か Y を押すと片方だけ）';
  }
  else selBlocks().forEach((b) => transformBlock(b, f, m.type === 'S' && !m.axis ? v.k : (m.type === 'S' ? Math.sqrt(Math.abs((m.axis === 'x' ? v.k : 1) * (m.axis === 'y' ? v.k : 1))) : null)));
  if (m.type === 'R' && !m.nodes && selBlocks().some((b) => b.kind === 'text')) v.label += '（文字は回転しません）';
  S.modalLabel = v.label + (m.num ? `　入力：${m.num}` : '') + '　｜ X/Y：向きを固定　数字：値を入力　クリック/Enter：確定　Esc/右クリック：取り消し';
  if (!m.dpts) invalidate({ shapes: true, noCalc: true }); renderCtx();
}
function confirmModal() {
  const m = S.modal; if (!m) return;
  // 文字は形を作り直す
  selBlocks().forEach((b) => { if (b.kind === 'text') { textGeom(b); if (b.dirsAuto) b.dirs = textDirs(b); } });
  S.modal = null; S.modalLabel = null; cv.classList.remove('modal'); invalidate({ all: true }); scheduleSave();
}
function cancelModal() {
  const m = S.modal; if (!m) return;
  const d = JSON.parse(m.orig); P.blocks = d.blocks; if (m.ulOrig && P.underlay) Object.assign(P.underlay, m.ulOrig);
  const u = undoStack.pop(); S.modal = null; S.modalLabel = null; cv.classList.remove('modal');
  // Shift+D の途中でやめたら、複製する前にもどす（写しを残さない）
  if (m.dup && u) { restoreSnap(u.data); S.sel = (m.selBefore || []).filter((id) => byId(id)); }
  invalidate({ all: true });
}
function modalKey(e) {
  const m = S.modal; if (!m) return false;
  const k = e.key; if (e.metaKey || e.ctrlKey) return false;
  if (k === 'Escape') { cancelModal(); return true; }
  if (k === 'Enter') { confirmModal(); return true; }
  if (k === 'x' || k === 'X' || k === 'y' || k === 'Y') { const a = k.toLowerCase(); m.axis = m.axis === a ? null : a; updateModal(); return true; }
  if (/^[0-9.]$/.test(k) || (k === '-' && m.num === '')) { m.num += k; updateModal(); return true; }
  if (k === 'Backspace') { m.num = m.num.slice(0, -1); updateModal(); return true; }
  if (k === 'g' || k === 'r' || k === 's') { const t = k.toUpperCase(); if (t !== m.type) { const keep = { start: m.start }; cancelModal(); startModal(t); if (S.modal) S.modal.start = keep.start; } return true; }
  return true;   // 変形中は他のキーを使わない
}
// 写しの名前：「面 1 コピー」→「面 1 コピー 2」… と番号を増やす（コピー コピー と伸びない）
function copyName(nm) { const m = String(nm || '').match(/^(.*) コピー(?: (\d+))?$/), base = m ? m[1] : nm; let n = m ? (+m[2] || 1) + 1 : 1, out = n === 1 ? base + ' コピー' : `${base} コピー ${n}`;
  while (P.blocks.some((b) => b.nm === out)) { n++; out = `${base} コピー ${n}`; } return out; }
function duplicateAndGrab() {
  if (!S.sel.length) return;
  const items = JSON.parse(JSON.stringify(selBlocks())).map((b) => { b.id = ES.model.newId(); b.nm = copyName(b.nm); b.pin = null; return b; });
  // 取り消しは「複製して移動」の1回で、複製する前にもどる
  const selBefore = S.sel.slice(); pushUndo('複製して移動'); items.forEach(insertBlock); if (P.sewOrder) P.sewOrder.push(...items.map((b) => b.id)); S.sel = items.map((b) => b.id);
  recompute(); startModal('G', { noUndo: true, dup: true, selBefore });
}

function selectAllNodes() { const b = editBlock(); if (!b) return; S.nsel = new Set(); b.paths.forEach((p, pi) => p.nodes.forEach((n, ni) => S.nsel.add(pi + ',' + ni))); renderOverlay(); renderCtx(); }
// 編集モード（Blender の Tab）：選択 ⇔ ダイレクト選択
function toggleEditMode() { if (['direct', 'anchor', 'addpt', 'delpt'].includes(S.tool)) setTool('select'); else { if (!editBlock() && S.sel.length) S.sel = S.sel.slice(0, 1); setTool('direct'); } }

// ---- 隠す・表示（Blender の H / Alt+H）。隠しても縫い目には含まれる ----
function hideSel() { if (!S.sel.length) return; const n = S.sel.length; change('隠す', () => { selBlocks().forEach((b) => { b.hidden = true; }); S.sel = []; }); toast(`${n}個を隠しました（縫い目には含まれます）。Alt+H で表示`); }
function unhideAll() { const hs = P.blocks.filter((b) => b.hidden); if (!hs.length) return; change('すべて表示', () => { hs.forEach((b) => { b.hidden = false; }); S.sel = hs.map((b) => b.id); }); }

// ---- パスをつなぐ（⌘J） ----
// 選んだ線・柱のひらいたパスで、いちばん近い端点どうしをつなぐ。ひらいたパスが1本だけなら閉じる
function joinPaths() {
  const bs = selBlocks().filter((b) => b.kind === 'line' || b.kind === 'column'), opens = [];
  bs.forEach((b) => b.paths.forEach((p, pi) => { if (!p.closed && p.nodes.length >= 2) opens.push({ b, pi, p }); }));
  if (!opens.length) { toast('つなげる、ひらいた線がありません（線か柱を選んでください）'); return; }
  if (opens.length === 1) { change('パスを閉じる', () => { const p = opens[0].p, a = p.nodes[0], z = p.nodes[p.nodes.length - 1]; if (G.dist([a.x, a.y], [z.x, z.y]) < 1) { a.ix = z.ix; a.iy = z.iy; p.nodes.pop(); } p.closed = true; }); return; }
  let best = null;
  for (let i = 0; i < opens.length; i++) for (let j = i + 1; j < opens.length; j++) for (const ea of [0, 1]) for (const eb of [0, 1]) {
    const A = opens[i].p.nodes, B = opens[j].p.nodes, pa = ea ? A[A.length - 1] : A[0], pb = eb ? B[B.length - 1] : B[0], d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
    if (!best || d < best.d) best = { i, j, ea, eb, d };
  }
  const A = opens[best.i], B = opens[best.j];
  change('パスをつなぐ', () => {
    if (!best.ea) G.reversePath(A.p);             // A の終点が接点になるように
    if (best.eb) G.reversePath(B.p);              // B の始点が接点になるように
    const an = A.p.nodes, bn = B.p.nodes, z = an[an.length - 1], b0 = bn[0];
    if (Math.hypot(z.x - b0.x, z.y - b0.y) < 2) { z.ox = b0.ox; z.oy = b0.oy; bn.shift(); }
    an.push(...bn);
    B.b.paths.splice(B.pi, 1);
    if (B.b !== A.b && !B.b.paths.length) { P.blocks = P.blocks.filter((x) => x !== B.b); S.sel = S.sel.filter((id) => id !== B.b.id); }
  });
  toast('パスをつなぎました。もう一度 ⌘J で閉じられます');
}

// ---- ペン・柱 ----
function downPen(e, p) {
  const k = px(), b = editBlock();
  // 描いていないとき：選んだブロックの線の上は点を足す、点の上は消す、ひらいた端点は続きを描く（Illustrator と同じ）
  if (!S.draw && b && S.tool === 'pen') {
    if (e.altKey) { const hn = hitNode(b, e); if (hn) { pullHandles(e, b, hn); return; } }
    const hn = hitNode(b, e);
    if (hn) {
      const path = b.paths[hn.pi];
      if (!path.closed && (hn.ni === 0 || hn.ni === path.nodes.length - 1) && (b.kind === 'line' || b.kind === 'column')) {
        if (hn.ni === 0) G.reversePath(path);
        S.draw = { kind: b.kind, nodes: path.nodes.map((n) => ({ ...n })), mouse: p, cont: { id: b.id, pi: hn.pi } }; renderDraw(); return;
      }
      S.nsel = new Set([hn.pi + ',' + hn.ni]); deleteNode(); return;
    }
    const hs = hitSeg(b, e); if (hs) { change('点を足す', () => { const ni = splitSeg(b.paths[hs.pi], hs.seg, hs.t); S.nsel = new Set([hs.pi + ',' + ni]); }, { shapes: true }); return; }
  }
  if (!S.draw) S.draw = { kind: S.tool === 'column' ? 'column' : S.makeKind, nodes: [], mouse: p };
  const d = S.draw;
  // 始点をクリック：閉じる（ドラッグで始点のハンドル）
  if (penHot(d, [e.clientX, e.clientY]) === 'close') {
    const n0 = d.nodes[0];
    begin(e, { move: (q, ev) => { n0.ix = 2 * n0.x - q[0]; n0.iy = 2 * n0.y - q[1]; if (!ev.altKey) { n0.ox = q[0]; n0.oy = q[1]; } n0.smooth = !ev.altKey; renderDraw(); }, up: () => finishDraw(true, true) });
    return;
  }
  // 最後の点をクリック：次を角から始める（出るハンドルを消す）
  const last = d.nodes[d.nodes.length - 1];
  if (last && penHot(d, [e.clientX, e.clientY]) === 'last') { last.ox = last.x; last.oy = last.y; last.smooth = false;
    begin(e, { move: (q) => { last.ox = q[0]; last.oy = q[1]; renderDraw(); } }); renderDraw(); return; }
  let pt = e.shiftKey && last ? constrain([last.x, last.y], p) : snapPt(p, e);
  // 対称を使って描いているとき（これから作る形の対称・続きを描くブロックの対称）は、軸を越えない・軸の近くは軸の上へ
  const ds = d.cont ? symOf(byId(d.cont.id)) : (P.symAuto && symMap()[P.symAuto]);
  if (ds && !e.ctrlKey) { const gd = symGuard(ds, [d.nodes.map((m) => [m.x, m.y]).concat([pt])]); if (gd) pt = gd(pt); }
  const n = G.mkNode(pt[0], pt[1]); d.nodes.push(n);
  begin(e, { move: (q, ev) => { const t = ev.shiftKey ? constrain([n.x, n.y], q) : q, dx = t[0] - n.x, dy = t[1] - n.y;
    n.ox = n.x + dx; n.oy = n.y + dy; if (!ev.altKey) { n.ix = n.x - dx; n.iy = n.y - dy; n.smooth = true; } else n.smooth = false; d.mouse = q; renderDraw(); } });
  renderDraw();
}
// ペンで描いている途中、マウスが重なっている点：'close'（最初の点。クリックで閉じる）／'last'（最後の点）／null
const PEN_HIT = 12, PEN_OK = '#3fb950', PEN_INFO = '#4d8dff', PEN_DEL = '#f85149';
function penHot(d, m) {
  if (!d || !d.nodes || !d.nodes.length || !m) return null;
  const n0 = d.nodes[0], nl = d.nodes[d.nodes.length - 1];
  if (d.nodes.length >= 2 && d.kind !== 'column' && sdist(scr([n0.x, n0.y]), m) < PEN_HIT) return 'close';
  if (sdist(scr([nl.x, nl.y]), m) < 9) return 'last';
  return null;
}
// 描いていないときのペン・点の追加・点の削除：選んだブロックの、マウスが重なっている点と線を色で知らせる
function drawPenHover(e) {
  const b = editBlock(); L.draw.innerHTML = ''; if (!b || S.draw || drag) return;
  const k = px(), g = L.draw, mark = (x, y, col, label) => { el('circle', { cx: x, cy: y, r: 8 * k, fill: 'none', stroke: col, 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke' }, g); el('text', { x: x + 11 * k, y: y - 9 * k, class: 'ovtext', 'font-size': 12 * k, style: `fill:${col}` }, g, label); };
  const hn = hitNode(b, e);
  if (hn) { const p = b.paths[hn.pi], n = p.nodes[hn.ni], isEnd = !p.closed && (hn.ni === 0 || hn.ni === p.nodes.length - 1) && (b.kind === 'line' || b.kind === 'column');
    if (S.tool === 'addpt') return;
    if (S.tool === 'pen' && isEnd) mark(n.x, n.y, PEN_OK, '続きを描く'); else mark(n.x, n.y, PEN_DEL, '点を消す'); return; }
  if (S.tool === 'delpt') return;
  const hs = hitSeg(b, e); if (!hs) return;
  const c = G.segPts(b.paths[hs.pi], hs.seg), q = G.bez(c[0], c[1], c[2], c[3], hs.t);
  el('rect', { x: q[0] - 4 * k, y: q[1] - 4 * k, width: 8 * k, height: 8 * k, fill: PEN_OK, stroke: '#fff', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }, g);
  el('text', { x: q[0] + 11 * k, y: q[1] - 9 * k, class: 'ovtext', 'font-size': 12 * k, style: `fill:${PEN_OK}` }, g, '点を足す');
}
function renderDraw() {
  const g = L.draw; g.innerHTML = ''; const d = S.draw; if (!d) return; const k = px();
  if (d.punch) { drawPunch(g, d, k); return; }
  const col = hexOf(S.curColor), line = { stroke: 'var(--hl)', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' };
  if (d.lasso) { el('path', { d: 'M' + d.lasso.map((q) => q.join(',')).join('L'), fill: 'rgba(77,141,255,.12)', ...line }, g); return; }
  if (d.shape) { el('path', { d: G.pathD(d.shape), fill: d.kind === 'fill' ? col : 'none', 'fill-opacity': 0.45, ...line }, g); if (d.label) el('text', { x: d.label[0], y: d.label[1], class: 'ovtext', 'font-size': 12 * k }, g, d.label[2]); return; }
  if (!d.nodes.length) return;
  const dd = G.pathD({ closed: false, nodes: d.nodes });
  if (d.kind === 'column') el('path', { d: dd, fill: 'none', stroke: col, 'stroke-opacity': 0.45, 'stroke-width': S.colWidth * MM, 'stroke-linecap': 'round' }, g);
  el('path', { d: dd, fill: d.kind === 'fill' ? col : 'none', 'fill-opacity': 0.3, ...line }, g);
  const autoS = P.symAuto && (P.syms || []).find((s) => s.id === P.symAuto);
  if (autoS) ES.sym.symPaths([{ closed: false, nodes: d.nodes }], autoS).forEach((q) => el('path', { d: G.pathD(q), fill: 'none', stroke: SYMCOL, 'stroke-width': 1, 'stroke-dasharray': '4 3', 'vector-effect': 'non-scaling-stroke' }, g));
  const last = d.nodes[d.nodes.length - 1], hot = S.mouseScr && !drag ? penHot(d, S.mouseScr) : null;
  if (d.mouse && !drag) {
    // ゴム線（次の点まで）を曲線で見せる。最初の点に重なっているときは、閉じた形の見本
    const to = hot === 'close' ? d.nodes[0] : { x: d.mouse[0], y: d.mouse[1], ix: d.mouse[0], iy: d.mouse[1] };
    const rb = `M${last.x},${last.y}C${last.ox},${last.oy} ${to.ix},${to.iy} ${to.x},${to.y}`;
    if (hot === 'close' && d.kind === 'fill') el('path', { d: dd + `C${last.ox},${last.oy} ${to.ix},${to.iy} ${to.x},${to.y}Z`, fill: col, 'fill-opacity': 0.25, stroke: 'none' }, g);
    el('path', { d: rb, fill: 'none', ...line, 'stroke-dasharray': hot === 'close' ? null : '4 3', opacity: 0.8 }, g);
  }
  d.nodes.forEach((n, i) => {
    if (i === d.nodes.length - 1) ['i', 'o'].forEach((w) => { if (hasH(n, w)) { el('line', { x1: n.x, y1: n.y, x2: n[w + 'x'], y2: n[w + 'y'], ...line }, g); el('circle', { cx: n[w + 'x'], cy: n[w + 'y'], r: 3.2 * k, fill: 'var(--hl)' }, g); } });
    el('rect', { x: n.x - 3.5 * k, y: n.y - 3.5 * k, width: 7 * k, height: 7 * k, fill: i === 0 ? 'var(--hl)' : 'var(--panel)', stroke: 'var(--hl)', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }, g);
  });
  // 重なっている点の印：最初の点＝閉じる（緑の輪）、最後の点＝次を角から（青の輪）
  if (hot) { const n = hot === 'close' ? d.nodes[0] : last;
    el('circle', { cx: n.x, cy: n.y, r: 9 * k, fill: 'none', stroke: hot === 'close' ? PEN_OK : PEN_INFO, 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke' }, g);
    el('text', { x: n.x + 12 * k, y: n.y - 10 * k, class: 'ovtext', 'font-size': 12 * k, style: `fill:${hot === 'close' ? PEN_OK : PEN_INFO}` }, g, hot === 'close' ? 'クリックで閉じる' : '次を角から'); }
}
// 描いている途中のものを確定（ok=false で中止）
// 線を作る。オプションバーの「太さ」が 0.8mm 以上なら、その太さのサテンの線（柱）にする（Ink/Stitch の Stroke to Satin と同じ考え方）
function addLineBlock(paths) { const w = +S.lineW || 0; return w >= 0.8 ? addBlock('column', paths, { width: Math.min(12, w), densAuto: true }) : addBlock('line', paths); }
function finishDraw(ok, closed) {
  const d = S.draw; S.draw = null; L.draw.innerHTML = '';
  if (!ok || !d || !d.nodes) return;
  const nodes = d.nodes.filter((n, i) => i === 0 || Math.hypot(n.x - d.nodes[i - 1].x, n.y - d.nodes[i - 1].y) > 0.5);
  if (d.cont) { const b = byId(d.cont.id); if (b && nodes.length >= 2) change('続きを描く', () => { b.paths[d.cont.pi] = { closed: !!closed, nodes }; S.sel = [b.id]; }); return; }
  if (d.kind === 'column') { if (nodes.length < 2) return; addBlock('column', [{ closed: !!closed, nodes }]); return; }
  // 面：最初の点をクリックして閉じたときだけ面にする。閉じずに終えた（Enter・ほかの道具へ）ときは線にする（Illustrator と同じ）
  if (d.kind === 'fill' && !closed) { if (nodes.length < 2) return; addLineBlock([{ closed: false, nodes }]); toast('閉じずに終えたので線にしました。面にするときは、最後に最初の点をクリックして閉じます'); return; }
  if (d.kind === 'fill') { if (nodes.length < 3 && !(nodes.length === 2 && nodes.some((n) => n.smooth))) { if (nodes.length) toast('面にするには点が3つ以上必要です'); return; } addBlock('fill', [{ closed: true, nodes }]); return; }
  if (nodes.length < 2) return;
  addLineBlock([{ closed: !!closed, nodes }]);
}

// ---- 投げ縄 ----
function downLasso(e, p) {
  S.draw = { kind: S.makeKind, lasso: [p] };
  begin(e, {
    move: (q) => { const l = S.draw.lasso, a = l[l.length - 1]; if (Math.hypot(q[0] - a[0], q[1] - a[1]) > 2 * px()) { l.push(q); renderDraw(); } },
    up: () => {
      const l = S.draw.lasso, kind = S.draw.kind; S.draw = null; L.draw.innerHTML = '';
      if (l.length < 6) return;
      const tol = 0.6 + (S.lassoSmooth != null ? S.lassoSmooth : 40) / 100 * 6, pts = G.simplifyRing(l, tol);
      if (pts.length < 3) return;
      if (kind === 'line') addLineBlock([G.smoothPath(pts, true, 1)]); else addBlock('fill', [G.smoothPath(pts, true, 1)]);
    },
  });
}

// ---- 図形（長方形・楕円・多角形・星） ----
function polyPath(cx, cy, r, n, rot, inner) {
  const nodes = [], cnt = inner ? n * 2 : n;
  for (let i = 0; i < cnt; i++) { const a = rot + i * 2 * Math.PI / cnt, rr = inner && i % 2 ? r * inner : r; nodes.push(G.mkNode(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)); }
  return { closed: true, nodes };
}
function shapePath(kind, a, b, ev) {
  if (kind === 'polygon' || kind === 'star') {
    // 中心からドラッグ。向きはドラッグの方向（Shift でまっすぐ立てる）
    const r = G.dist(a, b), rot = ev.shiftKey ? -Math.PI / 2 : Math.atan2(b[1] - a[1], b[0] - a[0]);
    return kind === 'polygon' ? polyPath(a[0], a[1], r, S.polySides || 6, rot) : polyPath(a[0], a[1], r, S.starPoints || 5, rot, S.starInner || 0.45);
  }
  let x0 = a[0], y0 = a[1], x1 = b[0], y1 = b[1];
  if (ev.shiftKey) { const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * s; y1 = y0 + Math.sign(y1 - y0 || 1) * s; }
  if (ev.altKey) { x0 = a[0] - (x1 - a[0]); y0 = a[1] - (y1 - a[1]); }
  const X0 = Math.min(x0, x1), X1 = Math.max(x0, x1), Y0 = Math.min(y0, y1), Y1 = Math.max(y0, y1);
  if (kind === 'ellipse') return G.ellipsePath((X0 + X1) / 2, (Y0 + Y1) / 2, (X1 - X0) / 2, (Y1 - Y0) / 2);
  return G.rectPath(X0, Y0, X1, Y1, (S.rectRadius || 0) * MM);
}
function downShape(e, p) {
  const kind = S.tool; p = snapPt(p, e); S.draw = { kind: S.makeKind, shape: null, tool: kind, start: p };
  const upd = (q, ev) => { q = snapPt(q, ev); S.draw.q = q; S.draw.ev = ev; S.draw.shape = shapePath(kind, p, q, ev);
    const bb = G.bboxOf(G.flatten(S.draw.shape, 3)); S.draw.label = [q[0] + 12 * px(), q[1] - 12 * px(), kind === 'polygon' ? `${S.polySides || 6}角形  半径 ${fx(G.dist(p, q) / MM)}mm` : kind === 'star' ? `${S.starPoints || 5}つの角  半径 ${fx(G.dist(p, q) / MM)}mm` : `${fx(bb.w / MM)} × ${fx(bb.h / MM)}mm`];
    renderDraw(); };
  begin(e, {
    move: upd, redraw: () => { if (S.draw && S.draw.q) upd(S.draw.q, S.draw.ev); },
    up: () => { const d = S.draw; S.draw = null; L.draw.innerHTML = ''; if (!d || !d.shape) return;
      const bb = G.bboxOf(G.flatten(d.shape, 2)); if (bb.w < 10 && bb.h < 10) return;
      if (d.kind === 'line') addLineBlock([d.shape]); else addBlock('fill', [d.shape]); },
  });
}
// 図形を描いている途中の ↑↓（辺・角の数）
function shapeArrow(up) {
  if (!drag || !drag.redraw) return false;
  if (S.tool === 'polygon') S.polySides = Math.max(3, Math.min(24, (S.polySides || 6) + (up ? 1 : -1)));
  else if (S.tool === 'star') S.starPoints = Math.max(3, Math.min(24, (S.starPoints || 5) + (up ? 1 : -1)));
  else return false;
  drag.redraw(); return true;
}

// ---- 向き線 ----
function downDir(e, p, hitB) {
  let b = selBlocks()[0];
  if ((!b || b.kind !== 'fill') && hitB && byId(hitB).kind === 'fill') { selectBlock(hitB); b = byId(hitB); }
  if (!b || (b.kind !== 'fill' && b.kind !== 'text')) { toast('先に面のブロックを選んでください'); return; }
  begin(e, {
    move: (q, ev) => { let e2 = q; if (ev.shiftKey || S.dirSnap !== false) { const a = Math.round(Math.atan2(q[1] - p[1], q[0] - p[0]) / (Math.PI / 12)) * (Math.PI / 12), l = Math.hypot(q[0] - p[0], q[1] - p[1]); e2 = [p[0] + Math.cos(a) * l, p[1] + Math.sin(a) * l]; }
      S.dirDraft = [p, e2]; L.draw.innerHTML = ''; el('line', { x1: p[0], y1: p[1], x2: e2[0], y2: e2[1], stroke: DIRCOL, 'stroke-width': 2.5, 'vector-effect': 'non-scaling-stroke' }, L.draw); },
    up: () => { const dd = S.dirDraft; S.dirDraft = null; L.draw.innerHTML = ''; if (!dd || G.dist(dd[0], dd[1]) < 10 * px()) return;
      const g = [dd[0], G.lerp(dd[0], dd[1], 1 / 3), G.lerp(dd[0], dd[1], 2 / 3), dd[1]];
      change('向き線を引く', () => { if (!b.dirs || b.dirsAuto) b.dirs = [g]; else b.dirs.push(g); b.dirsAuto = false; }); },
  });
}
// ---- 入口 ----
function downPin(e, p, hitB) {
  const b = selBlocks()[0];
  if (!b) { if (hitB) selectBlock(hitB); return; }
  change('入口を指定', () => { b.pins = [p, p]; b.start = 'pin'; });
}

// ---- 下絵を動かす・大きさを変える（固定を外したとき） ----
function inUnderlay(p) { const u = P.underlay; return u && p[0] >= u.x && p[0] <= u.x + u.w && p[1] >= u.y && p[1] <= u.y + u.h; }
function startUnderlayMove(e, p) {
  const u = P.underlay, o = { x: u.x, y: u.y }; S.ulSel = true; S.sel = []; let pushed = false;
  invalidate({ side: true, tools: true });
  begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('下絵を動かす'); pushed = true; } let dx = q[0] - p[0], dy = q[1] - p[1]; if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      u.x = o.x + dx; u.y = o.y + dy; invalidate({ photo: true, noCalc: true }); },
    up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
}
// 角のハンドル（縦横比はそのまま。Alt で中心から）
function startUnderlayScale(e, corner, p) {
  const u = P.underlay, o = { ...u }, ax = corner.includes('l') ? o.x + o.w : o.x, ay = corner.includes('t') ? o.y + o.h : o.y; let pushed = false;
  begin(e, { move: (q, ev) => { if (!pushed) { pushUndo('下絵の大きさ'); pushed = true; }
      const cx = ev.altKey ? o.x + o.w / 2 : ax, cy = ev.altKey ? o.y + o.h / 2 : ay;
      const k = Math.max(0.01, Math.max(Math.abs(q[0] - cx) / (ev.altKey ? o.w / 2 : o.w), Math.abs(q[1] - cy) / (ev.altKey ? o.h / 2 : o.h)));
      u.w = o.w * k; u.h = o.h * k;
      u.x = ev.altKey ? cx - u.w / 2 : corner.includes('l') ? ax - u.w : ax; u.y = ev.altKey ? cy - u.h / 2 : corner.includes('t') ? ay - u.h : ay;
      invalidate({ photo: true, noCalc: true }); },
    up: () => { if (pushed) { scheduleSave(); invalidate({ side: true }); } } });
}
// 2点の実際の長さで下絵の大きさを合わせる
function startMeasure() { if (!P.underlay) { toast('下絵がありません'); return; } S.measure = { pts: [] }; toast('下絵の上で、長さが分かっている2点をクリックしてください'); invalidate({ tools: true }); }
function measureClick(p) { const m = S.measure; m.pts.push(p); if (m.pts.length >= 2) { m.done = true; renderCtx(); setTimeout(() => { const i = document.getElementById('mLen'); if (i) { i.focus(); i.select(); } }, 30); } drawMeasure(); }
function drawMeasure() {
  const g = L.draw; g.innerHTML = ''; const m = S.measure; if (!m) return; const k = px(), pts = m.pts.concat(m.done || !m.mouse ? [] : [m.mouse]);
  if (pts.length >= 2) el('line', { x1: pts[0][0], y1: pts[0][1], x2: pts[1][0], y2: pts[1][1], stroke: 'var(--hl)', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' }, g);
  m.pts.forEach((q) => el('circle', { cx: q[0], cy: q[1], r: 4 * k, fill: 'var(--hl)' }, g));
  if (pts.length >= 2) el('text', { x: pts[1][0] + 10 * k, y: pts[1][1] - 10 * k, class: 'ovtext', 'font-size': 12 * k }, g, `いまの長さ ${fx(G.dist(pts[0], pts[1]) / MM)}mm`);
}
function applyMeasure(mm) {
  const m = S.measure; if (!m || m.pts.length < 2 || !(mm > 0)) return;
  const cur = G.dist(m.pts[0], m.pts[1]); if (cur < 0.5) return; const k = mm * MM / cur, u = P.underlay, c = m.pts[0];
  change('2点の長さで下絵を合わせる', () => { u.x = c[0] + (u.x - c[0]) * k; u.y = c[1] + (u.y - c[1]) * k; u.w *= k; u.h *= k; }, { photo: true, side: true });
  S.measure = null; L.draw.innerHTML = ''; toast(`下絵を ${(k * 100).toFixed(1)}% にして、2点の間を ${mm}mm に合わせました`); renderCtx();
}

// ---- クリック順に並べる ----
function startPick() { if (S.ws !== 3) setWs(3); S.pick = []; cv.classList.add('pick'); updPick(); renderOverlay(); }
function pickAdd(id) { const b = byId(id); if (!b || S.pick.includes(id) || b.pin) return; S.pick.push(id); updPick(); renderOverlay(); if (S.pick.length === P.blocks.filter((x) => !x.pin).length) endPick(true); }
function endPick(ok) {
  if (!S.pick) return;
  if (ok && S.pick.length) {
    const picked = S.pick.map(byId), others = sewBlocks().filter((b) => !S.pick.includes(b.id));
    change('クリックした順に並べる', () => { P.sewOrder = [...others.filter((b) => b.pin === 'first'), ...picked, ...others.filter((b) => !b.pin), ...others.filter((b) => b.pin === 'last')].map((b) => b.id); S.strat = null; });
    toast(`${S.pick.length}個を並べ直しました`);
  }
  S.pick = null; cv.classList.remove('pick'); $('#pickbar').classList.add('hidden'); invalidate({ all: true });
}
function updPick() {
  const pb = $('#pickbar'); pb.classList.remove('hidden');
  pb.innerHTML = `<b>クリック順</b><span style="color:var(--sub)">縫いたい順にブロックをクリック（${S.pick.length} / ${P.blocks.filter((b) => !b.pin).length}）</span><button class="btn sm primary" id="pkOk">決定 Enter</button><button class="btn sm" id="pkNo">中止 Esc</button>`;
  $('#pkOk').onclick = () => endPick(true); $('#pkNo').onclick = () => endPick(false); renderFoot();
}

// ---- 縫い順の操作 ----
function moveSel(dir) {
  const sel = selBlocks(); if (!sel.length) return;
  // 縫い順の画面では縫う順を、ほかの画面では重なり（レイヤー）を動かす
  if (S.ws === 3) { change('縫う順の移動', () => { const arr = sewBlocks().slice();
      if (dir === 'first' || dir === 'last') { const rest = arr.filter((b) => !sel.includes(b)); P.sewOrder = (dir === 'first' ? [...sel, ...rest] : [...rest, ...sel]).map((b) => b.id); }
      else { (dir > 0 ? sel.slice().reverse() : sel).forEach((b) => { const i = arr.indexOf(b), j = Math.min(arr.length - 1, Math.max(0, i + dir)); arr.splice(i, 1); arr.splice(j, 0, b); }); P.sewOrder = arr.map((b) => b.id); }
      S.strat = null; }); return; }
  change('重なりの移動', () => {
    if (dir === 'first' || dir === 'last') { const rest = P.blocks.filter((b) => !sel.includes(b)); P.blocks = dir === 'first' ? [...sel, ...rest] : [...rest, ...sel]; }
    else { const arr = P.blocks; (dir > 0 ? sel.slice().reverse() : sel).forEach((b) => { const i = arr.indexOf(b), j = Math.min(arr.length - 1, Math.max(0, i + dir)); arr.splice(i, 1); arr.splice(j, 0, b); }); }
    S.strat = null;
  });
}
function pinSel(p) { const sel = selBlocks(); if (!sel.length) return; change('固定の変更', () => sel.forEach((b) => { b.pin = p; })); toast(p ? `${p === 'first' ? '先頭' : '最後'}に固定しました。自動で並べても動きません` : '固定をやめました'); }
function delSel() {
  if (!S.sel.length) return; const ids = S.sel.filter((id) => byId(id) && !byId(id).locked), nl = S.sel.length - ids.length;
  if (!ids.length) { toast('ロックしているので消せません（⌘L で外せます）'); return; }
  change('削除', () => { P.blocks = P.blocks.filter((b) => !ids.includes(b.id)); S.sel = S.sel.filter((id) => !ids.includes(id)); });
  toast(`${ids.length}個のブロックを削除しました${nl ? `（ロックした ${nl}個は残しました）` : ''}`, '元に戻す', doUndo);
}
let clip = null;
function copySel() { if (!S.sel.length) return; clip = JSON.parse(JSON.stringify(selBlocks())); S.attrClip = clip[0];
  // 対称も一緒に覚える（別の作品に貼っても消えないように）
  S.clipSyms = JSON.parse(JSON.stringify((P.syms || []).filter((s) => clip.some((b) => b.sym === s.id))));
  toast(`${clip.length}個をコピーしました（⌥⌘V で設定だけ貼り付け）`); }
function pasteClip(offset = 30) {
  if (!clip) return; const gmap = {};
  // 貼り付け先に無い対称は一緒に足す
  const needSyms = (S.clipSyms || []).filter((s) => !(P.syms || []).some((x) => x.id === s.id));
  const items = JSON.parse(JSON.stringify(clip)).map((b) => { b.id = ES.model.newId(); b.nm = copyName(b.nm); b.pin = null; b.locked = false; if (b.grp) b.grp = gmap[b.grp] || (gmap[b.grp] = 'g' + ES.model.newId()); translateBlock(b, offset, offset); return b; });
  change('貼り付け', () => { if (needSyms.length) P.syms = (P.syms || []).concat(JSON.parse(JSON.stringify(needSyms))); items.forEach(insertBlock); S.sel = items.map((b) => b.id); });
}
function dupSel() { copySel(); pasteClip(); }

// ---- 色で選ぶ ----
// クリックした点を覚えておき、色の幅などを変えたらそこから選び直す
async function wandClick(p, add) {
  const u = P.underlay;
  if (!u || !u.src) { toast('先に下絵を読み込んでください'); return; }
  const d = await ES.raster.underlayPixels(u), q = ES.raster.toPx(u, d, p);
  if (q[0] < 0 || q[1] < 0 || q[0] >= d.w || q[1] >= d.h) { toast('下絵の上をクリックしてください'); return; }
  if (!add || !S.wand) S.wand = { seeds: [] };
  S.wand.seeds.push(q); runWand();
}
async function runWand() {
  const u = P.underlay, w = S.wand; if (!w || !u) return;
  const d = await ES.raster.underlayPixels(u), o = wandOpts();
  let mask = null;
  for (const q of w.seeds) { const m = ES.raster.colorMask(d, q[0], q[1], o.tol, o.contig); if (!mask) mask = m; else for (let i = 0; i < m.length; i++) mask[i] |= m[i]; }
  const pxPerMM = d.w / (u.w / MM), minArea = Math.round((o.detail * pxPerMM) ** 2);
  // 糸の色は、穴を埋める前の「クリックした色の範囲」から平均をとる
  w.rgb = ES.raster.avgColor(d, mask);
  mask = ES.raster.cleanMask(mask, d.w, d.h, { smooth: true, minArea, fillHoles: o.holes ? true : Math.max(4, minArea) });
  w.mask = mask; w.d = d;
  w.loops = ES.raster.traceMask(mask, d.w, d.h);
  drawWand(); renderCtx();
}
function wandOpts() { return { tol: S.wandTol != null ? S.wandTol : 18, contig: S.wandContig !== false, holes: S.wandHoles === true, detail: S.wandDetail != null ? S.wandDetail : 1.0 }; }
function drawWand() {
  const g = L.draw; g.innerHTML = ''; const w = S.wand; if (!w || !w.loops) return; const u = P.underlay, map = ES.raster.fromPx(u, w.d), k = px();
  const d = w.loops.map((lp) => 'M' + lp.map((q) => map(q).map((v) => v.toFixed(1)).join(',')).join('L') + 'Z').join('');
  el('path', { d, fill: 'rgba(61,139,253,.22)', 'fill-rule': 'evenodd', stroke: '#fff', 'stroke-width': 1.4 * k }, g);
  el('path', { d, fill: 'none', class: 'ant', 'stroke-width': 1.4 * k, 'stroke-dasharray': `${5 * k} ${4 * k}` }, g);
}
function wandCommit(asLine) {
  const w = S.wand; if (!w || !w.loops || !w.loops.length) { toast('範囲が選ばれていません'); return; }
  const u = P.underlay, d = w.d, tolPx = Math.max(0.8, 0.3 * d.w / (u.w / MM));
  const paths = ES.raster.loopsToPaths(w.loops, ES.raster.fromPx(u, d), tolPx, 0.7, 4);
  if (!paths.length) { toast('範囲が小さすぎます'); return; }
  const t = ES.threads.nearest(w.rgb);
  S.wand = null; L.draw.innerHTML = '';
  const b = addBlock(asLine ? 'line' : 'fill', paths, { c: t.no });
  S.curColor = t.no;
  toast(`下絵の色に近い糸「${t.no} ${t.nm}」で${asLine ? '輪郭の線' : '面'}を作りました`);
  invalidate({ tools: true });
  return b;
}
function wandCancel() { S.wand = null; L.draw.innerHTML = ''; renderCtx(); }

// ---- スポイト（下絵の色から一番近い糸を選ぶ） ----
async function pickColorAt(p) {
  const cb = S.eyedrop; S.eyedrop = null; cv.classList.remove('pick');
  const u = P.underlay; if (!u || !u.src) { toast('下絵がありません'); return; }
  const d = await ES.raster.underlayPixels(u), q = ES.raster.toPx(u, d, p).map(Math.floor);
  if (q[0] < 0 || q[1] < 0 || q[0] >= d.w || q[1] >= d.h) { toast('下絵の上をクリックしてください'); return; }
  const i = (q[1] * d.w + q[0]) * 4, t = ES.threads.nearest([d.px[i], d.px[i + 1], d.px[i + 2]]);
  cb(t.no); toast(`下絵の色に近い糸「${t.no} ${t.nm}」を選びました`);
}
function startEyedrop(cb) { if (!P.underlay) { toast('下絵がありません'); return; } S.eyedrop = cb; cv.classList.add('pick'); toast('下絵の色をクリックしてください'); }

// ---- 文字 ----
let fontsCache = null;
function fonts() { if (!fontsCache) fontsCache = ES.raster.availableFonts(); return fontsCache; }
function textGeom(b) { try { b.paths = ES.raster.textPaths(b); } catch (e) { toast('文字を作れませんでした：' + e.message); b.paths = []; } }
function addText(p) {
  const fs = fonts(), font = fs.includes('Hiragino Maru Gothic ProN') ? 'Hiragino Maru Gothic ProN' : fs[0] || 'sans-serif';
  const f = FABRICS[P.fabric] || FABRICS.cotton, b = ES.model.makeBlock('text', { nm: nextName('text'), c: S.curColor, x: p[0], y: p[1], font, text: 'Text', density: fabDensity('text', 'satin') });
  textGeom(b); b.dirs = textDirs(b); b.dirsAuto = true;
  change('文字を置く', () => { insertBlock(b); S.sel = [b.id]; });
  S.advOpen = false;
  setTimeout(() => { const t = document.getElementById('txIn'); if (t) { t.focus(); t.select(); } }, 60);
}

// ---- マニュアルパンチ（刺しゅうPRO と同じ作り方） ----
// 直線ブロック・曲線ブロック：帯の左右の点を交互にクリック（1-2 が最初の縫い方向線、3-4 が次…）。
// 走り：クリックした点を結ぶ線ぬい。送り：縫わずに針を動かす（渡り糸）
const PUNCH_MODES = { line: '直線ブロック', curve: '曲線ブロック', run: '走り', feed: '送り' };
function downPunch(e, p) {
  if (!S.draw || !S.draw.punch) S.draw = { punch: true, mode: S.punchMode || 'line', pts: [] };
  const q = snapPt(p, e), pts = S.draw.pts, last = pts[pts.length - 1];
  if (last && sdist(scr(last), scr(q)) < 3) return;   // ダブルクリックで同じ所に重ならないように
  pts.push(q); S.draw.mouse = p; renderDraw(); renderCtx();
}
function setPunchMode(m) {
  S.punchMode = m;
  if (S.draw && S.draw.punch) { if (S.draw.pts.length) finishPunch(); S.draw = { punch: true, mode: m, pts: [] }; }
  renderCtx(); renderFoot();
}
function drawPunch(g, d, k) {
  const pts = d.pts, col = hexOf(S.curColor), line = { stroke: 'var(--hl)', 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke', fill: 'none' };
  const all = d.mouse ? pts.concat([d.mouse]) : pts;
  if (d.mode === 'line' || d.mode === 'curve') {
    const L = all.filter((_, i) => i % 2 === 0), R = all.filter((_, i) => i % 2 === 1);
    if (L.length >= 2 && R.length >= 2) { const lp = d.mode === 'curve' ? G.pathD(G.smoothPath(L, false, 1)) : 'M' + L.join('L'), rp = d.mode === 'curve' ? G.pathD(G.smoothPath(R, false, 1)) : 'M' + R.join('L');
      el('path', { d: lp, ...line }, g); el('path', { d: rp, ...line }, g); }
    for (let i = 0; i + 1 < all.length; i += 2) el('line', { x1: all[i][0], y1: all[i][1], x2: all[i + 1][0], y2: all[i + 1][1], ...line, stroke: col, 'stroke-width': 2 }, g);
  } else el('path', { d: 'M' + all.join('L'), ...line, 'stroke-dasharray': d.mode === 'feed' ? '6 5' : null, stroke: d.mode === 'feed' ? 'var(--sub)' : col, 'stroke-width': 2 }, g);
  pts.forEach((q, i) => { el('circle', { cx: q[0], cy: q[1], r: 3.5 * k, fill: 'var(--hl)' }, g); el('text', { x: q[0] + 6 * k, y: q[1] - 6 * k, class: 'punchnum', 'font-size': 11 * k }, g, i + 1); });
}
// 確定：ブロックは左右の点の組が2つ以上いる
function finishPunch() {
  const d = S.draw; if (!d || !d.punch) return; const pts = d.pts.slice(); S.draw = { punch: true, mode: d.mode, pts: [] }; L.draw.innerHTML = '';
  const node = ([x, y]) => G.mkNode(x, y);
  if (d.mode === 'line' || d.mode === 'curve') {
    if (pts.length % 2) pts.pop();
    if (pts.length < 4) { if (pts.length) toast('ブロックは、左右の点の組が2つ以上（4点以上）必要です'); return; }
    const Lp = pts.filter((_, i) => i % 2 === 0), Rp = pts.filter((_, i) => i % 2 === 1);
    const mk = (a) => d.mode === 'curve' ? G.smoothPath(a, false, 1) : { closed: false, nodes: a.map(node) };
    addBlock('punch', [mk(Lp), mk(Rp)], { nm: nextName('punch') });
  } else if (d.mode === 'run') { if (pts.length < 2) return; addBlock('line', [{ closed: false, nodes: pts.map(node) }], { type: 'run' }); }
  else { if (pts.length < 2) return; addBlock('feed', [{ closed: false, nodes: pts.map(node) }], { nm: nextName('feed') }); }
}
