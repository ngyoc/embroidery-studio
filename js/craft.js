// 作り方の手助け（v0.12）：アップリケ・ワッペン・整列・グループとロック・設定の貼り付け・原寸印刷・SVG の読み込み
// （app.js / canvas.js / tools.js / panels.js と同じグローバルの範囲で動く）
'use strict';

// ---- 小さなダイアログ ----
function openDialog(title, body, onBind) {
  closeDialog(); closePops();
  const w = document.createElement('div'); w.className = 'pal dlgwrap';
  w.innerHTML = `<div class="pal-box dlg"><div class="dlg-h">${title}<button class="btn sm ghost" data-close title="閉じる（Esc）">×</button></div><div class="dlg-b">${body}</div></div>`;
  document.body.appendChild(w);
  w.onclick = (e) => { if (e.target === w) closeDialog(); };
  w.querySelectorAll('[data-close]').forEach((x) => x.onclick = closeDialog);
  w.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !imeKey(e)) { e.stopPropagation(); closeDialog(); } });
  onBind && onBind(w);
  return w;
}
function closeDialog() { document.querySelectorAll('.dlgwrap').forEach((x) => x.remove()); }
const dlgNum = (w, id) => { const v = parseFloat(w.querySelector('#' + id).value); return isFinite(v) ? v : null; };
const dlgSeg = (w, id) => { const b = w.querySelector(`#${id} button.on`); return b ? b.dataset.val : null; };
function bindDlgSegs(w, onChange) {
  w.querySelectorAll('.seg').forEach((s) => s.querySelectorAll('button').forEach((b) => b.onclick = () => { s.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); onChange && onChange(); }));
}
const dSeg = (id, opts, v) => `<span class="seg" id="${id}">${opts.map(([val, l]) => `<button data-val="${val}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</span>`;
const dRow = (lab, ctl, hint) => `<div class="f"><label class="nodrag">${lab}</label><div class="ctl">${ctl}</div></div>${hint ? `<div class="hint">${hint}</div>` : ''}`;
const dNum = (id, v, u) => `<input class="num" id="${id}" value="${v}"><span class="u">${u}</span>`;
const dTog = (id, v) => `<label class="tog"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span></span></label>`;

// ---- 形のまわりを d mm 広げた輪郭（いくつ選んでいても、重なりごと1つにまとめる） ----
// canvas で形を塗り、太さ 2d の線でなぞって太らせ、その輪郭をたどり直す。へこみや重なりにも強い
function silhouette(bs, dMM) {
  const rings = [], lines = [];
  for (const b of bs) {
    if (!b || b.kind === 'feed') continue;
    const s = b.sym && (P.syms || []).find((x) => x.id === b.sym);
    if (b.kind === 'stitch') { (b.st || []).forEach((r) => { if (r.length > 1) lines.push({ pts: r, w: 0.6 * MM }); }); continue; }
    if (b.kind === 'line' || b.kind === 'column') {
      const w = b.kind === 'column' ? (b.width || 3) * MM : 0.6 * MM;
      (b.paths || []).forEach((p) => { const pts = G.flatten(p, 0.5); if (p.closed) pts.push(pts[0]); if (pts.length < 2) return;
        (s ? ES.sym.transforms(s) : [{ f: (q) => q }]).forEach((t) => lines.push({ pts: pts.map(t.f), w })); });
    } else {
      const rs = ES.stitch.ringsOf(b); (s ? ES.sym.copyRings(rs, s) : rs).forEach((r) => rings.push(r));
    }
  }
  const all = [].concat(...rings, ...lines.map((l) => l.pts)); if (!all.length) return [];
  const d = Math.max(0, dMM) * MM, wmax = Math.max(0, ...lines.map((l) => l.w)), pad = d + wmax + 20, bb = G.bboxOf(all);
  // 1ピクセル = 0.2mm（大きいときは粗く）
  let res = 2; const side = Math.max(bb.w, bb.h) + pad * 2; if (side / res > 2400) res = side / 2400;
  const W = Math.ceil((bb.w + pad * 2) / res), H = Math.ceil((bb.h + pad * 2) / res), x0 = bb.x0 - pad, y0 = bb.y0 - pad;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineJoin = 'round'; x.lineCap = 'round';
  const tp = (q) => [(q[0] - x0) / res, (q[1] - y0) / res];
  const trace = (pts, close) => { x.beginPath(); pts.forEach((q, i) => { const [a, b2] = tp(q); if (i) x.lineTo(a, b2); else x.moveTo(a, b2); }); if (close) x.closePath(); };
  // 輪はひとつずつ塗る（穴も埋まる＝外形だけが残る）
  for (const r of rings) { trace(r, true); x.fill(); if (d > 0) { x.lineWidth = 2 * d / res; x.stroke(); } }
  for (const l of lines) { trace(l.pts, false); x.lineWidth = Math.max(1, (l.w + 2 * d) / res); x.stroke(); }
  const px = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = px[i * 4 + 3] > 127 ? 1 : 0;
  ES.raster.cleanMask(m, W, H, { fillHoles: true });
  const loops = ES.raster.traceMask(m, W, H).filter((lp) => Math.abs(G.ringArea(lp)) > 30);
  // ピクセルの階段を十分に均してから間引く（ふちのサテンがでこぼこしないように）
  return loops.map((lp) => {
    let r = G.resample(lp.concat([lp[0]]), 1, false).slice(0, -1);
    for (let k = 0; k < 6; k++) { const N = r.length; r = r.map((p, i) => { const a = r[(i - 2 + N) % N], b = r[(i - 1 + N) % N], c = r[(i + 1) % N], e = r[(i + 2) % N]; return [(a[0] + b[0] + p[0] + c[0] + e[0]) / 5, (a[1] + b[1] + p[1] + c[1] + e[1]) / 5]; }); }
    const pts = G.simplifyRing(r, 0.35).map((q) => [x0 + q[0] * res, y0 + q[1] * res]);
    return pts.length >= 3 ? G.smoothPath(pts, true, 0.8) : null;
  }).filter(Boolean);
}
// 閉じたパスを内側（d>0）か外側（d<0）へずらす（mm）。穴の輪は向きが逆なので自然に反対へずれる
function insetPaths(paths, dMM) {
  return paths.map((p) => { const r = G.flatten(p, 0.4); if (r.length < 3) return null; return G.smoothPath(G.simplifyRing(G.offsetRing(r, dMM * MM), 1.2), true, 0.6); }).filter(Boolean);
}
const clonePaths = (ps) => JSON.parse(JSON.stringify(ps));
// ブロックの閉じたパスを、外周と穴に分ける
function outerAndHoles(b) {
  const closed = (b.paths || []).filter((p) => p.closed && p.nodes.length >= 2);
  if (b.kind === 'punch') { const r = ES.stitch.ringsOf(b)[0]; return r ? { outer: [G.smoothPath(G.simplifyRing(r, 1.5), true, 0.6)], holes: [] } : { outer: [], holes: [] }; }
  const rings = closed.map((p) => G.flatten(p, 0.5)), outer = [], holes = [];
  closed.forEach((p, i) => { const n = rings.filter((r, j) => j !== i && r.length > 2 && G.inside(rings[i][0], [r])).length; (n % 2 ? holes : outer).push(p); });
  return { outer, holes };
}

// ---- アップリケ（刺しゅうPRO の「アップリケウィザード」と同じ5段） ----
const APPL_DEF = { mode: 'replace', dist: 3.0, piece: true, tack: 'run', cover: 'satin', w: 3.0, dens: 4.5, holes: true };
const STOP_NOTE = {
  piece: 'アップリケの布だけを枠に張って、切り取り線を縫います。縫えたら布を外し、線に沿って切ります',
  pos: '土台の布を枠に張り直します。アップリケを置く位置を縫います',
  tack: '位置の線に合わせてアップリケの布を置きます。仮止めします',
  cover: '仮止めの外側の余分な布を、きわで切ってから進めます',
};
function applSource() {
  const bs = selBlocks().filter((b) => ['fill', 'text', 'punch'].includes(b.kind) && !b.appl);
  if (!bs.length) { toast('アップリケにする面（または文字）を選んでください'); return null; }
  return bs;
}
function openApplique() {
  const bs = applSource(); if (!bs) return;
  const o = { ...APPL_DEF, ...(S.applOpts || {}) };
  const body = `<p class="note" style="margin-top:0">選んだ ${bs.length}個の形から、アップリケの手順を順番どおりに作ります。ミシンはそれぞれの手順の前で止まるので、布を置いたり切ったりできます。</p>
    <div class="steps"><div><b>1</b>布の切り取り線</div><div><b>2</b>置く位置</div><div><b>3</b>仮止め</div><div><b>4</b>ふち（押さえ縫い）</div></div>
    <div class="sub-h">元の形とアップリケ</div>
    ${dRow('作り方', dSeg('apMode', [['replace', '元の形をアップリケに'], ['around', '元の形のまわりに']], o.mode))}
    <div id="apDistRow">${dRow('元の形からの距離', dNum('apDist', o.dist, 'mm'))}</div>
    <div id="apHolesRow">${dRow('穴のふちにも作る', dTog('apHoles', o.holes), 'ドーナツのように穴のある形で、穴のまわりにも位置・仮止め・ふちを作ります')}</div>
    <div class="sub-h">手順</div>
    ${dRow('1. 布の切り取り線', dTog('apPiece', o.piece), 'アップリケの布に、切る線を縫います（最初に縫うよう固定します）')}
    ${dRow('3. 仮止め', dSeg('apTack', [['none', 'なし'], ['run', '走り縫い'], ['zigzag', 'ジグザグ']], o.tack))}
    ${dRow('4. ふちの縫い方', dSeg('apCover', [['satin', 'サテン'], ['estitch', 'Eステッチ'], ['triple', '3重縫い']], o.cover))}
    <div id="apSatin">${dRow('サテンの幅', dNum('apW', o.w, 'mm'))}${dRow('糸密度', dNum('apDens', o.dens, '本/mm'), '刺しゅうPRO の初期値は 幅 3.0mm・4.5本/mm です')}</div>
    <div class="dlg-f"><button class="btn sm" id="apStd">標準にもどす</button><button class="btn sm" id="apSvg" title="布の切り取り線を原寸の SVG で保存（カッティングマシンや型紙に）">型紙を SVG で保存</button><span style="flex:1"></span><button class="btn sm" data-close>やめる</button><button class="btn sm primary" id="apOk">アップリケを作る</button></div>`;
  openDialog('アップリケ', body, (w) => {
    const upd = () => { const md = dlgSeg(w, 'apMode'), cv2 = dlgSeg(w, 'apCover');
      w.querySelector('#apDistRow').style.display = md === 'around' ? '' : 'none'; w.querySelector('#apHolesRow').style.display = md === 'replace' ? '' : 'none';
      w.querySelector('#apSatin').style.display = cv2 === 'satin' ? '' : 'none'; };
    bindDlgSegs(w, upd); upd();
    const read = () => ({ mode: dlgSeg(w, 'apMode'), dist: dlgNum(w, 'apDist') ?? 3, piece: w.querySelector('#apPiece').checked, tack: dlgSeg(w, 'apTack'), cover: dlgSeg(w, 'apCover'),
      w: Math.max(0.8, dlgNum(w, 'apW') ?? 3), dens: Math.min(10, Math.max(1, dlgNum(w, 'apDens') ?? 4.5)), holes: w.querySelector('#apHoles').checked });
    w.querySelector('#apStd').onclick = () => { S.applOpts = null; closeDialog(); openApplique(); };
    w.querySelector('#apSvg').onclick = () => { const op = read(); const paths = applOutline(bs, op); if (paths.length) savePiecesSVG(paths, (bs[0].nm || 'applique') + '_型紙'); };
    w.querySelector('#apOk').onclick = () => { const op = read(); S.applOpts = op; closeDialog(); makeApplique(bs, op); };
  });
}
// アップリケの輪郭（置き換え：元の形のふち、まわりに：元の形を d mm 広げた外形）
function applOutline(bs, o) {
  if (o.mode === 'around') return silhouette(bs, o.dist);
  // 対称つきの形は、対称にできあがった形（写しも含む）のふち
  const out = []; bs.forEach((b) => { if (symOf(b)) { out.push(...clonePaths(edgePaths(b))); return; } const { outer, holes } = outerAndHoles(b); out.push(...clonePaths(outer)); if (o.holes) out.push(...clonePaths(holes)); });
  return out;
}
function makeApplique(bs, o) {
  const paths = applOutline(bs, o); if (!paths.length) { toast('アップリケの輪郭を作れませんでした'); return; }
  const base = bs.length === 1 ? bs[0].nm : 'アップリケ', grp = 'g' + ES.model.newId(), c = bs[0].c, made = [];
  const mk = (kind, role, props) => { const b = ES.model.makeBlock(kind, { nm: `${base}：${{ piece: '布の切り取り線', pos: '置く位置', tack: '仮止め', cover: 'ふち' }[role]}`, paths: clonePaths(paths), stopBefore: true, stopNote: STOP_NOTE[role], appl: role, grp, ...props }); made.push(b); return b; };
  const noTie = { tieIn: false, tieOut: false };
  const piece = o.piece ? mk('line', 'piece', { c: 'APPP', type: 'run', len: 2.5, pin: 'first', ...noTie }) : null;
  mk('line', 'pos', { c: 'APP', type: 'run', len: 2.5, ...noTie });
  if (o.tack !== 'none') {
    const ins = insetPaths(paths, o.tack === 'zigzag' ? 0.9 : 0.5);
    if (o.tack === 'zigzag') mk('column', 'tack', { c: 'APPT', type: 'zigzag', width: 1.4, density: 1.2, ul: 'none', pull: 0, paths: ins });
    else mk('line', 'tack', { c: 'APPT', type: 'run', len: 3.0, paths: ins, ...noTie });
  }
  if (o.cover === 'satin') mk('column', 'cover', { c, type: 'satin', width: o.w, density: +(1 / o.dens).toFixed(3), ul: 'auto' });
  else if (o.cover === 'estitch') mk('line', 'cover', { c, type: 'estitch', width: 2.5, len: 2.0 });
  else mk('line', 'cover', { c, type: 'triple', len: 2.5, reps: 3 });
  change('アップリケを作る', () => {
    const at = Math.max(0, Math.min(...bs.map((b) => P.blocks.indexOf(b))));
    const rest = made.filter((b) => b !== piece);
    P.blocks.splice(at, 0, ...rest);
    if (piece) P.blocks.unshift(piece);
    if (o.mode === 'replace') bs.forEach((b) => { b.vis = false; b.coverOnly = true; });
    S.sel = made.map((b) => b.id);
  });
  toast(`アップリケの手順を ${made.length}個作りました。${o.mode === 'replace' ? '元の形は「縫わない」にしています。' : ''}ミシンは各手順の前で止まります`, '元に戻す', doUndo);
}

// ---- ワッペン（サテンのふち＋カットライン） ----
const PATCH_DEF = { dist: 3.0, satin: true, w: 3.0, dens: 4.5, cut: true, cutDist: 3.0, bg: false };
function openPatch() {
  const bs = (S.sel.length ? selBlocks() : P.blocks.filter((b) => b.vis)).filter((b) => b.kind !== 'feed' && !b.appl && !b.patch);
  if (!bs.length) { toast('ワッペンにする形がありません'); return; }
  const o = { ...PATCH_DEF, ...(S.patchOpts || {}) };
  const body = `<p class="note" style="margin-top:0">${S.sel.length ? `選んだ ${bs.length}個` : `全部（${bs.length}個）`}をまとめて囲むふちと、切り取り線を作ります。ふちは最後に縫うよう固定します。</p>
    ${dRow('元の模様からの距離', dNum('pDist', o.dist, 'mm'))}
    ${dRow('サテンのふち', dTog('pSatin', o.satin))}
    <div id="pSatinRow">${dRow('サテンの幅', dNum('pW', o.w, 'mm'))}${dRow('糸密度', dNum('pDens', o.dens, '本/mm'))}</div>
    ${dRow('切り取り線', dTog('pCut', o.cut), 'サテンの外側に走り縫いで線を引きます。線に沿って切れば、ふちを切らずに切り抜けます')}
    <div id="pCutRow">${dRow('サテンからの距離', dNum('pCutDist', o.cutDist, 'mm'))}</div>
    ${dRow('台を塗る', dTog('pBg', o.bg), 'ふちの内側をタタミで塗ります（布ではなく糸で台を作るとき）。最初に縫うよう固定します')}
    ${dRow('ふちの色', `<button class="sw-btn" id="pCol" style="width:auto"><i style="background:${hexOf(S.curColor)}"></i><span>${S.curColor} ${TH[S.curColor].nm}</span>▾</button>`)}
    <div class="dlg-f"><button class="btn sm" id="pStd">標準にもどす</button><span style="flex:1"></span><button class="btn sm" data-close>やめる</button><button class="btn sm primary" id="pOk">ワッペンを作る</button></div>`;
  let col = S.curColor;
  openDialog('ワッペン', body, (w) => {
    const upd = () => { w.querySelector('#pSatinRow').style.display = w.querySelector('#pSatin').checked ? '' : 'none'; w.querySelector('#pCutRow').style.display = w.querySelector('#pCut').checked ? '' : 'none'; };
    w.querySelector('#pSatin').onchange = upd; w.querySelector('#pCut').onchange = upd; upd();
    w.querySelector('#pCol').onclick = (e) => { e.stopPropagation(); openThreads(e.currentTarget, (no) => { col = no; const bt = w.querySelector('#pCol'); bt.querySelector('i').style.background = hexOf(no); bt.querySelector('span').textContent = `${no} ${TH[no].nm}`; }); };
    w.querySelector('#pStd').onclick = () => { S.patchOpts = null; closeDialog(); openPatch(); };
    w.querySelector('#pOk').onclick = () => {
      const op = { dist: Math.max(0, dlgNum(w, 'pDist') ?? 3), satin: w.querySelector('#pSatin').checked, w: Math.max(0.8, dlgNum(w, 'pW') ?? 3), dens: Math.min(10, Math.max(1, dlgNum(w, 'pDens') ?? 4.5)),
        cut: w.querySelector('#pCut').checked, cutDist: Math.max(0, dlgNum(w, 'pCutDist') ?? 3), bg: w.querySelector('#pBg').checked };
      S.patchOpts = op; closeDialog(); makePatch(bs, op, col);
    };
  });
}
function makePatch(bs, o, col) {
  const made = [], grp = 'g' + ES.model.newId();
  const satinMid = o.dist + (o.satin ? o.w / 2 : 0), cutAt = o.dist + (o.satin ? o.w + o.cutDist : 0);
  if (o.bg) { const ps = silhouette(bs, satinMid); if (ps.length) { const b = ES.model.makeBlock('fill', { nm: 'ワッペンの台', c: col, paths: ps, pin: 'first', patch: 'bg', grp }); b.dirs = autoDir(b); b.dirsAuto = true; made.push(b); } }
  if (o.satin) { const ps = silhouette(bs, satinMid); if (ps.length) made.push(ES.model.makeBlock('column', { nm: 'ワッペンのふち', c: col, paths: ps, type: 'satin', width: o.w, density: +(1 / o.dens).toFixed(3), pin: 'last', patch: 'edge', grp })); }
  if (o.cut) { const ps = silhouette(bs, cutAt); if (ps.length) made.push(ES.model.makeBlock('line', { nm: 'ワッペンの切り取り線', c: col, paths: ps, type: 'run', len: 2.0, pin: 'last', patch: 'cut', grp })); }
  if (!made.length) { toast('ワッペンのふちを作れませんでした'); return; }
  change('ワッペンを作る', () => {
    made.forEach((b) => { if (b.pin === 'first') P.blocks.unshift(b); else P.blocks.push(b); });
    S.sel = made.map((b) => b.id);
  });
  const h = hoopOf(), bb = G.bboxOf([].concat(...made.map(blockPts))), over = bb.x0 < -h.w * 5 || bb.x1 > h.w * 5 || bb.y0 < -h.h * 5 || bb.y1 > h.h * 5;
  toast(`ワッペンのふち（${o.satin ? `サテン ${o.w}mm` : 'なし'}）${o.cut ? 'と切り取り線' : ''}を作りました${over ? `。刺繍枠（${h.nm}）からはみ出しています。図案を小さくするか、大きい枠を選んでください` : ''}`, '元に戻す', doUndo);
}
// 布の型紙（原寸の SVG）
function savePiecesSVG(paths, name) {
  const pts = [].concat(...paths.map((p) => G.flatten(p, 1))); if (!pts.length) return;
  const bb = G.bboxOf(pts), m = 50, x0 = bb.x0 - m, y0 = bb.y0 - m, W = bb.w + m * 2, H = bb.h + m * 2;
  const d = paths.map((p) => G.pathD(p, (v) => +v.toFixed(2))).join('');
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${(W / MM).toFixed(2)}mm" height="${(H / MM).toFixed(2)}mm" viewBox="${x0.toFixed(2)} ${y0.toFixed(2)} ${W.toFixed(2)} ${H.toFixed(2)}">\n<path d="${d}" fill="none" stroke="#000" stroke-width="2" fill-rule="evenodd"/>\n</svg>\n`;
  ES.store.download(new Blob([svg], { type: 'image/svg+xml' }), ES.store.safeName(name) + '.svg');
  toast('型紙を原寸の SVG で保存しました（印刷は 100% で）');
}

// ---- 整列（選んだもの同士。1つだけ選んでいるときは刺繍枠に合わせる） ----
// グループは1つのかたまりとして動かす
function alignUnits() {
  const units = [], seen = new Map();
  selBlocks().filter((b) => !b.locked).forEach((b) => { const k = b.grp || b.id; if (!seen.has(k)) { seen.set(k, []); units.push(seen.get(k)); } seen.get(k).push(b); });
  return units.map((bs) => ({ bs, bb: G.bboxOf([].concat(...bs.map(blockPts))) })).filter((u) => isFinite(u.bb.x0));
}
function alignSel(how) {
  const us = alignUnits(); if (!us.length) { toast('先にブロックを選んでください'); return; }
  const h = hoopOf(), hoop = { x0: -h.w * MM / 2, y0: -h.h * MM / 2, x1: h.w * MM / 2, y1: h.h * MM / 2 };
  const toHoop = how === 'hoop' || us.length === 1;
  const all = toHoop ? hoop : us.reduce((a, u) => ({ x0: Math.min(a.x0, u.bb.x0), y0: Math.min(a.y0, u.bb.y0), x1: Math.max(a.x1, u.bb.x1), y1: Math.max(a.y1, u.bb.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const moves = [];
  if (how === 'hoop') { const bb = us.reduce((a, u) => ({ x0: Math.min(a.x0, u.bb.x0), y0: Math.min(a.y0, u.bb.y0), x1: Math.max(a.x1, u.bb.x1), y1: Math.max(a.y1, u.bb.y1) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const dx = -(bb.x0 + bb.x1) / 2, dy = -(bb.y0 + bb.y1) / 2; us.forEach((u) => moves.push([u, dx, dy])); }
  else if (how === 'dh' || how === 'dv') {
    if (us.length < 3) { toast('等間隔にするには3つ以上選んでください'); return; }
    const k0 = how === 'dh' ? 'x0' : 'y0', k1 = how === 'dh' ? 'x1' : 'y1', s = us.slice().sort((a, b) => (a.bb[k0] + a.bb[k1]) - (b.bb[k0] + b.bb[k1]));
    const span = s[s.length - 1].bb[k1] - s[0].bb[k0], sum = s.reduce((a, u) => a + u.bb[k1] - u.bb[k0], 0), gap = (span - sum) / (s.length - 1);
    let pos = s[0].bb[k0]; s.forEach((u) => { const d = pos - u.bb[k0]; moves.push([u, how === 'dh' ? d : 0, how === 'dv' ? d : 0]); pos += u.bb[k1] - u.bb[k0] + gap; });
  } else us.forEach((u) => {
    const b = u.bb; let dx = 0, dy = 0;
    if (how === 'l') dx = all.x0 - b.x0; if (how === 'r') dx = all.x1 - b.x1; if (how === 'hc') dx = (all.x0 + all.x1) / 2 - (b.x0 + b.x1) / 2;
    if (how === 't') dy = all.y0 - b.y0; if (how === 'b') dy = all.y1 - b.y1; if (how === 'vc') dy = (all.y0 + all.y1) / 2 - (b.y0 + b.y1) / 2;
    moves.push([u, dx, dy]);
  });
  if (!moves.some(([, dx, dy]) => Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01)) { toast('もうそろっています'); return; }
  change('整列', () => moves.forEach(([u, dx, dy]) => u.bs.forEach((b) => translateBlock(b, dx, dy))));
  if (toHoop && how !== 'hoop') toast('1つだけ選んでいるので、刺繍枠に合わせてそろえました');
}
const ALIGN_BTNS = [['l', '左'], ['hc', '左右中央'], ['r', '右'], ['t', '上'], ['vc', '上下中央'], ['b', '下'], ['dh', '横に等間隔'], ['dv', '縦に等間隔'], ['hoop', '枠の中央へ']];
function alignIcon(k) {
  const r = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="currentColor" opacity=".85"/>`, ln = (x1, y1, x2, y2) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="currentColor" stroke-width="1.4"/>`;
  const g = { l: ln(3, 2, 3, 18) + r(5, 4, 11, 4) + r(5, 11, 7, 4), hc: ln(10, 2, 10, 18) + r(4, 4, 12, 4) + r(6, 11, 8, 4), r: ln(17, 2, 17, 18) + r(4, 4, 11, 4) + r(8, 11, 7, 4),
    t: ln(2, 3, 18, 3) + r(4, 5, 4, 11) + r(11, 5, 4, 7), vc: ln(2, 10, 18, 10) + r(4, 4, 4, 12) + r(11, 6, 4, 8), b: ln(2, 17, 18, 17) + r(4, 4, 4, 11) + r(11, 8, 4, 7),
    dh: r(2, 6, 3, 8) + r(8.5, 6, 3, 8) + r(15, 6, 3, 8), dv: r(6, 2, 8, 3) + r(6, 8.5, 8, 3) + r(6, 15, 8, 3), hoop: '<rect x="2.5" y="2.5" width="15" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.3"/>' + r(7, 7, 6, 6) };
  return `<svg width="18" height="18" viewBox="0 0 20 20">${g[k]}</svg>`;
}
const alignBar = () => `<span class="alignbar">${ALIGN_BTNS.map(([k, t]) => `<button class="ib" data-align="${k}" title="${t}">${alignIcon(k)}</button>`).join('')}</span>`;
function bindAlign(root) { root.querySelectorAll('[data-align]').forEach((b) => b.onclick = () => alignSel(b.dataset.align)); }

// ---- グループとロック ----
function groupSel() {
  const bs = selBlocks(); if (bs.length < 2) { toast('2つ以上選んでください'); return; }
  const g = 'g' + ES.model.newId();
  change('グループにする', () => bs.forEach((b) => { b.grp = g; }), { left: true, side: true });
  toast(`${bs.length}個をグループにしました。クリックでまとめて選べます（Alt＋クリックで1つだけ）`);
}
function ungroupSel() {
  const bs = selBlocks().filter((b) => b.grp); if (!bs.length) { toast('グループになっていません'); return; }
  change('グループを解除', () => bs.forEach((b) => { delete b.grp; }), { left: true, side: true });
}
function lockSel() {
  const bs = selBlocks(); if (!bs.length) return;
  const on = !bs.every((b) => b.locked);
  change(on ? 'ロック' : 'ロックを外す', () => { bs.forEach((b) => { b.locked = on; }); if (on) S.sel = []; });
  toast(on ? `${bs.length}個をロックしました。キャンバスでは選べず、動きません（左の一覧の鍵で外せます）` : 'ロックを外しました');
}
function unlockAll() {
  const ls = P.blocks.filter((b) => b.locked); if (!ls.length) { toast('ロックしているものはありません'); return; }
  change('ロックをすべて外す', () => { ls.forEach((b) => { b.locked = false; }); S.sel = ls.map((b) => b.id); });
}
// クリックで選ぶときに、同じグループの仲間もまとめる
function groupIds(id, single) {
  const b = byId(id); if (!b || single || !b.grp || S.tool === 'direct') return [id];
  return P.blocks.filter((x) => x.grp === b.grp && !x.locked).map((x) => x.id);
}

// ---- 設定の貼り付け（⌥⌘V） ----
const ATTR_KEYS = ['type', 'density', 'len', 'stagger', 'pull', 'ul', 'ulInset', 'tieIn', 'tieOut', 'trim', 'maxLen', 'minLen', 'reps', 'width', 'taperS', 'taperE', 'motif', 'motifSize', 'motifGap', 'overlap', 'shorten', 'symStitch'];
function pasteAttrs(withColor = true) {
  const src = S.attrClip; if (!src) { toast('先に ⌘C で、写したい設定のブロックをコピーしてください'); return; }
  const bs = selBlocks(); if (!bs.length) { toast('設定を貼り付けるブロックを選んでください'); return; }
  let n = 0;
  change('設定の貼り付け', () => bs.forEach((b) => {
    if (withColor) b.c = src.c;
    if (b.kind === src.kind) { ATTR_KEYS.forEach((k) => { if (src[k] !== undefined) b[k] = src[k]; }); n++; }
    else ['pull', 'tieIn', 'tieOut', 'trim', 'maxLen', 'minLen'].forEach((k) => { if (src[k] !== undefined) b[k] = src[k]; });
  }));
  toast(`${bs.length}個に${withColor ? '色と' : ''}設定を貼り付けました${n < bs.length ? `（種類が違う ${bs.length - n}個は、共通の項目だけ）` : ''}`, '元に戻す', doUndo);
}

// ---- 原寸印刷（中心線と位置合わせのしるし付き） ----
function printActual() {
  if (!R || !R.count) { toast('縫い目がありません'); return; }
  const all = R.seq, bb = G.bboxOf(all), m = 120, W = Math.max(bb.x1, -bb.x0) * 2 + m * 2, H = Math.max(bb.y1, -bb.y0) * 2 + m * 2;
  const st = stats(), rows = colorRows();
  const runs = R.design.colors.map((c) => `<path d="${c.runs.map((r) => 'M' + r.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')).join('')}" stroke="${hexOf(c.c)}"/>`).join('');
  const grid = []; for (let v = 0; v <= Math.max(W, H) / 2; v += 100) { [v, -v].forEach((g) => { grid.push(`M${g},${-H / 2}V${H / 2}`, `M${-W / 2},${g}H${W / 2}`); }); }
  const mark = (x, y) => `<g transform="translate(${x},${y})"><circle r="30" fill="none" stroke="#000" stroke-width="2"/><path d="M-45,0H45M0,-45V45" stroke="#000" stroke-width="2"/></g>`;
  const w = window.open('', '_blank'); if (!w) { toast('ポップアップが止められました。ブラウザの設定を確認してください'); return; }
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(P.name)} 原寸</title>
<style>@page{margin:8mm}body{font-family:-apple-system,"Hiragino Sans",sans-serif;margin:0;padding:8px;color:#222}
.bar{display:flex;gap:14px;align-items:center;font-size:13px;margin-bottom:8px}.bar label{display:flex;gap:4px;align-items:center}
@media print{.bar{display:none}}svg{display:block}.st path{fill:none;stroke-width:3.5;stroke-linejoin:round;stroke-linecap:round}
.grid{stroke:#bbb;stroke-width:1;fill:none}body.nogrid .grid{display:none}body.nost .st{display:none}
table{border-collapse:collapse;font-size:12px;margin-top:8px}td{padding:3px 8px;border-bottom:1px solid #ddd}i{display:inline-block;width:12px;height:12px;border:1px solid #999;vertical-align:-2px}</style>
<div class="bar"><b>原寸で印刷</b><label><input type="checkbox" id="g" checked>10mm の方眼</label><label><input type="checkbox" id="s" checked>縫い目</label><button onclick="print()">印刷する</button><span>印刷の設定で「実際のサイズ（100%）」を選んでください。下の 50mm の線を定規で測ると確かめられます</span></div>
<svg width="${(W / MM).toFixed(1)}mm" height="${(H / MM).toFixed(1)}mm" viewBox="${-W / 2} ${-H / 2} ${W} ${H}">
<path class="grid" d="${grid.join('')}"/>
<path d="M${-W / 2},0H${W / 2}M0,${-H / 2}V${H / 2}" stroke="#d33" stroke-width="2" stroke-dasharray="20 10"/>
<g class="st">${runs}</g>
${mark(0, -H / 2 + 50)}${mark(0, H / 2 - 50)}${mark(-W / 2 + 50, 0)}${mark(W / 2 - 50, 0)}
<path d="M${-W / 2 + 20},${H / 2 - 20}h500" stroke="#000" stroke-width="3"/><text x="${-W / 2 + 20}" y="${H / 2 - 30}" font-size="28">50mm</text>
</svg>
<table><tr><td>デザイン名</td><td>${esc(P.name)}</td><td>大きさ</td><td>${fx(bb.w / MM)} × ${fx(bb.h / MM)} mm</td><td>針数</td><td>${st.st.toLocaleString()}</td><td>糸替え</td><td>${st.ch}回</td></tr></table>
<table>${rows.map((r, i) => `<tr><td>${i + 1}</td><td><i style="background:${hexOf(r.c)}"></i> ${esc(r.c)} ${esc(TH[r.c].nm)}</td><td>${r.st.toLocaleString()}針</td><td>${r.stop ? '⏸ ' + esc(r.stop) : ''}</td></tr>`).join('')}</table>
<p style="font-size:12px;color:#555">赤い点線の交わる所が刺繍枠の中心です。四方の ◎ を布のしるしに合わせると、位置を決めやすくなります。</p>
<script>document.getElementById('g').onchange=e=>document.body.classList.toggle('nogrid',!e.target.checked);document.getElementById('s').onchange=e=>document.body.classList.toggle('nost',!e.target.checked);<\/script>`);
  w.document.close();
}

// ---- SVG を形として読み込む ----
async function importSVGFile(f) {
  const txt = await ES.store.readText(f); return importSVGText(txt, f.name.replace(/\.svg$/i, ''));
}
function importSVGText(txt, name) {
  let doc; try { doc = new DOMParser().parseFromString(txt, 'image/svg+xml'); } catch (e) { toast('SVG を読めませんでした'); return 0; }
  const src = doc.documentElement; if (!src || src.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) { toast('SVG を読めませんでした'); return 0; }
  // 色や変形はブラウザに計算させる（画面の外に一時的に置く）
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:800px;opacity:0;pointer-events:none';
  const svg = document.importNode(src, true); svg.querySelectorAll('script,foreignObject').forEach((x) => x.remove());
  host.appendChild(svg); document.body.appendChild(host);
  try {
    // 1 ユーザー単位が何 mm か（width と viewBox から。無ければ px とみなす）
    const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), wmm = ES.svgin.lengthMM(svg.getAttribute('width'));
    let unit = 25.4 / 96; if (vb.length === 4 && vb[2] > 0 && wmm) unit = wmm / vb[2]; else if (vb.length !== 4 && wmm && svg.width && svg.width.baseVal) unit = 25.4 / 96;
    const rootM = svg.getScreenCTM(); if (!rootM) throw new Error('形の位置を計算できませんでした');
    const inv = rootM.inverse(), items = [];
    svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon').forEach((el) => {
      if (el.closest('defs,clipPath,mask,symbol,marker,pattern')) return;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const n = el.nodeName.toLowerCase(), A = (k) => parseFloat(el.getAttribute(k)) || 0; let ps = [];
      if (n === 'path') ps = ES.svgin.parseD(el.getAttribute('d') || '');
      else if (n === 'rect') { const x = A('x'), y = A('y'), w = A('width'), h = A('height'); if (w > 0 && h > 0) ps = [G.rectPath(x, y, x + w, y + h, Math.max(A('rx'), A('ry')))]; }
      else if (n === 'circle') { const r = A('r'); if (r > 0) ps = [G.ellipsePath(A('cx'), A('cy'), r, r)]; }
      else if (n === 'ellipse') { if (A('rx') > 0 && A('ry') > 0) ps = [G.ellipsePath(A('cx'), A('cy'), A('rx'), A('ry'))]; }
      else if (n === 'line') ps = [{ closed: false, nodes: [G.mkNode(A('x1'), A('y1')), G.mkNode(A('x2'), A('y2'))] }];
      else ps = ES.svgin.pointsPath(el.getAttribute('points'), n === 'polygon');
      if (!ps.length) return;
      const sc = el.getScreenCTM(); if (!sc) return; const M = inv.multiply(sc);
      const f = ([x, y]) => [(M.a * x + M.c * y + M.e) * unit * MM, (M.b * x + M.d * y + M.f) * unit * MM];
      ps.forEach((p) => G.transformPath(p, f));
      const fill = parseColor(cs.fill), stroke = parseColor(cs.stroke), sw = (parseFloat(cs.strokeWidth) || 0) * Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) * unit;
      items.push({ ps, fill: cs.fill !== 'none' && fill ? fill : null, stroke: cs.stroke !== 'none' && stroke ? stroke : null, sw });
    });
    if (!items.length) { toast('SVG の中に読み込める形がありませんでした'); return 0; }
    // 刺繍枠の 9 割に収まるように縮め、枠の中心に置く
    const pts = [].concat(...items.map((it) => [].concat(...it.ps.map((p) => G.flatten(p, 2))))), bb = G.bboxOf(pts), h = hoopOf();
    const k = Math.min(1, h.w * MM * 0.9 / Math.max(1, bb.w), h.h * MM * 0.9 / Math.max(1, bb.h)), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
    const place = ([x, y]) => [(x - cx) * k, (y - cy) * k];
    const grp = 'g' + ES.model.newId(), f0 = FABRICS[P.fabric] || FABRICS.cotton, made = [];
    items.forEach((it, i) => {
      it.ps.forEach((p) => G.transformPath(p, place));
      const nm = `${name || 'SVG'} ${i + 1}`;
      if (it.fill) {
        const closed = it.ps.filter((p) => p.nodes.length > 2).map((p) => { p.closed = true; return p; }); if (!closed.length) return;
        const b = ES.model.makeBlock('fill', { nm, c: ES.threads.nearest(it.fill).no, paths: closed, density: f0.density, grp }); b.dirs = autoDir(b); b.dirsAuto = true; if (P.autoSatin) { const a = ES.stitch.autoSatinProps(b, P.autoSatinW); if (a) Object.assign(b, a); } made.push(b);
      } else if (it.stroke) {
        const wmm = it.sw * k;
        if (wmm >= 1.2) made.push(ES.model.makeBlock('column', { nm, c: ES.threads.nearest(it.stroke).no, paths: it.ps, width: +Math.min(10, wmm).toFixed(1), grp }));
        else made.push(ES.model.makeBlock('line', { nm, c: ES.threads.nearest(it.stroke).no, paths: it.ps, type: 'run', grp }));
      }
    });
    if (!made.length) { toast('塗りも線もない形だけでした'); return 0; }
    if (made.length === 1) delete made[0].grp;
    change('SVG を読み込む', () => { made.forEach(insertBlock); S.sel = made.map((b) => b.id); });
    hideEmpty(); zoomToSel();
    toast(`SVG から ${made.length}個のブロックを作りました${k < 1 ? `（枠に収まるよう ${Math.round(k * 100)}% に縮めました）` : ''}${made.length > 1 ? '。グループにしてあります' : ''}`, '元に戻す', doUndo);
    return made.length;
  } catch (e) { console.error(e); toast('SVG を読み込めませんでした：' + e.message); }
  finally { host.remove(); }
  return 0;
}
function parseColor(s) {
  const m = String(s || '').match(/rgba?\(([^)]+)\)/); if (!m) return null;
  const v = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat); if (v.length >= 4 && v[3] === 0) return null;
  return v.slice(0, 3);
}

// ---- タオル・フリース用の下敷き（Knockdown） ----
// 図案の外形を少し広げた範囲に、粗いタタミを最初に縫う。毛足を寝かせて、上の縫いが沈まないようにする
const KD_DEF = { dist: 2.0, dens: 1.5, layers: 1 };
function openKnockdown() {
  const bs = P.blocks.filter((b) => b.vis && b.kind !== 'feed' && !b.kd && !b.baste); if (!bs.length) { toast('まだ形がありません'); return; }
  const o = { ...KD_DEF, ...(S.kdOpts || {}) }, fab = P.fabColor || '#f3efe6', rgb = [1, 3, 5].map((i) => parseInt(fab.slice(i, i + 2), 16)), sug = ES.threads.nearest(rgb).no;
  let col = S.kdCol || sug;
  openDialog('タオル用の下敷き', `<p class="note" style="margin-top:0">図案全体の外形を少し広げた範囲を、粗いタタミで最初に縫います。タオルやフリースの毛足を寝かせて、上の縫いが沈まないようにします。</p>
    ${dRow('外形から広げる', dNum('kdDist', o.dist, 'mm'))}${dRow('行の間隔', dNum('kdDens', o.dens, 'mm'), '1.2〜2mm くらいの粗さが目安です')}
    ${dRow('重ねる数', dSeg('kdLayers', [[1, '1層'], [2, '2層（90°で交差）']], o.layers))}
    ${dRow('糸の色', `<button class="sw-btn" id="kdCol" style="width:auto"><i style="background:${hexOf(col)}"></i><span>${col} ${TH[col].nm}</span>▾</button>`, '生地の色に近い糸が目立ちません（いまの生地の色から選んでいます）')}
    <div class="dlg-f"><span style="flex:1"></span><button class="btn sm" data-close>やめる</button><button class="btn sm primary" id="kdOk">下敷きを作る</button></div>`, (w) => {
    bindDlgSegs(w);
    w.querySelector('#kdCol').onclick = (e) => { e.stopPropagation(); openThreads(e.currentTarget, (no) => { col = no; const bt = w.querySelector('#kdCol'); bt.querySelector('i').style.background = hexOf(no); bt.querySelector('span').textContent = `${no} ${TH[no].nm}`; }); };
    w.querySelector('#kdOk').onclick = () => {
      const op = { dist: Math.max(0, dlgNum(w, 'kdDist') ?? 2), dens: Math.min(4, Math.max(0.8, dlgNum(w, 'kdDens') ?? 1.5)), layers: +dlgSeg(w, 'kdLayers') || 1 };
      S.kdOpts = op; S.kdCol = col; closeDialog();
      const ps = silhouette(bs, op.dist); if (!ps.length) { toast('下敷きの形を作れませんでした'); return; }
      const made = [];
      for (let i = 0; i < op.layers; i++) { const b = ES.model.makeBlock('fill', { nm: `下敷き${op.layers > 1 ? ' ' + (i + 1) : ''}`, c: col, paths: clonePaths(ps), density: op.dens, len: 5, ul: 'none', pull: 0, pin: 'first', kd: true, tieIn: true, tieOut: true });
        b.sewUnder = true; b.dirs = autoDir(b, i ? -45 : 45); b.dirsAuto = true; made.push(b); }
      // 下敷きは上の形に隠れても全部縫う（毛足を寝かせるため）。しつけがあればそのすぐあと
      change('下敷きを作る', () => { const at = P.blocks.filter((x) => x.baste).length; P.blocks.splice(at, 0, ...made); if (P.sewOrder) { const ids = made.map((x) => x.id), bi = P.sewOrder.filter((id) => (byId(id) || {}).baste); P.sewOrder = [...bi, ...ids, ...P.sewOrder.filter((id) => !bi.includes(id))]; } S.sel = made.map((b) => b.id); });
      toast(`下敷き（行の間隔 ${op.dens}mm${op.layers > 1 ? '・2層' : ''}）を作り、最初に縫うよう固定しました`, '元に戻す', doUndo);
    };
  });
}

// ---- しつけ（Basting）：図案のまわりか枠の内側を、粗い走り縫いで最初に縫う ----
function openBasting() {
  const bs = P.blocks.filter((b) => b.vis && b.kind !== 'feed' && !b.kd && !b.baste); if (!bs.length) { toast('まだ形がありません'); return; }
  const o = { at: 'design', shape: 'rect', dist: 5, len: 5, ...(S.bsOpts || {}) };
  openDialog('しつけ', `<p class="note" style="margin-top:0">粗い走り縫いで、布や芯・水溶性シートを最初に固定します（浮かせ張りのときなど）。縫い終わったら抜きます。</p>
    ${dRow('場所', dSeg('bsAt', [['design', '図案のまわり'], ['hoop', '枠の内側いっぱい']], o.at))}
    ${dRow('形', dSeg('bsShape', [['rect', '四角'], ['outline', '外形に沿う']], o.shape))}
    ${dRow('離す距離', dNum('bsDist', o.dist, 'mm'))}${dRow('針目の長さ', dNum('bsLen', o.len, 'mm'))}
    <div class="dlg-f"><span style="flex:1"></span><button class="btn sm" data-close>やめる</button><button class="btn sm primary" id="bsOk">しつけを作る</button></div>`, (w) => {
    bindDlgSegs(w);
    w.querySelector('#bsOk').onclick = () => {
      const op = { at: dlgSeg(w, 'bsAt'), shape: dlgSeg(w, 'bsShape'), dist: Math.max(0, dlgNum(w, 'bsDist') ?? 5), len: Math.min(7, Math.max(2, dlgNum(w, 'bsLen') ?? 5)) };
      S.bsOpts = op; closeDialog();
      let ps;
      if (op.at === 'hoop') { const h = hoopOf(), x = h.w * MM / 2 - op.dist * MM, y = h.h * MM / 2 - op.dist * MM; ps = [G.rectPath(-x, -y, x, y)]; }
      else if (op.shape === 'outline') ps = silhouette(bs, op.dist);
      else { const bb = G.bboxOf([].concat(...bs.map(blockPts))), d = op.dist * MM; ps = [G.rectPath(bb.x0 - d, bb.y0 - d, bb.x1 + d, bb.y1 + d)]; }
      if (!ps.length) { toast('しつけの形を作れませんでした'); return; }
      const first = P.blocks.find((b) => b.vis), b = ES.model.makeBlock('line', { nm: 'しつけ', c: first ? first.c : S.curColor, paths: ps, type: 'run', len: op.len, pin: 'first', baste: true, sewUnder: true, tieIn: false, tieOut: false, trim: 'always' });
      change('しつけを作る', () => { P.blocks.unshift(b); if (P.sewOrder) P.sewOrder.unshift(b.id); S.sel = [b.id]; });
      toast('しつけを作り、最初に縫うよう固定しました。止め縫いなしなので、あとで抜きやすくなっています', '元に戻す', doUndo);
    };
  });
}

// ---- 密度マップ：糸が何層重なっているかを色で示す ----
// 0.5mm のます目ごとに縫い目の長さを足し、0.2mm で割って「層の数」にする（初期値のタタミ 0.2mm 間隔で 1層。v0.21 で 0.4mm から変えた）
function densityGrid(cell = 5) {
  if (!R || !R.count) return null;
  const pts = R.seq, bb = G.bboxOf(pts), x0 = bb.x0 - cell * 2, y0 = bb.y0 - cell * 2, W = Math.ceil((bb.w + cell * 4) / cell), H = Math.ceil((bb.h + cell * 4) / cell);
  if (W * H > 4e6) return null;
  const g = new Float32Array(W * H);
  for (const c of R.design.colors) for (const r of c.runs) for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue;
    const n = Math.max(1, Math.ceil(L / (cell / 2))), part = L / n;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = Math.floor((a[0] + (b[0] - a[0]) * t - x0) / cell), y = Math.floor((a[1] + (b[1] - a[1]) * t - y0) / cell); if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] += part; }
  }
  // 3×3 で均す（ます目のばらつきを消す）
  const s = new Float32Array(W * H), k = 0.2 * MM / (cell * cell);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) { t += g[Y * W + X]; n++; } } s[y * W + x] = t / n * k; }
  return { x0, y0, W, H, cell, g: s };
}
const DENS_LV = [[1.8, [255, 214, 0, 110]], [2.6, [255, 140, 0, 150]], [3.4, [235, 40, 40, 175]]];
function renderDensity() {
  const L0 = L.dens; L0.innerHTML = ''; if (!S.densOn) return;
  const d = densityGrid(); if (!d) return; S.densStats = { warn: 0, bad: 0 };
  const c = document.createElement('canvas'); c.width = d.W; c.height = d.H; const x = c.getContext('2d'), img = x.createImageData(d.W, d.H);
  for (let i = 0; i < d.g.length; i++) {
    const v = d.g[i]; let col = null; for (const [th, cc] of DENS_LV) if (v >= th) col = cc;
    if (!col) continue; img.data.set(col, i * 4); if (v >= DENS_LV[2][0]) S.densStats.bad++; else if (v >= DENS_LV[1][0]) S.densStats.warn++;
  }
  x.putImageData(img, 0, 0);
  el('image', { href: c.toDataURL(), x: d.x0, y: d.y0, width: d.W * d.cell, height: d.H * d.cell, preserveAspectRatio: 'none', style: 'pointer-events:none' }, L0);
}
function toggleDensity(on) {
  S.densOn = on; const cb = $('#chkDens'); if (cb) cb.checked = on; renderDensity();
  if (on) { const st = S.densStats || { bad: 0 }; toast(`密度マップ：黄＝糸がほぼ2層、橙＝3層、赤＝4層以上の所${st.bad ? `（赤 ${(st.bad / 4).toFixed(0)}mm² くらい）` : ''}。赤が広いと硬くなり、針折れや縫い縮みの原因になります`); }
}
// 書き出し前のチェック用：赤（4層以上）の広さ（mm²）
function denseArea() { const d = densityGrid(); if (!d) return 0; let n = 0; for (const v of d.g) if (v >= DENS_LV[2][0]) n++; return n * (d.cell / MM) ** 2; }

// ---- PES を読み込む（色ごとに「読み込んだ縫い目」のブロックにする） ----
async function importPESFile(f) {
  let d; try { d = ES.pesread.read(new Uint8Array(await f.arrayBuffer())); } catch (e) { toast('PES を読み込めませんでした：' + e.message); return 0; }
  if (!d.colors.length) { toast('PES の中に縫い目がありませんでした'); return 0; }
  const grp = d.colors.length > 1 ? 'g' + ES.model.newId() : null, base = (d.name || f.name.replace(/\.pes$/i, '')).trim() || 'PES';
  const made = d.colors.map((c, i) => {
    const same = ES.threads.THREADS.find((t) => t.pec === c.pec && !t.special), th = same || ES.threads.nearest(c.rgb);
    const b = ES.model.makeBlock('stitch', { nm: `${base} ${i + 1}`, c: th.no, st: c.runs, stopBefore: c.stop, scl: 1, tieIn: false, tieOut: false });
    if (grp) b.grp = grp; return b;
  });
  change('PES を読み込む', () => { made.forEach(insertBlock); S.sel = made.map((b) => b.id); });
  hideEmpty(); zoomToSel();
  const h = hoopOf(), bb = G.bboxOf([].concat(...made.map(blockPts))), out = Math.abs(bb.x0) > h.w * 5 || Math.abs(bb.x1) > h.w * 5 || Math.abs(bb.y0) > h.h * 5 || Math.abs(bb.y1) > h.h * 5;
  toast(`${f.name} を読み込みました（${d.count.toLocaleString()}針・${made.length}色）${out ? '。枠からはみ出しています' : ''}`, '元に戻す', doUndo);
  return made.length;
}

// ---- オートパンチ：下絵をまるごと色分けして、ブロックを自動で作る（刺しゅうPRO のオートパンチ） ----
// 色ごとに「縫う・縫わない」と糸を選べる。前に作ったものは置き換えられる
async function openAutopunch() {
  if (!P.underlay) { toast('先に下絵を読み込んでください'); return; }
  const o = { ...ES.autopunch.DEFAULTS, ...(S.apOpts || {}) }, prev = (S.apLast || []).filter((id) => byId(id));
  let img = null, res = null, over = {}, off = new Set(), runT = 0;
  const body = `<p class="note" style="margin-top:0">下絵の色を分けて、色ごとに面のブロックを作ります。細い所はサテンにします。できたブロックは、あとから普通のブロックと同じように直せます。</p>
    ${dRow('色の数', dNum('apC', o.colors, '色'), '背景も1色に数えます（2〜16）')}
    ${dRow('細かい所を省く', dNum('apMin', o.minArea, 'mm²'), 'これより小さいかけらは、まわりの色に混ぜます')}
    ${dRow('なめらかさ', dNum('apDet', o.detail, 'mm'))}
    ${dRow('細い所はサテン', dNum('apSat', o.satinUnder, 'mm 未満'), '0 にするとサテンにしません')}
    ${dRow('背景を縫わない', dTog('apBg', o.skipBg))}
    ${dRow('ふちに線を付ける', dTog('apOut', o.outline))}
    ${prev.length ? dRow('前に作ったものを置き換える', dTog('apRep', true), `前回のオートパンチで作った ${prev.length}個を消して、作り直します`) : ''}
    <div class="sub-h">色 <span style="font-weight:500" id="apStat">計算中…</span></div><div id="apPal" class="appal"></div>
    <div class="dlg-f"><span style="flex:1"></span><button class="btn sm" data-close>やめる</button><button class="btn sm primary" id="apGo" disabled>ブロックを作る</button></div>`;
  openDialog('下絵からまるごと作る（オートパンチ）', body, (w) => {
    const read = () => ({ colors: dlgNum(w, 'apC') ?? 6, minArea: Math.max(0, dlgNum(w, 'apMin') ?? 4), detail: Math.max(0.2, dlgNum(w, 'apDet') ?? 1), satinUnder: Math.max(0, dlgNum(w, 'apSat') ?? 3), skipBg: w.querySelector('#apBg').checked, outline: w.querySelector('#apOut').checked });
    const draw = () => {
      const pal = w.querySelector('#apPal'); if (!res) return;
      pal.innerHTML = res.palette.map((p, i) => { const c = over[i] || p.c, on = !(p.skip ? !off.has('+' + i) : off.has(i));
        return `<div class="aprow${on ? '' : ' off'}"><label class="tog"><input type="checkbox" data-apon="${i}" ${on ? 'checked' : ''}><span></span></label><i style="background:${p.hex}"></i><span class="ar">→</span><button class="sw-btn" data-apth="${i}" style="width:auto"><i style="background:${hexOf(c)}"></i><span>${c} ${esc(TH[c].nm)}</span>▾</button><small>${p.area.toLocaleString()}mm²${p.bg ? '・背景' : ''}</small></div>`; }).join('');
      const used = res.palette.filter((p, i) => (p.skip ? off.has('+' + i) : !off.has(i))).length;
      w.querySelector('#apStat').textContent = `${res.palette.length}色に分けました（縫う ${used}色・${res.stats.ms}ms）`;
      w.querySelector('#apGo').disabled = !used;
      pal.querySelectorAll('[data-apon]').forEach((x) => x.onchange = () => { const i = +x.dataset.apon, p = res.palette[i], k = p.skip ? '+' + i : i; if (off.has(k)) off.delete(k); else off.add(k); draw(); });
      pal.querySelectorAll('[data-apth]').forEach((x) => x.onclick = (e) => { e.stopPropagation(); openThreads(x, (no) => { over[+x.dataset.apth] = no; draw(); }); });
    };
    const run = () => { if (!img) return; const op = read(); S.apOpts = op; over = {}; off = new Set();
      try { res = ES.autopunch.run(img, P.underlay, { ...op, autoSatinW: P.autoSatin ? P.autoSatinW : 0, blockProps: (() => { const f = FABRICS[P.fabric] || FABRICS.cotton; return { density: f.density }; })() }); }
      catch (e) { console.error(e); w.querySelector('#apStat').textContent = '色を分けられませんでした：' + e.message; return; }
      draw(); };
    w.querySelectorAll('#apC,#apMin,#apDet,#apSat').forEach((x) => x.oninput = () => { clearTimeout(runT); runT = setTimeout(run, 250); });
    w.querySelectorAll('#apBg,#apOut').forEach((x) => x.onchange = run);
    ES.raster.underlayPixels(P.underlay).then((d) => { img = d; run(); }).catch((e) => { w.querySelector('#apStat').textContent = e.message; });
    w.querySelector('#apGo').onclick = () => {
      if (!res) return;
      const keep = (i) => { const p = res.palette[i]; return p.skip ? off.has('+' + i) : !off.has(i); };
      const grp = 'g' + ES.model.newId(), bs = res.blocks.filter((b) => keep(b.ap)).map((b) => { const nc = over[b.ap]; if (nc && !b.apLine) { b.nm = b.nm.replace(TH[b.c].nm, TH[nc].nm); b.c = nc; } b.grp = grp; return b; });
      const rep = w.querySelector('#apRep') && w.querySelector('#apRep').checked;
      closeDialog();
      if (!bs.length) { toast('縫う色がありません'); return; }
      change('下絵からまるごと作る', () => {
        if (rep) P.blocks = P.blocks.filter((b) => !prev.includes(b.id));
        // 下の層から縫うよう、今あるブロックより前（先頭に固定したものの後ろ）に入れる
        const at = P.blocks.findIndex((b) => b.pin !== 'first'); P.blocks.splice(at < 0 ? P.blocks.length : at, 0, ...bs);
        S.sel = []; S.apLast = bs.map((b) => b.id);
      });
      setWs(2); toast(`下絵から ${bs.length}個のブロックを作りました（面積の大きい色から順に縫います）`, '元に戻す', doUndo);
    };
  });
}
