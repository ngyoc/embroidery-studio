// 状態・変更・取り消し・自動保存・縫い目の計算
// （canvas.js / tools.js / panels.js / main.js と同じグローバルの範囲で動く）
'use strict';
const APP_VERSION = '0.27';
const MM = 10;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fx = (v) => (+v).toFixed(1);
const TH = ES.threads.TH;
const G = ES.geom;

const HOOPS = { '100': { nm: '10×10cm', w: 100, h: 100 }, '130': { nm: '13×18cm', w: 130, h: 180 }, '160': { nm: '16×26cm', w: 160, h: 260 }, '200': { nm: '20×30cm', w: 200, h: 300 }, '240': { nm: '24×36cm', w: 240, h: 360 } };
// 生地プリセット（調査資料 03 第9章）。density は面のタタミの行の間隔
// v0.21：綿の 0.40 → 0.20 に合わせて、ほかの生地も同じ比率で半分にした（ブラザー系の配布データは 0.17〜0.20mm）
const FABRICS = {
  cotton: { nm: '綿・布帛', density: 0.20, pull: 0.20, ul: '最小' },
  tshirt: { nm: 'Tシャツ（伸びる生地）', density: 0.23, pull: 0.35, ul: 'ふち＋タタミ' },
  polo: { nm: 'ポロ（鹿の子）', density: 0.20, pull: 0.35, ul: 'ふち＋ジグザグ' },
  towel: { nm: 'タオル', density: 0.18, pull: 0.35, ul: '多め（押さえ縫いを提案）' },
  fleece: { nm: 'フリース', density: 0.23, pull: 0.40, ul: 'ダブルジグザグ' },
  denim: { nm: 'デニム・厚手', density: 0.25, pull: 0.15, ul: '最小' },
  felt: { nm: 'フェルト・ワッペン', density: 0.20, pull: 0.15, ul: '少なめ' },
};
// 生地に合わせた間隔。文字のサテンの「間隔」は同じ側の針と針の間（柱と同じ）なので、行の間隔の倍にする
function fabDensity(kind, type) { const f = FABRICS[P.fabric] || FABRICS.cotton; return kind === 'text' && type !== 'tatami' ? +(f.density * 2).toFixed(2) : f.density; }
const KIND = { fill: '面', column: '柱', line: '線', text: '文字', punch: '帯', feed: '送り', stitch: '縫い目' };
// 縫い方（ready: false は準備中）
const TYPES = {
  fill: { main: [['tatami', 'タタミ'], ['satin', 'サテン'], ['motif', '模様']], more: [['contour', '輪郭に沿う'], ['radial', '放射'], ['spiral', 'うず巻き'], ['circles', '同心円'], ['stem', 'ステム'], ['outlinef', 'アウトライン'], ['backf', 'バックステッチ'], ['longshort', 'ロング＆ショート'], ['fishbone', 'フィッシュボーン'], ['flame', 'フレイム'], ['basket', 'かご編み'], ['program', '織り柄'], ['zigzagf', 'ジグザグ'], ['stipple', '蛇行'], ['hatch', 'あみ目'], ['cross', 'クロス']] },
  column: { main: [['satin', 'サテン'], ['zigzag', 'ジグザグ'], ['tatami', 'タタミ']], more: [['estitch', 'Eステッチ']] },
  line: { main: [['run', '走り縫い'], ['triple', '3重縫い'], ['motifline', '模様']], more: [['estitch', 'Eステッチ'], ['straight', 'ストレート'], ['stemline', 'ステム'], ['outline', 'アウトライン'], ['chain', 'チェーン']] },
  text: { main: [['satin', 'サテン'], ['tatami', 'タタミ'], ['run', '走り縫い']], more: [] },
  punch: { main: [['tatami', 'タタミ'], ['satin', 'サテン']], more: [] },
  feed: { main: [['feed', '送り']], more: [] },
  stitch: { main: [['stitch', '読み込んだまま']], more: [] },
};
// 面の縫い方の分類（右パネルの一覧はこの順に並べる）
const FILL_GROUPS = [['基本', ['tatami', 'satin']], ['流れに沿う', ['contour', 'spiral', 'radial', 'circles']], ['手刺しゅう風', ['stem', 'outlinef', 'backf', 'longshort', 'fishbone', 'flame', 'basket']], ['模様・質感', ['motif', 'program', 'zigzagf', 'stipple', 'hatch', 'cross']]];
// 縫い方のひとこと説明（右パネルで今の縫い方の下に出す）
const TYPE_DESC = {
  tatami: '短い針目を少しずつずらして面を埋めます。いちばん基本の縫い方です', satin: '端から端へ糸を渡します。つやが出ます。幅 8mm くらいまでの細い所向きです',
  contour: '形のふちに沿って、内側へ何周も縫います', spiral: '外から内へ、1本のうず巻きで縫います', radial: '中心から外へ、放射状に縫います', circles: '中心から同じ間隔の円を重ねて縫います',
  stem: '針目を半分ずつ重ねたロープ状の線（ステムステッチ）を並べて埋めます', outlinef: 'アウトラインステッチの線を並べて埋めます。ステムとねじれの向きが逆です', backf: 'バックステッチ（すき間なくつながる針目の線）を並べて埋めます。線の流れがはっきり出ます', longshort: '長い針と短い針を交互に並べて、帯の境目をかみ合わせます。色を重ねるぼかしに向きます',
  fishbone: '葉っぱの縫い方です。向き線を背骨にして、左右から斜めに交差させて縫います', flame: '山形の縞になる縫い方（バルジェロ）です。帯の境目を波の形にそろえます',
  basket: '縦と横の短いサテンを市松に並べます。かごの編み目のように見えます', motif: '選んだ模様の元を並べて埋めます',
  program: 'タタミの針穴の位置をそろえて、ひし形や波の柄を浮き出させます（プログラムフィル）', zigzagf: 'ジグザグの線を並べて埋めます',
  stipple: '曲がりくねった1本の線で埋めます。キルトやワッペンの背景向きです', hatch: '向きの線と直角の線で網目にします。透け感が出ます', cross: 'マスごとに × を縫うクロスステッチです',
  zigzag: '柱の幅をジグザグで縫います', estitch: 'くしの歯のような E 字の縫い方です。アップリケのふち向き', run: '1本の線を縫います。針目がすき間なくつながるので、手刺しゅうのバックステッチと同じ見た目になります', straight: '描いた点から点まで1針で渡します（ストレートステッチ）。星の光や草など、まっすぐな短い線に', stemline: '針目を半分ずつ重ねて、ロープのようにねじれた線にします（ステムステッチ）', outline: 'ステムと同じく針目を半分ずつ重ねます。重ねる側が逆なので、ねじれの向きが逆になります（アウトラインステッチ）', chain: '輪がつながった鎖の線です（チェーンステッチ）。「輪の長さ」「輪の幅」で大きさを変えます', triple: '同じ線を3回（5回）往復して太く見せます', motifline: '線に沿って模様の元を並べます',
};
// 縫い方ごとに「間隔」の意味が違うので、切り替えたときの初期値（前に使っていた値があればそれを戻す）
// 密度のグラデーションが効く縫い方（同心円は円形だけ）
const GRAD_TYPES = ['tatami', 'satin', 'circles'];
const TYPE_DEF = { stipple: { density: 2.0, len: 2.0 }, cross: { density: 2.5 }, hatch: { density: 1.5, len: 3.0 }, circles: { density: 0.4, len: 2.5 }, zigzagf: { density: 0.4, len: 3.0 }, chain: { len: 2.5, width: 1.6 }, stem: { density: 1.0, len: 2.5 }, outlinef: { density: 0.7, len: 2.5 }, backf: { density: 0.5, len: 2.0 }, longshort: { density: 0.35, len: 6.0 }, fishbone: { density: 0.4 }, flame: { density: 0.35, len: 5.0 }, basket: { density: 0.4, len: 4.0 }, program: { density: 0.4, len: 4.0 } };
function switchType(b, t) {
  if (b.type === t) return;
  b.tset = b.tset || {}; b.tset[b.type] = { density: b.density, len: b.len };
  const f = FABRICS[P.fabric] || FABRICS.cotton, D = ES.model.DEF[b.kind] || {};
  const back = b.tset[t] || TYPE_DEF[t] || (TYPE_DEF[b.type] ? { density: b.kind === 'fill' || b.kind === 'text' ? fabDensity(b.kind, t) : D.density, len: D.len } : null);
  if (back) Object.keys(back).forEach((k) => { if (back[k] != null) b[k] = back[k]; });
  b.type = t;
  if (t === 'satin' && b.kind === 'fill' && !b.satinFlow) b.satinFlow = 'shape';
  if (t === 'motif' && b.kind === 'fill' && b.dirsAuto !== false) { b.dirs = autoDir(b, 0); b.dirsAuto = true; }   // 模様はカードの絵と同じ向きから
  // 面のサテンは1針で渡せる長さ（7mm）に限りがあるので、糸の向きを形の短い方向にする（長い方向に渡すと、分割ばかりでタタミと同じ見た目になる）
  if (t === 'satin' && b.kind === 'fill' && b.dirsAuto !== false && (!b.dirs || b.dirs.length <= 1)) { const a = shortAxisDeg(b); if (a != null) { b.dirs = autoDir(b, a); b.dirsAuto = true; } }
  // 織り柄は行を横にすると柄がはっきり出る。フィッシュボーンは向き線が背骨なので、形の長い方向に引く
  if (t === 'program' && b.kind === 'fill' && b.dirsAuto !== false) { b.dirs = autoDir(b, 0); b.dirsAuto = true; }
  if (t === 'fishbone' && b.kind === 'fill' && b.dirsAuto !== false) { const r = ES.stitch.ringsOf(b), bb = r.length ? G.bboxOfRings(r) : null; b.dirs = autoDir(b, bb && bb.w > bb.h ? 0 : 90); b.dirsAuto = true; }
}
const typeName = (b) => { const t = TYPES[b.kind]; return ([...t.main, ...t.more].find((x) => x[0] === b.type) || ['', b.type])[1]; };

// ---- 状態 ----
let P = ES.model.newProject();          // 作業データ（保存されるもの）
let R = null;                           // 縫い目の計算結果（ES.stitch.compile の戻り値）
const S = {                             // 画面の状態（保存しない）
  ws: 1, tool: 'select', sel: [], view: 'shape', vb: null, pick: null, simV: null,
  curColor: '209', makeKind: 'fill', shapeKind: 'rect', colWidth: 3.0, advOpen: false, strat: null,
  saveMsg: '', saveErr: false, hover: null, nsel: new Set(), dsel: new Set(), lastSaved: null, ulSel: false, modal: null,
};
const byId = (id) => P.blocks.find((b) => b.id === id);
const selBlocks = () => S.sel.map(byId).filter(Boolean);
const hoopOf = () => HOOPS[P.hoop] || HOOPS['100'];
const threadMap = () => Object.fromEntries(Object.values(TH).map((t) => [t.no, { rgb: t.rgb, pec: t.pec }]));
const hexOf = (c) => (TH[c] || TH['900']).hex;

// ---- 取り消し ----
// 下絵の画像そのもの（大きい）は履歴に入れず、id で引けるようにしておく
const imgCache = {};
const undoStack = [], redoStack = [];
function snap() {
  const ul = P.underlay ? { ...P.underlay, src: undefined } : null;
  return JSON.stringify({ blocks: P.blocks, name: P.name, fabric: P.fabric, hoop: P.hoop, underlay: ul, syms: P.syms, guides: P.guides, symAuto: P.symAuto, fabColor: P.fabColor, hideUnder: P.hideUnder, ghostCover: P.ghostCover, underMargin: P.underMargin, autoSatin: P.autoSatin, autoSatinW: P.autoSatinW, motifs: P.motifs, sewOrder: P.sewOrder || null });
}
function pushUndo(label) { undoStack.push({ label, data: snap() }); if (undoStack.length > 200) undoStack.shift(); redoStack.length = 0; }
function restoreSnap(data) {
  const d = JSON.parse(data);
  P.blocks = d.blocks; P.name = d.name; P.fabric = d.fabric; P.hoop = d.hoop; P.syms = d.syms || []; P.guides = d.guides || []; P.symAuto = d.symAuto || null;
  P.fabColor = d.fabColor || null; if (d.hideUnder != null) P.hideUnder = d.hideUnder; if (d.ghostCover != null) P.ghostCover = d.ghostCover; if (d.underMargin != null) P.underMargin = d.underMargin; if (d.autoSatin != null) P.autoSatin = d.autoSatin; if (d.autoSatinW != null) P.autoSatinW = d.autoSatinW; if (d.motifs) P.motifs = d.motifs; P.sewOrder = d.sewOrder || null;
  P.underlay = d.underlay ? { ...d.underlay, src: imgCache[d.underlay.id] } : null;
  S.sel = S.sel.filter((id) => byId(id)); S.nsel = new Set();
  invalidate({ all: true }); scheduleSave();   // 縫い目のキャッシュは中身で見ているので消さない（取り消しが速い）
}
function doUndo() { const u = undoStack.pop(); if (!u) { toast('これ以上戻せません'); return; } redoStack.push({ label: u.label, data: snap() }); restoreSnap(u.data); toast('取り消し：' + u.label); }
function doRedo() { const r = redoStack.pop(); if (!r) return; undoStack.push({ label: r.label, data: snap() }); restoreSnap(r.data); toast('やり直し：' + r.label); }
// 変更はこの関数を通す（取り消しに積む → 変更 → 再計算と保存の予約）
function change(label, fn, what = { all: true }) { pushUndo(label); fn(); invalidate(what); scheduleSave(); }

// ---- 再描画の予約 ----
const dirty = {};
let rafId = 0;
function invalidate(what = { all: true }) {
  // 「計算しない」は、同じフレームの要求が全部 noCalc のときだけ（ドラッグの最後の移動と確定が重なっても、確定の計算を落とさない）
  const nc = 'noCalc' in dirty ? dirty.noCalc && !!what.noCalc : !!what.noCalc;
  Object.assign(dirty, what); dirty.noCalc = nc;
  if (!rafId) rafId = requestAnimationFrame(flush);
}
function flush() {
  rafId = 0; const d = { ...dirty }; for (const k in dirty) delete dirty[k];
  const all = d.all;
  // 点をドラッグしている間は形だけ描き直し、縫い目の計算は離したときにする
  if (!d.noCalc) recompute();
  if (all || d.hoop) renderHoop();
  if (all || d.photo) renderPhoto();
  if (all || d.shapes) renderShapes();
  if (!d.noCalc) { renderStitches(); if (S.densOn) renderDensity(); if (S.ws === 3) { renderSimBase(); updSim(); } }
  if (all || d.tools) { renderTools(); renderCtx(); }
  if (!d.noCalc) renderLeft();
  if (all || d.side) renderSide();
  if (S.table && (!d.noCalc || all || d.side)) renderTable();
  renderOverlay(); renderFoot();
  if (all) updateEmpty();
}
// ---- 面と線（ふち）：1つの形に「面」と「ふち」の両方を持たせる ----
// b.edge = { on, type: 'satin' | 'run' | 'triple' | 'estitch', width, c（糸。null なら面と同じ）, order: 'after'（面のすぐあと）| 'last'（最後にまとめて） }
// b.fillOff = true なら面は縫わない（ふちだけ）。縫い目を計算するときだけ、ふちを「見えないブロック」（id は 元の id + '~e'）として足す
// shape：'own'（このブロックの形）／'visible'（上のブロックに隠れた残りの見えている形）。near：ほかのブロックの近くを 'hide'（隠れる所と同じに切る）／'keep'（近くも縫う）／'all'（全部縫う）
const EDGE_DEF = { on: false, type: 'run', width: 2.5, c: null, order: 'after', density: 0.4, len: 2.5, reps: 3, shape: 'own', near: 'hide' };
const edgeId = (b) => b.id + '~e';
const edgeOf = (b) => ({ ...EDGE_DEF, ...(b.edge || {}) });
// ふちのパス：形の輪（対称があれば、対称にしてできた形のまわり）
function edgePaths(b) {
  // 角を丸めない：元の点とハンドルをそのまま使う。輪から作るときも、なめらかにせず細かい折れ線のまま
  const poly = (r) => ({ closed: true, nodes: G.simplifyRing(r, 0.25).map(([x, y]) => G.mkNode(x, y)) });
  const s = symOf(b), clone = (ps) => JSON.parse(JSON.stringify(ps));
  if (b.kind === 'punch') { const j = s && ES.sym.symPunch(b.paths, s), r = ES.stitch.ringsOf(j ? { kind: 'punch', paths: j } : b)[0]; if (!r) return [];
    return s && !j ? ES.sym.transforms(s).map((t) => poly(r.map(t.f))) : [poly(r)]; }
  const own = (b.paths || []).filter((p) => p.closed && p.nodes.length > 1);
  if (!s) return own;
  const mp = b.kind === 'fill' && mirrorClosedPaths(own, s); if (mp) return mp;   // 半分の形：点とハンドルのまま写してつなぐ
  const rings = ES.stitch.ringsOf(b); if (!rings.length) return [];
  const m = b.kind === 'fill' ? ES.sym.symRings(rings, s) : null;
  if (m) return m.map(poly);   // 軸をまたぐ形：合わせた輪（折れ線）
  // 離れた形：元のパスを写す（点とハンドルのまま）
  const out = []; ES.sym.transforms(s).forEach((t) => clone(own).forEach((q) => { G.transformPath(q, t.f); if (t.mirrored) G.reversePath(q); out.push(q); })); return out;
}
function edgeBlock(b) {
  const e = edgeOf(b), paths = edgePaths(b); if (!paths.length) return null;
  const col = e.c || b.c, common = { id: edgeId(b), nm: b.nm + 'のふち', c: col, paths, vis: true, edgeOf: b.id, edgeShape: e.shape, edgeNear: e.near, tieIn: true, tieOut: true, stopBefore: false };
  // サテンの間隔は、ふだんは幅に合わせて自動（dAuto）。ふちの欄で動かすと固定する
  if (e.type === 'satin') return ES.model.makeBlock('column', { ...common, type: 'satin', width: e.width, densAuto: e.dAuto !== false, density: e.density || 0.4, ul: 'auto' });
  return ES.model.makeBlock('line', { ...common, type: e.type, len: e.len, reps: e.reps, width: e.type === 'estitch' ? Math.max(1, e.width) : undefined });
}
// ---- 縫う順（v0.16〜 レイヤーと分ける） ----
// P.blocks はレイヤーの順（下＝先頭）。P.sewOrder（id の並び）があればそれが縫う順。無ければレイヤーの順に縫う
// 縫う順に無い新しいブロックは最後に。先頭・最後に固定したブロックは縫う順の先頭・最後へ
function sewBlocks() {
  let out = P.blocks;
  if (P.sewOrder) { const map = new Map(P.blocks.map((b) => [b.id, b])), seen = new Set(); out = [];
    for (const id of P.sewOrder) { const b = map.get(id); if (b && !seen.has(id)) { out.push(b); seen.add(id); } }
    for (const b of P.blocks) if (!seen.has(b.id)) out.push(b); }
  return [...out.filter((b) => b.pin === 'first'), ...out.filter((b) => !b.pin), ...out.filter((b) => b.pin === 'last')];
}
const sewLinked = () => !P.sewOrder;
// レイヤーの番号（上ほど大きい）。ふちは元のブロックのすぐ上
function layerMap() { const m = {}; P.blocks.forEach((b, i) => { m[b.id] = i; m[edgeId(b)] = i + 0.5; }); return m; }
// 縫う並び：面（縫わない設定なら抜く）→ ふち（すぐあと／最後にまとめて。「最後に固定」のブロックの手前）
// 縫わない面で下を隠すか：ブロックの設定（'on'・'off'）が無ければ作品の設定（初期はオン）
const ghostOf = (b) => (b.ghost === 'on' ? true : b.ghost === 'off' ? false : P.ghostCover !== false);
// 作る機能の線（ワッペンの切り取り線・アップリケの位置や仮止め・下敷き・しつけ）は隠す側にしない（中の模様が全部消えてしまうため）
const isClosedLine = (b) => b.kind === 'line' && !b.edgeOf && !b.patch && !b.appl && !b.kd && !b.baste && (b.paths || []).length > 0 && b.paths.every((p) => p.closed && p.nodes.length >= 3);
function sewList(blocks = sewBlocks()) {
  const out = [], tail = [];
  for (const b of blocks) {
    const hasEdge = ['fill', 'text', 'punch'].includes(b.kind) && b.edge && b.edge.on;
    if (!(hasEdge && b.fillOff)) out.push(b);
    // ふちだけ縫う面（面を縫わない）：縫わない面で下を隠す（作品の設定の「縫わない面で下を隠す」、ブロックごとに変えられる）。縫わない「隠す形」として計算に入れる
    else if (b.vis !== false && ghostOf(b)) out.push({ ...b, vis: false, coverOnly: true, edge: null });
    // 閉じた線（輪の線）も、ふちだけの面と同じく、中の見えない面で下を隠す（線そのものは今までどおり縫う）
    if (isClosedLine(b) && b.vis !== false && ghostOf(b)) out.push({ ...b, id: b.id, kind: 'fill', type: 'tatami', vis: false, coverOnly: true, edge: null });
    if (hasEdge && b.vis !== false) { const v = edgeBlock(b); if (v) (edgeOf(b).order === 'last' ? tail : out).push(v); }
  }
  if (!tail.length) return out;
  const i = out.findIndex((x) => x.pin === 'last'); if (i < 0) return out.concat(tail);
  return out.slice(0, i).concat(tail, out.slice(i));
}
function recompute() {
  const t0 = performance.now();
  try { R = ES.stitch.compile(sewList(), { layer: layerMap(), name: P.name, threads: threadMap(), syms: symMap(), motifs: allMotifs(), hideUnder: P.hideUnder !== false, coverColumns: true, underMargin: P.underMargin != null ? P.underMargin : 0.5 }); S.calcErr = null; }
  catch (e) { console.error(e); S.calcErr = e.message; toast('縫い目の計算でエラー：' + e.message); }
  S.calcMs = performance.now() - t0;
  if (R) { S.per = Object.fromEntries(R.per.map((p) => [p.id, p])); }
}
const perOf = (b) => (S.per && S.per[b.id]) || null;
const perEdge = (b) => (S.per && S.per[edgeId(b)]) || null;

// ---- 自動保存（IndexedDB） ----
let saveT = 0;
function scheduleSave() {
  P.updated = Date.now();
  clearTimeout(saveT); saveT = setTimeout(saveNow, 700);
}
async function saveNow() {
  try {
    await ES.store.put('current', JSON.parse(JSON.stringify(P)));
    S.lastSaved = new Date(); S.saveErr = false;
  } catch (e) { S.saveErr = true; S.saveMsg = e.message; console.error('自動保存に失敗', e); }
  renderFoot();
}

// ---- 作業データ ----
function loadProject(p, msg) {
  P = ES.model.normalizeProject(p);
  if (P.underlay && P.underlay.src) { if (!P.underlay.id) P.underlay.id = 'u' + Date.now(); imgCache[P.underlay.id] = P.underlay.src; }
  S.sel = []; S.nsel = new Set(); undoStack.length = 0; redoStack.length = 0; ES.stitch.clearCache();
  fitView(); invalidate({ all: true }); scheduleSave();
  if (msg) toast(msg);
}
function newProject(opts = {}) {
  pushUndo('新しく作る');
  P = ES.model.newProject({ fabric: opts.fabric || P.fabric, hoop: opts.hoop || P.hoop, blocks: opts.blocks || [] });
  S.sel = []; ES.stitch.clearCache(); fitView(); invalidate({ all: true }); scheduleSave();
}
function saveProjectFile() {
  const data = JSON.stringify(P);
  ES.store.download(new Blob([data], { type: 'application/json' }), ES.store.safeName(P.name) + '.stitch');
  toast('作業データを保存しました（下絵を含む1ファイル）');
}
async function openProjectFile(file) {
  try {
    const text = await ES.store.readText(file);
    // 今の作業は ⌘Z でもどせるようにする（ブロックがあるときだけ）
    const had = P.blocks.length || P.underlay, prev = had ? snap() : null;
    loadProject(JSON.parse(text), `「${file.name}」を開きました${had ? '（⌘Z で前の作業にもどせます）' : ''}`);
    if (prev) undoStack.push({ label: '作業データを開く', data: prev });
  } catch (e) { toast('開けませんでした：' + e.message); }
}
// 下絵の画像を読み込み、枠の 9 割に収まるように置く
async function setUnderlayFile(file) {
  if (!/^image\//.test(file.type)) { toast('画像ファイルではありません'); return; }
  const src = await ES.store.readDataURL(file);
  const img = new Image();
  img.onload = () => {
    const h = hoopOf(), maxW = h.w * MM * 0.9, maxH = h.h * MM * 0.9, k = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = img.naturalWidth * k, hh = img.naturalHeight * k, id = 'u' + Date.now();
    imgCache[id] = src;
    change('下絵を読み込む', () => { P.underlay = { id, src, name: file.name, x: -w / 2, y: -hh / 2, w, h: hh, iw: img.naturalWidth, ih: img.naturalHeight, opacity: 0.6, visible: true, locked: true }; });
    $('#chkPhoto').checked = true; hideEmpty(); toast(`下絵「${file.name}」を読み込みました。なぞって作るか、まるごと自動で作れます`, 'まるごと作る', () => openAutopunch());
  };
  img.onerror = () => toast('画像を読み込めませんでした');
  img.src = src;
}
function exportPES() {
  if (!R || !R.count) { toast('縫い目がありません'); return; }
  try {
    const bytes = ES.pes.write(R.design);
    const fn = ES.store.safeName(P.name) + '.pes';
    ES.store.download(bytes, fn);
    toast(`${fn} を書き出しました（${R.count.toLocaleString()}針・${R.design.colors.length}色）`);
  } catch (e) { console.error(e); toast('書き出しに失敗しました：' + e.message); }
}

// ---- 集計 ----
function stats() {
  if (!R) return { st: 0, ch: 0, trim: 0, min: 0, mv: 0 };
  const st = R.count, ch = R.colorChanges, trim = R.trims;
  return { st, ch, trim, min: Math.round(st / 650 + ch * 0.6) };
}
// 縫い順の比較用（移動の合計）：ブロックの出口から次の入口までの距離
function orderStats(seq) {
  let ch = 0, mv = 0, prev = null;
  for (const b of seq) { if (!b.vis) continue; const p = perOf(b); if (!p || !p.start) continue;
    if (prev) { if (prev.b.c !== b.c) ch++; mv += G.dist(prev.p.end, p.start); } prev = { b, p }; }
  return { ch, mv: Math.round(mv / MM) };
}

// ---- 小物 ----
let toastT = 0;
function toast(msg, act, fn) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div'); t.className = 'toast';
  t.innerHTML = `<span>${esc(msg)}</span>${act ? `<button>${esc(act)}</button>` : ''}`; document.body.appendChild(t);
  if (act) t.querySelector('button').onclick = () => { t.remove(); fn(); };
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), act ? 6000 : 2800);
}
let nameSeq = 0;
function nextName(kind) {
  const base = KIND[kind]; let n = P.blocks.filter((b) => b.kind === kind).length + 1;
  while (P.blocks.some((b) => b.nm === `${base} ${n}`)) n++;
  return `${base} ${n}`;
}
// 面の初期の向き線（45°、形の幅いっぱい）
// 端を細くした柱の輪郭（形の表示用）。縫い目と同じく、端から taperS・taperE mm で幅が先端の 15% から太くなる
const isTapered = (b) => b.kind === 'column' && (b.taperS > 0 || b.taperE > 0);
function columnOutlineD(b) {
  const hw = (b.width || 3) * MM / 2, TIP = 0.15;
  return (b.paths || []).filter((p) => p.nodes.length >= 2).map((p) => {
    const c = G.resample(G.flatten(p, 0.3), 5, false); if (c.length < 2) return '';
    const L = G.polyLen(c), tS = p.closed ? 0 : (b.taperS || 0) * MM, tE = p.closed ? 0 : (b.taperE || 0) * MM, l = [], r = []; let s = 0;
    c.forEach((q, i) => { if (i) s += Math.hypot(q[0] - c[i - 1][0], q[1] - c[i - 1][1]);
      const a = c[Math.max(0, i - 1)], z = c[Math.min(c.length - 1, i + 1)], dl = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, nx = -(z[1] - a[1]) / dl, ny = (z[0] - a[0]) / dl;
      let f = 1; if (tS > 0 && s < tS) f = Math.min(f, TIP + (1 - TIP) * s / tS); if (tE > 0 && s > L - tE) f = Math.min(f, TIP + (1 - TIP) * (L - s) / tE);
      l.push([q[0] + nx * hw * f, q[1] + ny * hw * f]); r.push([q[0] - nx * hw * f, q[1] - ny * hw * f]); });
    return 'M' + l.concat(r.reverse()).map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z';
  }).join('');
}
// ---- キーの表示を、使っているパソコンに合わせる ----
// Mac：⌘ ⌥ ⇧ ⌃（「Alt+H」→「⌥H」、「Ctrl」→「control」）。Windows など：⌘→Ctrl+、⌥→Alt+、⇧→Shift+（並びは Ctrl+Alt+Shift+ の順）
const IS_MAC = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '') || /Mac OS X/.test(navigator.userAgent || '');
function keyLabel(s) {
  if (!s || typeof s !== 'string') return s;
  if (IS_MAC) return s.replace(/Alt\s*\+\s*(?=[A-Z0-9;])/g, '⌥').replace(/\bAlt\b/g, '⌥').replace(/Ctrl\s*\+\s*(?=[A-Z0-9])/g, '⌃').replace(/\bCtrl\b/g, 'control').replace(/Shift\s*\+\s*(?=[A-Z0-9])/g, '⇧');
  return s.replace(/([⌃⌥⇧⌘]+)/g, (m) => ['⌘', '⌃', '⌥', '⇧'].filter((c) => m.includes(c)).map((c) => ({ '⌘': 'Ctrl+', '⌃': 'Ctrl+', '⌥': 'Alt+', '⇧': 'Shift+' }[c])).filter((v, i, a) => a.indexOf(v) === i).join('')).replace(/⌫/g, 'Delete');
}
// 画面に出た文字（ボタンのヒント・キーの表示・説明文）を、出たときにまとめて直す
function fixKeyLabels(root) {
  if (!root || !root.querySelectorAll) return;
  const re = IS_MAC ? /Alt|Ctrl|Shift\+/ : /[⌘⌥⇧⌃⌫]/;
  if (root.title && re.test(root.title)) root.title = keyLabel(root.title);
  root.querySelectorAll('[title]').forEach((x) => { if (re.test(x.title)) x.title = keyLabel(x.title); });
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) if (re.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest('input,textarea,script,style'))) n.nodeValue = keyLabel(n.nodeValue);
}
if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
  const mo = new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach((x) => { if (x.nodeType === 1) fixKeyLabels(x); else if (x.nodeType === 3 && x.parentElement) fixKeyLabels(x.parentElement); }); });
  const go = () => { fixKeyLabels(document.body); mo.observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
}
// 日本語の変換中のキー（変換を確定する Enter・取り消す Esc）。これで欄を抜けると、変換中の文字がもう一度入って重複する
const imeKey = (e) => e.isComposing || e.keyCode === 229;
// 形の短い方向の角度（度）。輪郭を等間隔の点にして、ばらつきが一番小さい向き（主成分の直角）を返す
function shortAxisDeg(b) {
  const rings = ES.stitch.ringsOf(b); if (!rings.length) return null;
  const pts = [].concat(...rings.map((r) => G.resample(r.concat([r[0]]), 5, false))); if (pts.length < 3) return null;
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  let xx = 0, yy = 0, xy = 0; pts.forEach(([x, y]) => { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); });
  const major = 0.5 * Math.atan2(2 * xy, xx - yy) * 180 / Math.PI;
  return Math.round(((major + 90) % 180 + 180) % 180);
}
function autoDir(b, deg = 45) {
  const rings = ES.stitch.ringsOf(b); if (!rings.length) return null;
  const bb = G.bboxOfRings(rings), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, L = Math.hypot(bb.w, bb.h) / 2;
  const a = deg * Math.PI / 180, p0 = [cx - Math.cos(a) * L, cy - Math.sin(a) * L], p3 = [cx + Math.cos(a) * L, cy + Math.sin(a) * L];
  return [[p0, G.lerp(p0, p3, 1 / 3), G.lerp(p0, p3, 2 / 3), p3]];
}
// 文字の向き線：まっすぐな文字は縦の1本、円に沿う文字は円の中心から放射状に何本か（流線で文字ごとに向きが変わる）
function textDirs(b) {
  if (b.arc !== 'top' && b.arc !== 'bottom') return autoDir(b, 90);
  const R = (b.radius || 30) * MM, top = b.arc === 'top', C = top ? [b.x, b.y + R] : [b.x, b.y - R], pts = blockPts(b);
  if (!pts.length) return autoDir(b, 90);
  const angs = pts.map((p) => Math.atan2(p[0] - C[0], top ? C[1] - p[1] : p[1] - C[1])), a0 = Math.min(...angs), a1 = Math.max(...angs);
  const n = Math.max(3, Math.min(9, Math.round((a1 - a0) * R / (12 * MM)) + 2)), h = b.size * MM;
  const r0 = top ? R - h * 0.4 : R - h * 1.3, r1 = top ? R + h * 1.3 : R + h * 0.4, out = [];
  for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / (n - 1), d = top ? [Math.sin(a), -Math.cos(a)] : [Math.sin(a), Math.cos(a)];
    const p0 = [C[0] + d[0] * r0, C[1] + d[1] * r0], p3 = [C[0] + d[0] * r1, C[1] + d[1] * r1]; out.push([p0, G.lerp(p0, p3, 1 / 3), G.lerp(p0, p3, 2 / 3), p3]); }
  return out;
}
function addBlock(kind, paths, props = {}) {
  const f = FABRICS[P.fabric] || FABRICS.cotton;
  const b = ES.model.makeBlock(kind, { nm: nextName(kind), c: S.curColor, paths, ...(kind === 'fill' || kind === 'text' ? { density: fabDensity(kind, props.type || ES.model.DEF[kind].type) } : {}), ...(kind === 'column' ? { width: S.colWidth, densAuto: true } : {}), ...props });
  if (kind === 'fill' && !b.dirs) { b.dirs = autoDir(b); b.dirsAuto = true; }
  // 細い面ははじめからサテン（種類を指定して作るときは、その指定のとおり）
  if (kind === 'fill' && !props.type && P.autoSatin) { const a = ES.stitch.autoSatinProps(b, P.autoSatinW); if (a) Object.assign(b, a); }
  // 「これから作る形に使う」対称があれば、最初からつける
  if (P.symAuto && (P.syms || []).some((s) => s.id === P.symAuto)) b.sym = P.symAuto;
  change('ブロックを作る', () => { insertBlock(b); S.sel = [b.id]; });
  return b;
}
// 新しいブロックは「最後に固定」したブロックの手前に入れる（ふち取りの上から縫わないように）
function insertBlock(b) {
  const i = P.blocks.findIndex((x) => x.pin === 'last');
  if (i < 0 || b.pin === 'last') P.blocks.push(b); else P.blocks.splice(i, 0, b);
}
