// パネル類：ツールバー、オプションバー、左の縫い順一覧、右の設定、書き出し、メニュー、コマンド検索など
'use strict';
const IC = {
  select: '<path d="M5 3l14 7.5-6.2 1.6L10 18.5z" fill="currentColor"/>',
  direct: '<path d="M5 3l14 7.5-6.2 1.6L10 18.5z"/>',
  pen: '<path d="M12 19l7-7 3 3-7 7z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18z"/><path d="M2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/>',
  column: '<path d="M5 3c2 6 2 12 0 18M19 3c-2 6-2 12 0 18"/><path d="M6 6h12M6.7 10h10.6M6.7 14h10.6M6 18h12"/>',
  punch: '<path d="M4 4l16 3M5 12l14 2M4 20l16-1"/><circle cx="4" cy="4" r="1.5" fill="currentColor"/><circle cx="20" cy="7" r="1.5" fill="currentColor"/><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="19" cy="14" r="1.5" fill="currentColor"/>',
  lasso: '<path d="M7 22a5 5 0 0 1-2-4"/><path d="M3.3 14A7 7 0 0 1 2 10c0-4.4 4.5-8 10-8s10 3.6 10 8-4.5 8-10 8a12 12 0 0 1-5-1"/><circle cx="5" cy="16" r="2"/>',
  wand: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5"/>',
  text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  mirror: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 6L4 18h5zM15 6l5 12h-5z"/>',
  rect: '<rect x="4" y="5" width="16" height="14" rx="1.5"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  polygon: '<path d="M12 3l8.5 6.2-3.2 10H6.7L3.5 9.2z"/>',
  star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z"/>',
  anchor: '<path d="M12 4v4M5 12h4M15 12h4"/><rect x="10" y="10" width="4" height="4"/><path d="M4 20c4-8 12-8 16 0"/>',
  addpt: '<path d="M4 16c4-8 12-8 16 0"/><path d="M12 3v6M9 6h6"/>',
  delpt: '<path d="M4 16c4-8 12-8 16 0"/><path d="M9 6h6"/>',
  dir: '<path d="M3 17c4-9 10-9 18-11"/><path d="M16 3l5 3-3 5"/>',
  pin: '<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  order: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 5v3M3 18h3l-3 3h3"/><circle cx="4.5" cy="12" r="1.5"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15"/>',
  zoom: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3M8 11h6M11 8v6"/>',
};
const HOTGROUP = { 1: '作る', 2: '縫い', 3: '縫い' };

// ---- ツールバー ----
function renderTools() {
  const tb = $('#tools'); tb.innerHTML = ''; S.slotPick = S.slotPick || {};
  SLOTS.forEach(([gn, slots]) => {
    const hot = HOTGROUP[S.ws] === gn;
    tb.insertAdjacentHTML('beforeend', `<div class="tg${hot ? ' hot' : ''}">${gn}</div>`);
    slots.forEach((slot) => {
      // 隠れツール：最後に使ったものを表に出す
      const t = slot.includes(S.tool) ? S.tool : (S.slotPick[slot[0]] || slot[0]), [nm, key] = TOOLS[t];
      tb.insertAdjacentHTML('beforeend', `<button class="tool${slot.includes(S.tool) ? ' on' : ''}${hot ? ' hot' : ''}${slot.length > 1 ? ' multi' : ''}" data-t="${t}" data-slot="${slot.join(',')}" data-tip="${nm}（${key}）${slot.length > 1 ? '　もう一度クリック・長押し・右クリックでほかの道具' : ''}"><svg class="ic" viewBox="0 0 24 24">${IC[t]}</svg><span>${SHORT[t] || nm}</span></button>`);
    });
  });
  tb.insertAdjacentHTML('beforeend', `<button class="cur-color" id="curColor" style="background:${hexOf(S.curColor)}" title="これから作るブロックの糸：${S.curColor} ${TH[S.curColor].nm}"></button>`);
  tb.querySelectorAll('.tool').forEach((x) => {
    let hold = 0;
    const flyout = () => { const slot = x.dataset.slot.split(','); if (slot.length > 1) openFlyout(x, slot); };
    x.onpointerdown = () => { hold = setTimeout(() => { hold = -1; flyout(); }, 380); };
    // 選んでいる道具をもう一度クリックしても、ほかの道具の一覧を出す（長押しを知らなくても選べるように）
    x.onpointerup = () => { if (hold !== -1) { clearTimeout(hold); if (x.classList.contains('on') && x.dataset.slot.includes(',') && !document.querySelector('.flyout')) { hold = -1; flyout(); } else setTool(x.dataset.t); } x._held = hold === -1; hold = 0; };
    // 長押しで一覧を出した直後のクリックで、一覧が閉じないように
    x.onclick = (e) => { if (x._held) { e.stopPropagation(); x._held = false; } };
    x.onpointerleave = () => { if (hold > 0) clearTimeout(hold); };
    x.oncontextmenu = (e) => { e.preventDefault(); flyout(); };
  });
  $('#curColor').onclick = (e) => { e.stopPropagation(); openThreads($('#curColor'), (no) => { S.curColor = no; renderTools(); renderCtx(); }); };
}
// 隠れツールの一覧
function openFlyout(btn, slot) {
  closePops(); const r = btn.getBoundingClientRect(), m = document.createElement('div'); m.className = 'ctxm flyout';
  m.innerHTML = slot.map((t) => `<div class="mi" data-t="${t}"><span><svg class="ic" viewBox="0 0 24 24" style="vertical-align:-4px;margin-right:8px">${IC[t]}</svg>${TOOLS[t][0]}</span><kbd>${TOOLS[t][1]}</kbd></div>`).join('');
  document.body.appendChild(m); m.style.left = (r.right + 6) + 'px'; m.style.top = r.top + 'px';
  m.querySelectorAll('.mi').forEach((d) => d.onclick = (e) => { e.stopPropagation(); closePops(); setTool(d.dataset.t); });
}
// ---- オプションバー（選んでいるツールの設定） ----
function renderCtx() {
  const t = S.tool, [nm, key] = TOOLS[t], sep = '<span class="sep"></span>';
  const tg = (l, id, c) => `<label><span class="tog"><input type="checkbox" id="${id}" ${c ? 'checked' : ''}><span></span></span>${l}</label>`;
  const seg = (id, opts, v) => `<span class="seg" id="${id}">${opts.map(([val, l]) => `<button data-val="${val}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</span>`;
  const color = `<label>糸<button class="sw-btn" id="ctxColor" style="width:auto;padding:3px 8px"><i style="background:${hexOf(S.curColor)}"></i>${S.curColor} ${TH[S.curColor].nm}</button></label>`;
  let mid = ''; const b = S.sel.length === 1 ? byId(S.sel[0]) : null;
  if (t === 'select') {
    if (S.sel.length) { const bb = G.bboxOf([].concat(...selBlocks().map(blockPts)));
      mid = `<label>X<input class="num" id="cx" value="${fx(bb.x0 / MM)}">mm</label><label>Y<input class="num" id="cy" value="${fx(bb.y0 / MM)}">mm</label><label>W<input class="num" id="cw" value="${fx(bb.w / MM)}">mm</label><label>H<input class="num" id="ch" value="${fx(bb.h / MM)}">mm</label>${sep}<button class="btn sm" id="flipH">左右反転</button><button class="btn sm" id="flipV">上下反転</button><button class="btn sm" id="ctxDup">複製</button>${sep}${alignBar()}`; }
    else mid = `<span style="color:var(--sub)">ブロックを選ぶと、位置と大きさをここで直せます</span>`;
  } else if (['direct', 'anchor', 'addpt', 'delpt'].includes(t)) mid = `<span class="modechip">点の編集</span><span style="color:var(--sub)">${b ? (S.nsel.size ? `${S.nsel.size}点を選択中` : '点か線をクリックして選ぶ') : 'ブロックを選んでください'}</span>${S.nsel.size ? `${sep}<button class="btn sm" id="nodeConv">角・曲線</button><button class="btn sm" id="nodeDel">点を消す</button><span style="color:var(--sub)">G・R・S で変形 ／ S→0→X で X をそろえる</span>` : ''}${b ? `${sep}<button class="btn sm" id="nodeAll">すべての点を選ぶ</button>` : ''}${sep}<span style="color:var(--sub)">Esc で選択にもどる</span>`;
  else if (['pen', 'lasso', ...SHAPES].includes(t)) {
    mid = `作るもの${seg('makeKind', [['fill', '面'], ['line', '線']], S.makeKind)}${S.makeKind === 'line' || t === 'pen' ? `<label title="0 は細い線（走り縫い）。0.8mm 以上にすると、その太さのサテンの線になります">線の太さ<input class="num" id="lineW" value="${S.lineW || 0}">mm</label>` : ''}${t === 'pen' ? `<span style="color:var(--sub)">${S.makeKind === 'fill' ? '最初の点をクリックで閉じると面、Enter で終えると線' : '線を引きます（最初の点で閉じると輪の線）'}</span>` : ''}${sep}`;
    if (t === 'lasso') mid += `<label>なめらかさ<input type="range" id="lassoSm" min="0" max="100" value="${S.lassoSmooth != null ? S.lassoSmooth : 40}"></label>`;
    if (t === 'rect') mid += `<label>角の丸み<input class="num" id="rectR" value="${S.rectRadius || 0}">mm</label>`;
    if (t === 'polygon') mid += `<label>辺の数<input class="num" id="polyN" value="${S.polySides || 6}"></label><span style="color:var(--sub)">ドラッグ中に ↑↓ でも変えられます</span>`;
    if (t === 'star') mid += `<label>角の数<input class="num" id="starN" value="${S.starPoints || 5}"></label><label>へこみ<input type="range" id="starIn" min="15" max="90" value="${Math.round((S.starInner || 0.45) * 100)}"></label>`;
    mid += sep + color;
  } else if (t === 'column') mid = `<label>幅<input class="num" id="colW" value="${S.colWidth}">mm</label>${sep}${color}`;
  else if (t === 'punch') { const pm = S.punchMode || 'line', n = S.draw && S.draw.punch ? S.draw.pts.length : 0;
    const hint = { line: '帯の左右を交互にクリック（1-2、3-4 … が縫い方向線）', curve: '帯の左右を交互にクリック。ふちが曲線になります', run: 'クリックした点を結んで走り縫い', feed: '縫わずに針を動かす道すじ（ここで糸を切ります）' }[pm];
    mid = `${seg('punchMode', [['line', '直線ブロック Z'], ['curve', '曲線ブロック X'], ['run', '走り V'], ['feed', '送り B']], pm)}${sep}<span style="color:var(--sub)">${n ? `${n}点 ／ ` : ''}${hint}</span>${n ? `<button class="btn sm primary" id="punchOk">確定 Enter</button>` : ''}${sep}${color}`; }
  else if (t === 'mirror') { const mk = S.mirrorKind || 'mirror';
    mid = `${seg('mirrorKind', [['mirror', 'ミラー（線対称）'], ['point', '点対称'], ['radial', '回転対称'], ['kaleido', '万華鏡']], mk)}${mk === 'mirror' ? seg('mirrorAng', [[90, '縦'], [0, '横']], S.mirrorAngle != null ? S.mirrorAngle : 90) : ''}${mk === 'radial' || mk === 'kaleido' ? `<label>数<input class="num" id="mirN" value="${S.mirrorN || (mk === 'radial' ? 6 : 3)}"></label>` : ''}${sep}<span style="color:var(--sub)">${S.sel.length ? `${S.sel.length}個を選択中：クリックで軸（中心）を置く${mk === 'mirror' ? '、ドラッグで向き' : ''}` : '対称にしたいブロックを選んでください'}</span>`; }
  else if (t === 'dir') mid = `${tg('15°ごとに吸い付く', 'dirSnap', S.dirSnap !== false)}${b && b.dirs ? `<button class="btn sm" id="dirClear">向き線を1本にもどす</button>` : ''}`;
  else if (t === 'pin') mid = `<button class="btn sm" id="pinAuto">選んだブロックを自動にもどす</button>`;
  else if (t === 'wand') { const o = wandOpts(), w = S.wand;
    mid = `<label>色の幅<input type="range" id="wTol" min="2" max="60" value="${o.tol}"><span class="val">${o.tol}</span></label>${tg('つながった所だけ', 'wContig', o.contig)}${tg('穴を埋める', 'wHoles', o.holes)}<label>細かい所を省く<input class="num" id="wDetail" value="${o.detail}">mm</label>${sep}`
      + (w && w.loops ? `<span style="display:inline-flex;align-items:center;gap:6px;color:var(--sub)"><i style="width:14px;height:14px;border-radius:3px;display:inline-block;background:rgb(${w.rgb.map(Math.round).join(',')})"></i>→ ${ES.threads.nearest(w.rgb).no}</span><button class="btn sm primary" id="wOk">面にする Enter</button><button class="btn sm" id="wLine">輪郭を線に</button><button class="btn sm" id="wNo">やめる</button>` : `<span style="color:var(--sub)">${P.underlay ? '下絵の色をクリック' : '先に下絵を読み込んでください'}</span>`); }
  else if (t === 'text') mid = `<span style="color:var(--sub)">クリックした所に文字を置きます。文字・フォント・大きさは右のパネルで変えます</span>${sep}${color}`;
  else if (t === 'hand' || t === 'zoom') mid = `<button class="btn sm" id="z100">100%</button><button class="btn sm" id="zAll">全体を表示</button><button class="btn sm" id="zSel">選んだものを表示</button>`;
  if (S.modal) mid = `<span class="modechip">${{ G: '移動', R: '回転', S: '拡大縮小' }[S.modal.type]}</span><span>${esc(S.modalLabel || '')}</span>`;
  if (S.measure) mid = S.measure.done ? `<span class="modechip">2点で合わせる</span><label>この2点の実際の長さ<input class="num" id="mLen" value="">mm</label><button class="btn sm primary" id="mOk">合わせる</button><button class="btn sm" id="mNo">やめる</button>` : `<span class="modechip">2点で合わせる</span><span style="color:var(--sub)">下絵の上で、長さの分かっている2点をクリック（${S.measure.pts.length}/2）</span><button class="btn sm" id="mNo">やめる</button>`;
  $('#ctx').innerHTML = `<span class="tname">${nm} <span style="color:var(--sub);font-weight:500">${key}</span></span>${sep}${mid}`;
  // つなぎ込み
  const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; };
  document.querySelectorAll('#makeKind button').forEach((x) => x.onclick = () => { S.makeKind = x.dataset.val; renderCtx(); });
  on('lineW', 'onchange', (e) => { let v = parseFloat(e.target.value); if (!isFinite(v) || v < 0) v = 0; if (v > 0 && v < 0.8) { v = 0.8; toast('サテンの線は 0.8mm からです（0 は細い線）'); } S.lineW = Math.min(12, v); e.target.value = S.lineW; });
  document.querySelectorAll('#punchMode button').forEach((x) => x.onclick = () => setPunchMode(x.dataset.val));
  on('punchOk', 'onclick', finishPunch);
  document.querySelectorAll('#mirrorKind button').forEach((x) => x.onclick = () => { S.mirrorKind = x.dataset.val; renderCtx(); });
  document.querySelectorAll('#mirrorAng button').forEach((x) => x.onclick = () => { S.mirrorAngle = +x.dataset.val; renderCtx(); });
  document.querySelectorAll('#shapeKind button').forEach((x) => x.onclick = () => { S.shapeKind = x.dataset.val; renderCtx(); });
  on('lassoSm', 'oninput', (e) => { S.lassoSmooth = +e.target.value; });
  on('colW', 'onchange', (e) => { const v = parseFloat(e.target.value); if (v > 0) S.colWidth = v; });
  on('ctxColor', 'onclick', (e) => { e.stopPropagation(); openThreads(e.currentTarget, (no) => { S.curColor = no; renderTools(); renderCtx(); }); });
  on('dirSnap', 'onchange', (e) => { S.dirSnap = e.target.checked; });
  on('dirClear', 'onclick', () => change('向き線を1本にもどす', () => { b.dirs = autoDir(b); b.dirsAuto = true; }));
  on('flowAuto', 'onclick', () => change('糸の向きを自動にもどす', () => { const a = shortAxisDeg(b); b.dirs = a != null ? autoDir(b, a) : autoDir(b); b.dirsAuto = true; }));
  on('pinAuto', 'onclick', () => { if (b) change('入口を自動にもどす', () => { b.start = 'auto'; b.pins = null; }); });
  on('z100', 'onclick', () => zoomTo(1)); on('zAll', 'onclick', fitView); on('zSel', 'onclick', zoomToSel);
  on('nodeDel', 'onclick', deleteNode); on('nodeConv', 'onclick', () => change('角と曲線の切り替え', () => S.nsel.forEach((kk) => { const q = toKey(kk); toggleSmooth(b.paths[q.pi], q.ni); })));
  on('nodeAll', 'onclick', selectAllNodes);
  on('mirN', 'onchange', (e) => { const v = parseInt(e.target.value, 10); if (v >= 2 && v <= 36) S.mirrorN = v; });
  on('rectR', 'onchange', (e) => { const v = parseFloat(e.target.value); S.rectRadius = v >= 0 ? v : 0; });
  on('polyN', 'onchange', (e) => { const v = parseInt(e.target.value, 10); if (v >= 3 && v <= 24) S.polySides = v; });
  on('starN', 'onchange', (e) => { const v = parseInt(e.target.value, 10); if (v >= 3 && v <= 24) S.starPoints = v; });
  on('starIn', 'oninput', (e) => { S.starInner = +e.target.value / 100; });
  on('mOk', 'onclick', () => applyMeasure(parseFloat($('#mLen').value)));
  on('mLen', 'onkeydown', (e) => { if (e.key === 'Enter' && !imeKey(e)) applyMeasure(parseFloat(e.target.value)); });
  on('mNo', 'onclick', () => { S.measure = null; L.draw.innerHTML = ''; renderCtx(); });
  on('ctxDup', 'onclick', dupSel); bindAlign($('#ctx'));
  on('wTol', 'oninput', (e) => { S.wandTol = +e.target.value; e.target.nextElementSibling.textContent = S.wandTol; clearTimeout(S.wT); S.wT = setTimeout(runWand, 120); });
  on('wContig', 'onchange', (e) => { S.wandContig = e.target.checked; runWand(); }); on('wHoles', 'onchange', (e) => { S.wandHoles = e.target.checked; runWand(); });
  on('wDetail', 'onchange', (e) => { const v = parseFloat(e.target.value); if (v >= 0) { S.wandDetail = v; runWand(); } });
  on('wOk', 'onclick', () => wandCommit(false)); on('wLine', 'onclick', () => wandCommit(true)); on('wNo', 'onclick', wandCancel);
  on('flipH', 'onclick', () => flipSel(true)); on('flipV', 'onclick', () => flipSel(false));
  ['cx', 'cy', 'cw', 'ch'].forEach((id) => on(id, 'onchange', (e) => setBox(id, parseFloat(e.target.value))));
}
// 位置・大きさの数値入力
function setBox(which, v) {
  if (!isFinite(v)) return; const bs = selBlocks(); const bb = G.bboxOf([].concat(...bs.map(blockPts)));
  if ((which === 'cw' || which === 'ch') && bs.some((b) => b.kind === 'text')) { const k = which === 'cw' ? v * MM / bb.w : v * MM / bb.h; change('文字の大きさ', () => bs.forEach((b) => { if (b.kind === 'text') { b.size *= k; textGeom(b); if (b.dirsAuto) b.dirs = textDirs(b); } })); return; }
  change('位置・大きさ', () => {
    let f;
    if (which === 'cx') f = ([x, y]) => [x + (v * MM - bb.x0), y];
    else if (which === 'cy') f = ([x, y]) => [x, y + (v * MM - bb.y0)];
    else if (which === 'cw' && bb.w > 0) { const k = v * MM / bb.w; f = ([x, y]) => [bb.x0 + (x - bb.x0) * k, y]; }
    else if (which === 'ch' && bb.h > 0) { const k = v * MM / bb.h; f = ([x, y]) => [x, bb.y0 + (y - bb.y0) * k]; }
    if (f) bs.forEach((b) => { b.paths.forEach((p) => G.transformPath(p, f)); if (b.dirs) b.dirs = b.dirs.map((g) => g.map(f)); if (b.pins) b.pins = b.pins.map(f); });
  });
}
function flipSel(h) {
  const bs = selBlocks(); if (!bs.length) return; if (bs.some((b) => b.kind === 'text')) { toast('文字は反転できません'); return; } const bb = G.bboxOf([].concat(...bs.map(blockPts))), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  const f = h ? ([x, y]) => [2 * cx - x, y] : ([x, y]) => [x, 2 * cy - y];
  change(h ? '左右反転' : '上下反転', () => bs.forEach((b) => { b.paths.forEach((p) => { G.transformPath(p, f); G.reversePath(p); }); if (b.dirs) b.dirs = b.dirs.map((g) => g.map(f)); if (b.pins) b.pins = b.pins.map(f); }));
}

// ---- 左：縫い順＝ブロック一覧（色ごとにまとめて表示） ----
function seqHTML() {
  if (!P.blocks.length) return `<div class="seq-empty">まだブロックがありません。<br>ペン（P）や投げ縄（Q）で下絵をなぞるか、「作る」メニューの「下絵からまるごと作る」を使うと、ここに並びます（上ほど手前）。</div>`;
  const sewing = S.ws === 3; let h = '<ul class="seq' + (sewing ? '' : ' layers') + '" id="seq">', prev = null, gi = 0;
  // 重なりは上ほど手前（Illustrator・After Effects と同じ）。P.blocks は奥から手前の順なので、逆にして並べる
  const B = sewing ? sewBlocks() : P.blocks.slice().reverse();
  B.forEach((b, i) => {
    if (sewing && (!prev || prev.c !== b.c)) { gi++; let sum = 0; for (let j = i; j < B.length && B[j].c === b.c; j++) sum += (perOf(B[j]) || {}).count || 0;
      const again = B.slice(0, i).some((x) => x.c === b.c);
      h += `<li class="grp"><span class="sw" style="background:${hexOf(b.c)}"></span><b>${gi}</b>${b.c} ${TH[b.c].nm}<span>${sum.toLocaleString()}針</span>${again ? '<span class="chg" title="同じ色の糸を2回以上かけ直すことになります">同じ色が2回目</span>' : ''}</li>`; }
    if (sewing && b.stopBefore && prev && prev.c === b.c) h += `<li class="grp stop"><span class="sw" style="background:${hexOf(b.c)}"></span>⏸ ここでミシンを止める</li>`;
    const gm = b.grp ? `<span class="gtag" style="--gc:${grpColor(b.grp)}" title="グループ（クリックでまとめて選ぶ。一覧からは1つずつ選べます）"></span>` : '';
    h += `<li class="blk${S.sel.includes(b.id) ? ' on' : ''}${b.vis ? '' : ' hide'}${b.locked ? ' locked' : ''}" draggable="true" data-b="${b.id}" title="${sewing ? 'ドラッグで縫う順を入れ替え' : 'ドラッグで重なり（レイヤー）を入れ替え'}">${gm}<span class="grip">⋮⋮</span><span class="no">${i + 1}</span>${sewing ? '' : `<span class="sw" style="background:${hexOf(b.c)};width:10px;height:10px"></span>`}<span class="nm">${b.stopBefore ? '<span class="stopmk" title="この前でミシンが止まります">⏸</span>' : ''}${esc(b.nm || '（名前なし）')}</span>${b.pin ? `<span class="pin">${b.pin === 'first' ? '先頭' : '最後'}</span>` : ''}<span class="kd">${b.fillOff ? '線だけ' : b.kind === 'stitch' ? '読み込み' : KIND[b.kind] + '・' + typeName(b)}${b.edge && b.edge.on ? '＋ふち' : ''}</span>${b.hidden ? '<span class="pin" style="background:var(--sub)" title="隠しています（縫い目には含まれます）。Alt+H で表示">隠</span>' : ''}<span class="lk" data-lock="${b.id}" title="${b.locked ? 'ロック中（クリックで外す）' : 'ロックする（キャンバスで選べなくする）'}">${b.locked ? '🔒' : '🔓'}</span><span class="eye" data-eye="${b.id}" title="縫う・縫わない">${b.vis ? '◉' : '○'}</span></li>`;
    prev = b;
  });
  return h + '</ul>';
}
const STRATS = [['color', '色優先', '重なり順を守ったまま、同じ色をまとめる'], ['depth', '奥から手前', '今の重なり順のまま'], ['short', '移動を短く', '次に一番近いものを縫う'], ['center', '中心から外へ', '生地のずれを外へ逃がす'], ['big', '大きい順', ''], ['top', '上から下', ''], ['left', '左から右', '']];
function bboxB(b) { const p = blockPts(b); return p.length ? G.bboxOf(p) : { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 }; }
function overlaps(a, b) { const A = bboxB(a), B = bboxB(b); return !(A.x1 < B.x0 || B.x1 < A.x0 || A.y1 < B.y0 || B.y1 < A.y0); }
// 自動で並べる（先頭固定・自動・最後固定の3段）。重なっている形どうしの前後は入れ替えない
function autoOrder(kind, src = sewBlocks()) {
  const first = src.filter((b) => b.pin === 'first'), last = src.filter((b) => b.pin === 'last'), rest = src.filter((b) => !b.pin);
  if (kind === 'depth') return [...first, ...rest, ...last];
  const out = [], pool = rest.slice(), ctr = (b) => { const x = bboxB(b); return [(x.x0 + x.x1) / 2, (x.y0 + x.y1) / 2]; };
  // 「見えている形のとおりに縫う」がオフなら、重なっている形はレイヤーの下から縫う（あとに縫ったものが上に乗るため）。オンなら自由に並べられる
  const lay = layerMap(), strict = P.hideUnder === false, ok = (b) => !strict || pool.every((x) => x === b || lay[x.id] > lay[b.id] || !overlaps(x, b));
  const endOf = (b) => (perOf(b) && perOf(b).end) || ctr(b), startOf = (b) => (perOf(b) && perOf(b).start) || ctr(b);
  while (pool.length) {
    const cand = pool.filter(ok), prev = out[out.length - 1] || first[first.length - 1]; let pick;
    if (kind === 'color' && prev) pick = cand.find((b) => b.c === prev.c);
    else if (kind === 'short' && prev) { const p = endOf(prev); pick = cand.slice().sort((x, y) => G.dist(p, startOf(x)) - G.dist(p, startOf(y)))[0]; }
    else if (kind === 'center') pick = cand.slice().sort((x, y) => Math.hypot(...ctr(x)) - Math.hypot(...ctr(y)))[0];
    else if (kind === 'big') pick = cand.slice().sort((x, y) => bboxB(y).w * bboxB(y).h - bboxB(x).w * bboxB(x).h)[0];
    else if (kind === 'top') pick = cand.slice().sort((x, y) => bboxB(x).y0 - bboxB(y).y0)[0];
    else if (kind === 'left') pick = cand.slice().sort((x, y) => bboxB(x).x0 - bboxB(y).x0)[0];
    if (!pick) pick = cand[0] || pool[0];
    pool.splice(pool.indexOf(pick), 1); out.push(pick);
  }
  return [...first, ...out, ...last];
}
function renderLeft() {
  const st = stats(); let top = '';
  if (S.ws === 3) {
    const rows = STRATS.map(([k, l]) => { const s = orderStats(autoOrder(k)); return `<tr data-strat="${k}" class="${S.strat === k ? 'on' : ''}"><td>${l}</td><td class="n">糸替え ${s.ch}</td><td class="n">移動 ${s.mv}mm</td></tr>`; }).join('');
    const open = S.stratOpen !== false;   // はじめは開いておく（閉じたらこの間は閉じたまま）
    top = `<section class="sec"><details id="stratBox" ${open ? 'open' : ''}><summary class="sec-h" style="cursor:pointer">自動で並べる <small>${S.strat ? (STRATS.find((x) => x[0] === S.strat) || [, ''])[1] : ''}</small>${qh('縫う順だけを並べ直します（重なり＝レイヤーは変わりません）。「先頭」「最後」に固定したブロックはそのまま。' + (P.hideUnder === false ? '「見えている形のとおりに縫う」がオフなので、重なっている形はレイヤーの下から縫います。' : '重なっている所は抜いて縫うので、レイヤーに関係なく並べられます。') + '行をクリックで並べ替え（⌘Z で戻せます）')}</summary>
      <div class="auto">
      <table class="cmp">${rows}</table></div>
      <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm" style="flex:1" id="pickBtn">クリックした順に並べる（Shift+O）</button></div>
      <div style="display:flex;gap:6px;margin-top:6px;align-items:center">${P.sewOrder ? '<button class="btn sm" style="flex:1" id="sewLink" title="縫う順をレイヤーの順（下から）にもどす">レイヤーの順で縫う</button>' : '<span style="color:var(--sub);font-size:12px">いまはレイヤーの順（下から）に縫います</span>'}</div></details></section>`;
  }
  const y = $('#left').scrollTop, tab = S.ws === 3 ? 'blocks' : (S.leftTab || 'blocks');
  const tabs = S.ws === 3 ? '' : `<div class="ltabs"><button data-ltab="blocks" class="${tab === 'blocks' ? 'on' : ''}">ブロック</button><button data-ltab="lib" class="${tab === 'lib' ? 'on' : ''}">ライブラリ</button></div>`;
  if (tab === 'lib') { $('#left').innerHTML = tabs + libraryHTML(); $('#left').scrollTop = y; bindLibrary(); bindLeftTabs(); return; }
  $('#left').innerHTML = `${tabs}${top}<section class="sec" style="padding:10px 6px;border-bottom:0"><div class="sec-h" style="padding:0 6px;margin-bottom:6px">${S.ws === 3 ? '縫う順' : '重なり'} <small>${P.blocks.length ? P.blocks.length + '個' : ''}${S.ws !== 3 && P.sewOrder ? '・縫う順は別' : ''}</small>${qh(S.ws === 3 ? '上から順に縫います（縫う順）。ドラッグで入れ替えます。重なりはデザイン・縫い方の画面の並び（レイヤー）で決まります' : '上にあるほど手前に重なります。ドラッグで入れ替えます。' + (P.sewOrder ? '縫う順は「縫い順」の画面で別に決めています' : '縫う順も、いまはこの並びです'))}</div>${seqHTML()}</section>`;
  $('#left').scrollTop = y; bindLeft(); bindLeftTabs();
}
function bindLeftTabs() { document.querySelectorAll('[data-ltab]').forEach((b) => b.onclick = () => { S.leftTab = b.dataset.ltab; renderLeft(); }); }
// グループごとの目印の色
function grpColor(g) { let h = 0; for (const ch of g) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h},65%,58%)`; }
function bindLeft() {
  const left = $('#left');
  left.querySelectorAll('li.blk').forEach((li) => {
    li.onclick = (e) => {
      if (e.target.dataset.eye) { const x = byId(e.target.dataset.eye); change(x.vis ? '非表示' : '表示', () => { x.vis = !x.vis; }); return; }
      if (e.target.dataset.lock) { const x = byId(e.target.dataset.lock); change(x.locked ? 'ロックを外す' : 'ロック', () => { x.locked = !x.locked; if (x.locked) S.sel = S.sel.filter((id) => id !== x.id); }); return; }
      if (S.pick) { pickAdd(li.dataset.b); return; } selectBlock(li.dataset.b, e.shiftKey, true);
    };
    li.ondblclick = () => { selectBlock(li.dataset.b); zoomToSel(); };
    li.oncontextmenu = (e) => { e.preventDefault(); if (!S.sel.includes(li.dataset.b)) selectBlock(li.dataset.b); openCtxMenu(e.clientX, e.clientY); };
    li.onmouseenter = () => { S.hover = li.dataset.b; if (S.ws === 3) renderOverlay(); };
    li.onmouseleave = () => { S.hover = null; if (S.ws === 3) renderOverlay(); };
    li.ondragstart = (e) => { S.dragId = li.dataset.b; li.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', li.dataset.b); };
    li.ondragend = () => li.classList.remove('drag');
    // 行の上半分に落とすとその前、下半分なら後ろに入る
    const after = (e) => { const r = li.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
    li.ondragover = (e) => { e.preventDefault(); left.querySelectorAll('.dropto,.dropafter').forEach((x) => x.classList.remove('dropto', 'dropafter')); li.classList.add(after(e) ? 'dropafter' : 'dropto'); };
    li.ondragleave = () => li.classList.remove('dropto', 'dropafter');
    li.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); const from = byId(S.dragId), to = byId(li.dataset.b), af = after(e); left.querySelectorAll('.dropto,.dropafter').forEach((x) => x.classList.remove('dropto', 'dropafter')); if (!from || from === to) return;
      // 選んでいるものをまとめて動かす（つかんだものが選択に入っていれば）
      const moving = S.sel.includes(from.id) ? P.blocks.filter((x) => S.sel.includes(x.id)) : [from]; if (moving.includes(to)) return;
      if (S.ws === 3) change('縫う順の入れ替え', () => { let a = sewBlocks().filter((x) => !moving.includes(x)); const i = a.indexOf(to) + (af ? 1 : 0); a.splice(i, 0, ...moving); P.sewOrder = a.map((x) => x.id); S.strat = null; });
      // 一覧は上ほど手前（P.blocks の逆順）なので、見た目で下（後ろ）に落とすと奥へ。複数のときも見た目の並びのまま入れる
      else change('重なりの入れ替え', () => { P.blocks = P.blocks.filter((x) => !moving.includes(x)); const i = P.blocks.indexOf(to) + (af ? 0 : 1); P.blocks.splice(i, 0, ...moving); S.strat = null; }); };
  });
  left.querySelectorAll('tr[data-strat]').forEach((tr) => tr.onclick = () => applyStrat(tr.dataset.strat, true));
  const pb = $('#pickBtn'); if (pb) pb.onclick = startPick;
  const am = $('#autoMini'); if (am) am.onclick = () => applyStrat('color', true);
  const sb = $('#stratBox'); if (sb) sb.ontoggle = () => { S.stratOpen = sb.open; };
  const sl = $('#sewLink'); if (sl) sl.onclick = () => change('レイヤーの順で縫う', () => { P.sewOrder = null; S.strat = null; });
}
function applyStrat(k, showPanel) {
  const next = autoOrder(k);
  change('自動で並べる', () => { P.sewOrder = next.map((b) => b.id); S.strat = k; });
  if (showPanel) showAdjust(k);
}
// 直前の操作をあとから変え直すパネル
function showAdjust(k) {
  const a = $('#adjust'); a.classList.remove('hidden');
  a.innerHTML = `<div class="h"><span>自動で並べた</span><button id="adjX">×</button></div>
    <label>並べ方<select class="sel" id="adjSel">${STRATS.map(([v, l]) => `<option value="${v}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div style="color:var(--sub);font-size:11.5px">直前の操作をここで変え直せます。別の操作をすると消えます。</div>`;
  $('#adjSel').onchange = (e) => { const u = undoStack.pop(); if (u) { const d = JSON.parse(u.data); P.sewOrder = d.sewOrder || null; } ES.stitch.clearCache(); recompute(); applyStrat(e.target.value, false); };
  $('#adjX').onclick = hideAdjust;
}
function hideAdjust() { const a = $('#adjust'); if (a) a.classList.add('hidden'); }

// ---- 右：選んでいるものに応じて中身が変わる ----
// 生地の色の候補（下絵を消したときの背景）
const FAB_COLORS = [['#f3efe6', '生成り'], ['#ffffff', '白'], ['#1c1c1e', '黒'], ['#1f2a44', '紺'], ['#9a9a9a', 'グレー'], ['#b3262e', '赤'], ['#4a6fa5', 'デニム'], ['#e8d9b5', 'ベージュ']];
// 「密度が高すぎます」と出す間隔（v0.21）。面・帯は行（糸と糸）の間隔なので 0.15mm 未満（ブラザー系の配布データの下位1割が 0.14mm）。
// 柱と文字のサテンは同じ側の針と針の間なので、柱 0.15mm・文字 0.25mm 未満（前と同じ）
// 間隔の欄の下に出す「糸と糸の間」（v0.22）。柱と文字のサテンの「間隔」は同じ側の針と針の間なので、糸と糸の間はその半分。
// 面・帯・タタミの柱・輪郭などは、間隔がそのまま糸と糸の間。ジグザグ（柱）は粗い飾りなので出さない
function threadGap(k, t, d) {
  if (!(d > 0) || t === 'zigzag') return '';
  const g = (k === 'column' || k === 'text') && t === 'satin' ? d / 2 : d;
  // 表記は刺しゅうPRO と同じ「本/mm」（糸と直角に 1mm 進む間に並ぶ糸の本数。面積あたりではない）。v0.22.1
  return `${(1 / g).toFixed(1).replace(/\.0$/, '')}本/mm（糸間 ${(+g.toFixed(3)).toString()}mm）`;
}
const densMin = (k, t) => (k === 'column' ? 0.15 : k === 'text' && t !== 'tatami' ? 0.25 : 0.15);
const DEFV = { overlap: false, sewUnder: false, stagger: '1/4', pull: 0, ul: 'auto', tieIn: true, tieOut: true, trim: 'auto', start: 'auto', maxLen: 7, minLen: 0.3 };
function numF(lab, k, v, min, max, step, u, hint) {
  const mixed = v === undefined;
  // − 値 ＋（押し続けると連続で増減。Shift で 10 目盛り）。欄の中では ↑↓ でも増減。スライダーはおおまかに動かす用
  return `<div class="f"><label data-scrub="${k}" data-step="${step}" data-min="${min}" data-max="${max}" title="左右にドラッグで増減（Shiftで細かく）">${lab}</label><div class="ctl">
    <span class="stp"><button class="sb" data-stp="${k}" data-d="-1" tabindex="-1" title="減らす（Shift で 10 目盛り）">−</button><input class="num${mixed ? ' mixed' : ''}" value="${mixed ? '混在' : v}" data-k="${k}" title="↑↓ で増減（Shift で 10 目盛り）"><button class="sb" data-stp="${k}" data-d="1" tabindex="-1" title="増やす（Shift で 10 目盛り）">＋</button></span><span class="u">${u}</span>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${mixed ? min : v}" data-k="${k}"></div></div>${hint ? `<div class="hint">${hint}</div>` : ''}`;
}
// オン・オフ：スイッチと文を1行に（行のどこを押しても切り替わる。ラベルの列に入れると長い文が折り返して崩れるため）
const togF = (lab, k, v) => `<label class="f ftog"><span class="tog"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}><span></span></span><span class="tgl">${lab}</span></label>`;
// 選択肢が多いもの（4つ以上）は選ぶ欄に（ボタンが2段に折り返して崩れるため）
const selF = (lab, k, opts, v) => `<div class="f"><label class="nodrag">${lab}</label><div class="ctl"><select class="sel" data-k="${k}">${opts.map(([val, l]) => `<option value="${val}" ${String(v) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>`;
const segF = (lab, k, opts, v) => `<div class="f"><label class="nodrag">${lab}</label><div class="ctl"><span class="seg" data-k="${k}">${opts.map(([val, l]) => `<button data-val="${val}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</span></div></div>`;
const swBtn = (c, mixed) => `<button class="sw-btn" id="thBtn">${mixed ? '<i style="background:conic-gradient(#fe9e32 0 33%,#66ba49 0 66%,#0e1f7c 0)"></i><span>混在（選ぶと全部に反映）</span>' : `<i style="background:${hexOf(c)}"></i><span>${c}　${TH[c].nm}</span>`}▾</button>`;
// カードの名前の折り返し位置（言葉の途中で切れないように）
const CARD_NM = { longshort: 'ロング＆<wbr>ショート', fishbone: 'フィッシュ<wbr>ボーン', contour: '輪郭に<wbr>沿う', estitch: 'E<wbr>ステッチ' };
function miniSVG(t) {
  let d = '';
  if (t === 'tatami') { for (let y = 4; y < 34; y += 4) { const o = (y / 4 % 4) * 3.5; for (let x = -o; x < 56; x += 14) d += `M${x + 2},${y}h11`; } }
  else if (t === 'satin') { for (let x = -10; x < 70; x += 3.2) d += `M${x},2L${x - 12},34`; }
  else if (t === 'contour') { for (let k = 0; k < 5; k++) d += `M${5 + k * 5},${3 + k * 3}h${46 - k * 10}v${28 - k * 6}h${-(46 - k * 10)}Z`; }
  else if (t === 'radial') { for (let a = 0; a < 360; a += 15) { const r = a * Math.PI / 180; d += `M28,17L${28 + Math.cos(r) * 32},${17 + Math.sin(r) * 32}`; } }
  else if (t === 'spiral') { d = 'M28,17'; for (let i = 0; i < 70; i++) { const a = i * 0.42, r = 1 + i * 0.33; d += `L${28 + Math.cos(a) * r * 1.5},${17 + Math.sin(a) * r}`; } }
  else if (t === 'motif' || t === 'motifline') { for (let y = 6; y < 36; y += 10) for (let x = ((y - 6) / 10 % 2) * 7; x < 60; x += 14) d += `M${x},${y - 4}l5,4-5,4-5-4z`; }
  else if (t === 'circles') { for (let r = 3; r < 40; r += 4) d += `M${28 + r},17a${r},${r} 0 1,0 0,0.01`; }
  else if (t === 'zigzagf') { for (let y = 2; y < 40; y += 5) { d += `M-2,${y}`; for (let x = 0; x < 60; x += 8) d += `L${x + 4},${y + 3}L${x + 8},${y}`; } }
  else if (t === 'hatch') { for (let k = -40; k < 60; k += 7) d += `M${k},0L${k + 34},34M${k + 34},0L${k},34`; }
  else if (t === 'cross') { for (let y = 3; y < 34; y += 7) for (let x = 3; x < 56; x += 7) if ((x * 3 + y * 5) % 4) d += `M${x},${y}l5,5m0,-5l-5,5`; }
  else if (t === 'stipple') { d = 'M5,5'; let s = 3; for (let i = 0; i < 40; i++) { s = (s * 37) % 101; d += `L${4 + (s % 48)},${4 + ((s * 7) % 26)}`; } }
  else if (t === 'stem') { for (let y = 5; y < 34; y += 6) for (let x = -6 + (y % 4); x < 60; x += 5) d += `M${x},${y + 1.6}L${x + 9},${y - 1.6}`; }
  else if (t === 'longshort') { for (let x = 1; x < 56; x += 2.4) { const k = Math.round(x / 2.4) % 2, a = k ? 9 : 14, b = k ? 22 : 27; d += `M${x},1V${a - 1}M${x},${a + 1}V${b - 1}M${x},${b + 1}V33`; } }
  else if (t === 'fishbone') { for (let y = -4; y < 40; y += 3) d += `M6,${y + 8}L31,${y}M50,${y + 8}L25,${y}`; d += 'M28,0V34'; }
  else if (t === 'flame') { const w = (x) => { const q = (x / 14) % 1; return (q < 0.5 ? q : 1 - q) * 14; }; for (let x = 1; x < 56; x += 2.2) { const o = w(x); d += `M${x},${o - 8}V${o + 2}M${x},${o + 4}V${o + 14}M${x},${o + 16}V${o + 26}M${x},${o + 28}V${o + 38}`; } }
  else if (t === 'basket') { for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { const x0 = i * 12, y0 = j * 12; if ((i + j) % 2) for (let k = 1.5; k < 12; k += 2.5) d += `M${x0 + k},${y0 + 1}v10`; else for (let k = 1.5; k < 12; k += 2.5) d += `M${x0 + 1},${y0 + k}h10`; } }
  else if (t === 'program') { for (let y = 2; y < 34; y += 3) { const q = Math.abs(((y % 16) + 16) % 16 - 8) * 0.9, cuts = []; for (let x = -16; x < 76; x += 16) cuts.push(x - q, x + q); cuts.sort((a, b) => a - b); for (let i = 1; i < cuts.length; i++) if (cuts[i] - cuts[i - 1] > 1.6) d += `M${cuts[i - 1] + 0.8},${y}H${cuts[i] - 0.8}`; } }
  else if (t === 'straight') d = 'M3,28L18,6M18,6L32,24M32,24L52,8';
  else if (t === 'outlinef') { for (let y = 5; y < 34; y += 6) for (let x = -6 + (y % 4); x < 60; x += 5) d += `M${x},${y - 1.6}L${x + 9},${y + 1.6}`; }
  else if (t === 'backf') { for (let y = 4; y < 34; y += 5) for (let x = 1 + (y % 3); x < 56; x += 7) d += `M${x},${y}h6`; }
  else if (t === 'stemline' || t === 'outline') { const s = t === 'stemline' ? -1 : 1; for (let x = -4; x < 58; x += 6) d += `M${x},${17 - s * 2.5}L${x + 10},${17 + s * 2.5}`; }
  else if (t === 'chain') { for (let x = 2; x < 54; x += 10) d += `M${x},17C${x + 2},10 ${x + 8},10 ${x + 10},17C${x + 8},24 ${x + 2},24 ${x},17`; }
  else if (t === 'run' || t === 'triple') d = 'M3,17h9M15,17h9M27,17h9M39,17h9M51,17h3';
  else if (t === 'zigzag') { d = 'M2,8'; for (let x = 2; x < 56; x += 7) d += `L${x + 3.5},${(x / 7 | 0) % 2 ? 8 : 27}`; }
  else if (t === 'estitch') { d = 'M2,26h52'; for (let x = 4; x < 56; x += 8) d += `M${x},26v-16`; }
  return `<svg viewBox="0 0 56 34"><rect width="56" height="34" rx="4" fill="var(--panel)"/><clipPath id="mc-${t}"><rect width="56" height="34" rx="4"/></clipPath><path d="${d}" clip-path="url(#mc-${t})" fill="none" stroke="currentColor" stroke-width="${t === 'triple' ? 3.6 : t === 'program' ? 1.1 : 1.4}" stroke-linecap="round"/></svg>`;
}
const recommend = (b) => { if (b.kind !== 'fill' || b.type === 'motif') return null; const bb = bboxB(b); return Math.min(bb.w, bb.h) / MM < 8 ? 'satin' : 'tatami'; };
function autoUl(b) {
  if (b.kind === 'fill') return 'タタミ下縫い（本縫いと直角）';
  if (b.kind === 'text') return 'ふちを走る';
  const w = b.width; if (w < 2) return 'なし（幅2mm未満）'; if (w < 4) return `中心を走る（幅${fx(w)}mm）`; return `ふち＋ジグザグ（幅${fx(w)}mm）`;
}
// 見出しの「?」：長い説明はここに入れて、パネルを短く保つ
const qh = (t) => `<span class="qhelp" title="${esc(t)}">?</span>`;
function panelDoc() {
  const used = [...new Set(P.blocks.map((x) => x.c))], fab = FABRICS[P.fabric] || FABRICS.cotton, st = stats(), u = P.underlay;
  const all = [].concat(...P.blocks.map(blockPts)), bb = all.length ? G.bboxOf(all) : null, h = hoopOf();
  const fits = !bb || (bb.x0 >= -h.w * 5 && bb.x1 <= h.w * 5 && bb.y0 >= -h.h * 5 && bb.y1 <= h.h * 5);
  return `<section class="sec"><div class="sec-h">作品の設定 <small>何も選んでいないとき</small>${qh('生地を選ぶと、これから作るブロックの行の間隔に使われます。引き補正は 0mm で始まります。「全部のブロックに使う」を押すと、今あるブロックの行の間隔と引き補正をこの生地のめやすにそろえます')}</div>
    <div class="f"><label class="nodrag">デザイン名</label><input class="txt" id="dName" value="${esc(P.name)}" maxlength="16"></div>
    <div class="f"><label class="nodrag">刺繍枠</label><div class="ctl"><select class="sel" id="hoopSel">${Object.entries(HOOPS).map(([k, x]) => `<option value="${k}" ${k === P.hoop ? 'selected' : ''}>${x.nm}</option>`).join('')}</select></div></div>
    <p class="note" style="margin:-4px 0 9px">${bb ? `形の大きさ ${fx(bb.w / MM)} × ${fx(bb.h / MM)}mm（ふちのサテンの幅は含まない）。` : ''}${fits ? '枠に収まっています。' : '<span style="color:var(--warn)">枠からはみ出しています。</span>'}</p>
    <div class="f"><label class="nodrag" title="下絵を消したときに見える、生地の色です（表示だけ。縫い目には関係しません）">生地の色</label><div class="ctl"><input type="color" id="fabCol2" value="${P.fabColor || '#f3efe6'}" style="width:36px;height:28px;border:0;background:none;padding:0"><span class="fabsw">${FAB_COLORS.map(([c, n]) => `<button style="background:${c}" data-fabc="${c}" title="${n}"></button>`).join('')}</span></div></div>
    <div class="f"><label class="nodrag">生地</label><select class="sel" id="fabSel">${Object.entries(FABRICS).map(([k, f]) => `<option value="${k}" ${k === P.fabric ? 'selected' : ''}>${f.nm}</option>`).join('')}</select></div>
    <div class="hint" style="margin-left:0">行の間隔 ${fab.density.toFixed(2)}mm・引き補正のめやす ${fab.pull.toFixed(2)}mm・下縫い ${fab.ul}</div>
    <div style="display:flex;gap:6px"><button class="btn sm" style="flex:1" id="fabAll" title="今あるブロックの行の間隔と引き補正を、この生地のめやすにそろえます">全部のブロックに使う</button></div></section>
  <section class="sec"><div class="sec-h">下絵 <small>${u ? esc(u.name || '') : 'なし'}</small>${qh('下絵の画像（PNG・JPG・SVG）を読み込むと、なぞってブロックを作れます。画面にドロップしても読み込めます。大きさの数値は計算式も入れられます（例：120*0.9）。縦横の比はそのまま保ちます。固定を外すと選択ツール（V）で動かせます（Alt で中心から、G・S も使えます）')}<span class="r" style="margin-left:6px"><button class="btn sm" id="ulLoad">${u ? '差し替え' : '読み込む'}</button>${u ? '<button class="btn sm" id="ulDel">外す</button>' : ''}</span></div>
    ${u ? `${numF('濃さ', 'ulOpacity', Math.round(u.opacity * 100), 0, 100, 1, '%')}
      <div class="f"><label class="nodrag">大きさ</label><div class="ctl">W<input class="num" id="ulW" value="${fx(u.w / MM)}">×H<input class="num" id="ulH" value="${fx(u.h / MM)}"><span class="u">mm</span></div></div>
      <div class="f"><label class="nodrag">中心の位置</label><div class="ctl">X<input class="num" id="ulX" value="${fx((u.x + u.w / 2) / MM)}">Y<input class="num" id="ulY" value="${fx((u.y + u.h / 2) / MM)}"><span class="u">mm</span></div></div>
      ${togF('下絵を固定', 'ulLock', u.locked !== false)}
      <div class="hint" style="margin-left:0">固定を外すと、下絵をドラッグで動かしたり、四隅で大きさを変えたりできます</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" style="flex:1" id="ulMeasure" title="下絵の2点をクリックして、その間の実際の長さを入れると、その長さに合わせて大きさを直します">2点で長さを合わせる</button><button class="btn sm" style="flex:1" id="ulFit">枠に合わせる</button><button class="btn sm" style="flex:1" id="ulCenter">中央に置く</button></div>
      <button class="btn sm wide" style="margin-top:6px" id="ulAuto" title="下絵の色を分けて、色ごとのブロックを自動で作る">下絵からまるごと作る（オートパンチ）…</button>` : '<p class="note">画像を読み込むと、なぞってブロックを作れます。</p>'}</section>
  <section class="sec"><div class="sec-h">重なり${qh('「見えている形のとおりに縫う」がオンのとき、重なった下の面は、上の面・文字・帯・サテン（幅 2mm 以上）に隠れる所を縫いません（走り縫いの線の下は縫います）。針数が減り、生地が硬くなりにくくなります。境目の重ねは、糸に引かれて境目にすき間ができないよう下も縫う幅です。マイナスにすると、上の形のまわりに同じ幅のすき間を空けます')}</div>
    ${togF('見えている形のとおりに縫う', 'hideUnder', P.hideUnder !== false)}
    ${togF('縫わない面（ふちだけの面・閉じた線）でも下を隠す', 'ghostCover', P.ghostCover !== false)}
    ${P.hideUnder !== false ? numF('境目の重ね', 'underMargin', P.underMargin != null ? P.underMargin : 0.5, -3, 2, 0.1, 'mm', (P.underMargin || 0) < 0 ? `上の形のまわりに ${Math.abs(P.underMargin)}mm のすき間を空けて、下の面を縫います（どの境目も同じ幅）` : '0.3〜1mm が目安です。マイナスにするとすき間を空けます') : ''}</section>
  <section class="sec"><div class="sec-h">面の縫い方${qh('これから作る面にだけ効きます（いまある面の縫い方は変わりません）。ふつうはサテン（フリ縫い）で縫うほうがきれいなので、幅が上限以下の細い面は、はじめからサテン（形に沿う）で作ります。上限を超える面はタタミです。右のパネルの縫い方のカードで自分で選んだときは、その選択のままです')}</div>
    ${togF('細い面はサテンで作る', 'autoSatin', P.autoSatin !== false)}
    ${P.autoSatin !== false ? numF('サテンにする幅の上限', 'autoSatinW', P.autoSatinW > 0 ? P.autoSatinW : 9, 5, 12, 0.5, 'mm', '形のいちばん太い所の幅です。7mm を超えるサテンは、長い針を分けずに1針で渡します') : ''}</section>
  <section class="sec"><div class="sec-h">対称 <small>${(P.syms || []).length}個</small>${qh('ここで選んだ対称は、これからペンや図形で作る形に最初からつきます。描いている間も写しが見えます。あとからブロックごとに変えたり外したりできます')}</div>
    <div class="f"><label class="nodrag">これから作る形に</label><select class="sel" id="symAuto"><option value="">使わない</option>${(P.syms || []).map((s) => `<option value="${s.id}" ${P.symAuto === s.id ? 'selected' : ''}>${esc(symName(s))}</option>`).join('')}<option value="new-v">＋ 枠の中心に縦ミラーを作って使う</option><option value="new-p">＋ 枠の中心に点対称を作って使う</option><option value="new-r">＋ 枠の中心に回転対称（6）を作って使う</option></select></div>
    ${(P.syms || []).length ? `<div class="dirs">${P.syms.map((s) => `<div><i style="background:#b48cff"></i><span>${esc(symName(s))}　<small style="color:var(--sub)">${P.blocks.filter((b) => b.sym === s.id).length}個のブロック</small></span><button class="btn sm" data-opensym="${s.id}">設定</button></div>`).join('')}</div>` : ''}</section>
  <section class="sec"><div class="sec-h">ガイド <small>${(P.guides || []).length}本</small>${qh('上と左の定規からドラッグしても引けます。ガイドをクリックで選ぶと、角度を変えたり、ミラーをつけたりできます。⌘; で表示・非表示、⌥⌘; でロック。点や形はガイドと対称の軸に吸い付きます（Ctrl を押している間は吸い付かない）')}<span class="r" style="margin-left:6px"><button class="btn sm" id="gAddV">縦</button><button class="btn sm" id="gAddH">横</button></span></div>
    ${togF('吸い付き', 'snapOn', S.snap !== false)}</section>
  <section class="sec"><div class="sec-h">使っている糸 <small>${used.length}色・糸替え ${st.ch}回</small></div>
    <div class="chips">${used.map((c) => `<span class="chip" style="background:${hexOf(c)}" title="${c} ${TH[c].nm}" data-same="${c}"></span>`).join('')}</div>
    <p class="note">${used.length ? '色をクリックすると、その色のブロックをまとめて選べます。' : 'まだ糸を使っていません。'}</p></section>`;
}
// 読み込んだ縫い目（PES）：形や縫い方は持たないので、色・止める所・配置だけ
function panelStitch(b) {
  const p = perOf(b), scl = Math.round((b.scl || 1) * 100);
  return `<section class="sec"><div class="sec-h"><input class="txt" value="${esc(b.nm)}" style="font-weight:700" id="nmIn"></div>
      <div class="f"><label class="nodrag">種類</label><div class="ctl"><span style="color:var(--sub)">読み込んだ縫い目 ${p ? p.count.toLocaleString() + '針' : ''}</span></div></div>
      <div class="f"><label class="nodrag">糸の色</label>${swBtn(b.c)}</div>
      <div class="f"><label class="nodrag">大きさ</label><div class="ctl"><span${scl < 90 || scl > 110 ? ' style="color:var(--warn)"' : ''}>${scl}%</span></div></div>
      <p class="note">PES から読み込んだ針の並びです。形や縫い方は変えられませんが、色・縫い順・位置を変えられます。大きさは 90〜110% までにしてください（それより大きく・小さくすると、針の間隔が変わって縫い上がりが悪くなります）。</p>
      ${togF('この前でミシンを止める', 'stopBefore', b.stopBefore)}</section>
    <section class="sec"><div class="sec-h">配置</div>${alignBar()}</section>
    <section class="sec" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;border-bottom:0"><button class="btn sm" id="mkPatch">ワッペンにする…</button></section>`;
}
// 面と線（ふち）：1つの形に面とふちの両方
function edgeSection(b) {
  const e = edgeOf(b), pe = perEdge(b), ec = e.c || b.c;
  let h = `<section class="sec" id="edgeSec"><div class="sec-h">ふち（線） <small>${e.on && pe ? pe.count.toLocaleString() + '針' : ''}</small></div>${togF('ふちも縫う', 'edgeOn', e.on)}`;
  if (e.on) h += selF('縫い方', 'edgeType', [['satin', 'サテン'], ['run', '走り縫い'], ['triple', '3重縫い'], ['estitch', 'Eステッチ']], e.type)
    + (e.type === 'satin' || e.type === 'estitch' ? numF(e.type === 'satin' ? '幅' : 'とげの長さ', 'edgeW', e.width, 0.8, 8, 0.1, 'mm') : '')
    + (e.type === 'satin' ? numF('間隔', 'edgeDens', e.dAuto === false ? e.density : ES.stitch.autoColDensity(e.width || 2.5), 0.1, 1.5, 0.01, 'mm', e.dAuto === false ? '' : '幅に合わせた自動の間隔です。動かすとその値に固定します')
      : numF(e.type === 'estitch' ? 'とげの間隔' : '針目の長さ', 'edgeLen', e.len || 2.5, 1, 7, 0.1, 'mm', e.type === 'run' && (e.len || 2.5) > 3 ? '曲線の多い形は、針目を短くするとふちがなめらかになります' : ''))
    + `<div class="f"><label class="nodrag">糸の色</label><button class="sw-btn" id="edgeCol"><i style="background:${hexOf(ec)}"></i><span>${ec}　${TH[ec].nm}${e.c ? '' : '（面と同じ）'}</span>▾</button></div>`
    + (e.c ? `<div style="text-align:right"><button class="linkish" id="edgeColSame" style="display:inline;width:auto">面と同じ色にもどす</button></div>` : '')
    + selF('縫う順', 'edgeOrder', [['after', '面のすぐあと'], ['last', '最後にまとめて']], e.order)
    + selF('ふちの形', 'edgeShape', [['own', 'このブロックの形'], ['visible', '見えている形']], e.shape || 'own')
    + `<div class="hint" style="margin-left:0">${(e.shape || 'own') === 'visible' ? '上のブロックに隠れた残りの、見えている形のまわりを縫います（ほかのブロックとの境目も縫います）' : 'このブロックの形のまわりを縫います。上のブロックに隠れる所は縫いません'}</div>`
    + selF('近くのふち', 'edgeNear', [['hide', '縫わない'], ['keep', '近くも縫う'], ['all', '全部縫う']], e.near || 'hide')
    + `<div class="hint" style="margin-left:0">${{ hide: '上のブロックに隠れる所（境目の重ねの幅も含む）は縫いません', keep: '上のブロックに重なって隠れる所だけ縫いません。接している所・すき間を空けた所のふちも縫います', all: '上のブロックに隠れる所も縫います（縫う順を「最後にまとめて」にすると、上に出ます）' }[e.near || 'hide']}</div>`;
  if (e.on) h += togF('面を縫う', 'fillOn', !b.fillOff) + `<div class="hint" style="margin-left:0">${b.fillOff ? '面は縫わず、ふちだけ縫います' : '切ると、中は縫わずにふちだけ縫います'}</div>`
    + (b.fillOff ? selF('縫わない面', 'ghost', [['', `作品の設定に合わせる（${P.ghostCover !== false ? '下を隠す' : '隠さない'}）`], ['on', '下を隠す'], ['off', '隠さない']], b.ghost || '') + `<div class="hint" style="margin-left:0">「下を隠す」：縫わない面の下にあるブロック（ふちも）を縫いません。見えない塗りで上から隠すのと同じです</div>` : '');
  return h + '</section>';
}
function panelBlock(b) {
  if (b.kind === 'stitch') return panelStitch(b);
  const t = b.type, k = b.kind, rec = recommend(b), T = TYPES[k] || TYPES.fill;
  const card = ([v, l, ready]) => `<div class="tcard${v === t ? ' on' : ''}${ready === false ? ' soon' : ''}" data-type="${v}" ${ready === false ? 'title="準備中"' : ''}>${rec === v ? '<span class="rec">おすすめ</span>' : ''}${miniSVG(v)}<span class="tcl">${CARD_NM[v] || l}</span>${ready === false ? '<small>準備中</small>' : ''}</div>`;
  const p = perOf(b);
  let lv1 = '';
  // 文字は、いちばん触る「文字・フォント・大きさ」を上の段（糸の色の下）に出す
  let txt = '';
  if (k === 'text') txt += `<div class="f"><label class="nodrag">文字</label><textarea class="txt" id="txIn" rows="2" style="resize:vertical">${esc(b.text)}</textarea></div>
    <div class="f"><label class="nodrag">フォント</label><select class="sel" id="txFont">${[...new Set([b.font, ...fonts()])].map((f) => `<option ${f === b.font ? 'selected' : ''} style="font-family:${esc(ES.raster.quoteFont(f))}">${esc(f)}</option>`).join('')}</select></div>`
    + numF('大きさ', 'tsize', b.size, 3, 80, 0.5, 'mm', b.size < 6.2 ? '小さい文字です（小文字を含むなら 6.2mm 以上、大文字だけなら 5mm 以上がおすすめ）' : '')
    + numF('字間', 'tspacing', b.spacing, -2, 10, 0.1, 'mm') + togF('太字', 'tbold', b.bold)
    + segF('並べ方', 'tarc', [['none', 'まっすぐ'], ['top', '円の上'], ['bottom', '円の下']], b.arc || 'none')
    + (b.arc === 'top' || b.arc === 'bottom' ? numF('円の半径', 'tradius', b.radius || 30, 5, 200, 0.5, 'mm', '円の上：左から右へ外向きに並ぶ。円の下：左から右へ内向き（ワッペンの下側の文字）。字間で詰め具合を変えられます')
      + `<div class="f"><label class="nodrag">円の中心</label><div class="ctl">X<input class="num" id="tcx" value="${fx(b.x / MM)}">Y<input class="num" id="tcy" value="${fx((b.arc === 'top' ? b.y + (b.radius || 30) * MM : b.y - (b.radius || 30) * MM) / MM)}"><span class="u">mm</span></div></div><div class="hint">円の図形と同じ中心にすると、円に沿って並びます（枠の中心は 0, 0）。半径を変えても中心は動きません</div>`
      : togF('縦書き', 'tvert', b.vertical) + (b.vertical || /\n/.test(b.text) ? numF('行間', 'tline', b.lineHeight || 1.25, 0.8, 3, 0.05, '倍') : ''));
  if (k === 'column') lv1 += numF('幅', 'width', b.width, 0.8, 12, 0.1, 'mm', b.width > 10 ? '10mmを超えるサテンは浮きやすいので、面（タタミ）にするのがおすすめです' : b.width > 7 ? '7mmを超えるので自動で分割サテンになります' : b.width < 1 ? '1mm未満は細すぎて埋もれることがあります' : '');
  // 閉じた線：中の見えない面で下を隠すか（ふちだけの面と同じ設定）
  if (k === 'line' && isClosedLine(b)) lv1 += selF('線の中', 'ghost', [['', `作品の設定に合わせる（${P.ghostCover !== false ? '下を隠す' : '隠さない'}）`], ['on', '下を隠す'], ['off', '隠さない']], b.ghost || '') + `<div class="hint" style="margin-left:0">閉じた線の中を、見えない面として扱います。「下を隠す」のとき、線の中にある下のブロックを縫いません</div>`;
  // 線の太さ：0 は細い線（走り縫いなど）。0.8mm 以上にすると、その太さのサテンの線（柱）になる
  if (k === 'line') lv1 += `<div class="f"><label class="nodrag">太さ</label><div class="ctl"><input class="num" id="lnThick" value="0"><span class="u">mm</span></div></div><div class="hint">0 は細い線です。0.8mm 以上にすると、その太さのサテンの線になります</div>`;
  if (k === 'column') lv1 += numF('始まりを細く', 'taperS', b.taperS || 0, 0, 40, 0.5, 'mm') + numF('終わりを細く', 'taperE', b.taperE || 0, 0, 40, 0.5, 'mm', '線の端から、この長さのあいだ少しずつ細くします（筆で描いたような線に。閉じた線には付きません）')
    + `<div style="margin:-2px 0 10px"><button class="btn sm" id="colToLine">細い線（走り縫い）にもどす</button></div>`;
  if (k === 'feed') lv1 += '<p class="note">送りは縫いません。ここで糸を切って針を動かし、次のブロックは送りの終わりに近い所から縫い始めます。</p>';
  if (k === 'punch') lv1 += '<p class="note" style="margin-top:0">縫い方向線（帯の左右の同じ番号の点を結ぶ線）に沿って縫います。ダイレクト選択で点を動かせます。「+」で線の上をクリックすると縫い方向線を足せます。</p>';
  if (t === 'stipple') lv1 += numF('線の間隔', 'density', b.density, 1, 6, 0.1, 'mm', '曲がりくねった1本の線で埋めます（スティップリング）。キルトやワッペンの背景向き') + numF('針目の長さ', 'len', b.len, 1, 4, 0.1, 'mm') + `<div class="f"><label class="nodrag">線の形</label><div class="ctl"><button class="btn sm" id="reseed">別の形にする</button><span class="u">${b.seed || 1}番</span></div></div>`;
  if (t === 'cross') lv1 += numF('マスの大きさ', 'density', b.density, 1.5, 6, 0.1, 'mm', 'クロスステッチ：マスごとに × を縫います。マスの格子は枠の中心にそろうので、ほかのブロックとも目がそろいます');
  if (t === 'hatch') lv1 += numF('線の間隔', 'density', b.density, 0.8, 6, 0.1, 'mm', '向きの線と、それに直角な線の2回で網目にします');
  if (t === 'circles') lv1 += `<div class="hint" style="margin-left:0">入口を「指定」にすると、その点が円の中心になります（ふだんは形の真ん中）</div>`;
  if (k === 'fill' && t === 'satin') {
    const flow = b.satinFlow === 'shape' ? 'shape' : 'dirs', noShape = b.sym || b.grad;
    lv1 += segF('糸の向き', 'satinFlow', [['shape', '形に沿う'], ['dirs', '向き線どおり']], flow);
    { const pr = perOf(b); if (pr && pr.note) lv1 += `<div class="hint" style="margin-left:0;color:var(--warn,#b26b00)">${esc(pr.note)}</div>`; }   // v0.26：柱として縫えない形の理由
    if (flow === 'shape') lv1 += `<div class="hint" style="margin-left:0">${noShape ? (b.sym ? '対称' : 'グラデーション') + 'のある面は、向き線どおりに縫います' : (b.dirsAuto === false ? '形に合わせて糸の向きを曲げます。引いた向き線が、その場所の糸の向きになります。向き線の間はなめらかにつなぎます' : '形に合わせて糸の向きを自動で曲げます。向き線を引くと、その場所の糸の向きになります（D）')}</div>${!noShape && b.dirsAuto === false ? '<div style="margin:-2px 0 10px"><button class="btn sm" id="flowAuto">自動の向きにもどす</button></div>' : ''}`;
    else lv1 += `<div class="hint" style="margin-left:0">1針で渡せるのは 7mm（長い針を分ける）までです。それより長い所は分けて縫うので、タタミに近い見た目になります。サテンらしいつやを出すには、糸の向きを形の短い方向にします</div><div style="margin:-2px 0 10px"><button class="btn sm" id="satShort">糸の向きを形の短い方向に</button></div>`;
  }
  const spF = (lab) => numF(lab, 'density', b.density, 0.2, 1.5, 0.01, 'mm', b.density < 0.25 ? '密度が高すぎます（針折れ・生地の縮みの原因）' : '');
  if (t === 'stem' || t === 'outlinef' || t === 'backf') lv1 += numF('行の間隔', 'density', b.density, 0.5, 3, 0.05, 'mm') + numF('針目の長さ', 'len', b.len, 1, 5, 0.1, 'mm') + segF('行の並べ方', 'stemFollow', [['dir', '向き線に沿う'], ['contour', 'ふちに沿う']], b.stemFollow || 'dir');
  if (t === 'longshort') lv1 += spF('針の間隔') + numF('帯の長さ', 'len', b.len, 2, 12, 0.5, 'mm', '長い針の長さです。短い針はこの 6 割くらいになります') + numF('境目のばらつき', 'lsJitter', b.lsJitter != null ? b.lsJitter : 0.35, 0, 1, 0.05, '') + `<div class="f"><label class="nodrag">並び</label><div class="ctl"><button class="btn sm" id="reseed">別の並びにする</button><span class="u">${b.seed || 1}番</span></div></div>`;
  if (t === 'fishbone') lv1 += spF('針の間隔') + numF('背骨を越える量', 'fbCross', b.fbCross != null ? b.fbCross : 1, 0, 3, 0.1, 'mm', '向き線（1本目）が葉っぱの背骨になります。向き線ツール（D）で葉の付け根から先へ引き直せます');
  if (t === 'flame') lv1 += spF('針の間隔') + numF('帯の長さ', 'len', b.len, 2, 12, 0.5, 'mm') + numF('波の高さ', 'flAmp', b.flAmp || 2.5, 0.5, 10, 0.1, 'mm') + numF('波の幅', 'flWave', b.flWave || 6, 2, 20, 0.5, 'mm');
  if (t === 'basket') lv1 += numF('マスの大きさ', 'len', b.len, 2, 10, 0.5, 'mm') + spF('針の間隔');
  if (t === 'program') lv1 += segF('柄', 'pattern', [['diamond', 'ひし形'], ['wave', '波'], ['brick', 'レンガ'], ['check', '市松'], ['scale', 'うろこ']], b.pattern || 'diamond') + numF('柄の大きさ', 'patSize', b.patSize || 6, 2, 20, 0.5, 'mm') + spF('行の間隔') + numF('針目の長さ', 'len', b.len, 2, 7, 0.1, 'mm', '針穴の並びで柄を出します。行の間隔が狭く、針目が長いほど柄がはっきりします');
  if (t === 'zigzagf') lv1 += numF('山の高さ', 'zzAmp', b.zzAmp || 1.5, 0.3, 5, 0.1, 'mm') + numF('山の幅', 'zzWave', b.zzWave || 6, 2, 20, 0.5, 'mm');
  if (['tatami', 'satin', 'contour', 'radial', 'spiral', 'zigzag', 'circles', 'zigzagf'].includes(t) && k !== 'feed' && !(b.grad && GRAD_TYPES.includes(t))) lv1 += numF(k === 'fill' || k === 'punch' ? '行の間隔' : '間隔', 'density', b.density, 0.1, 1.5, 0.01, 'mm', [threadGap(k, t, k === 'column' && b.densAuto ? ES.stitch.autoColDensity(b.width || 3) : b.density), b.density < densMin(k, t) ? '密度が高すぎます（針折れ・生地の縮みの原因）' : k === 'column' && b.width < 1.5 && b.density > 0.3 ? '細い柱は、間隔を 0.2〜0.3mm に詰めるとすき間が埋まります' : ''].filter(Boolean).join('。'));
  if (k === 'column' && t === 'satin') lv1 += togF('間隔を幅に合わせる', 'densAuto', b.densAuto) + (b.densAuto ? `<div class="hint">いまの幅 ${b.width}mm → 間隔 ${ES.stitch.autoColDensity(b.width || 3)}mm（細い柱は粗く、太い柱は密に）</div>` : '');
  if (['tatami', 'run', 'triple', 'estitch', 'stemline', 'outline', 'contour', 'radial', 'spiral', 'circles', 'zigzagf', 'hatch'].includes(t)) lv1 += numF('針目の長さ', 'len', b.len, 1, 7, 0.1, 'mm');
  // 列の数：同じ線を何列か平行に縫って太さを出す（手刺しゅうの「線を何列か並べて埋める」）。太さを付けてサテンにするのとは別
  if (k === 'line' && ['run', 'triple', 'straight', 'stemline', 'outline', 'chain'].includes(t)) lv1 += numF('列の数', 'rows', b.rows || 1, 1, 12, 1, '列', (b.rows || 1) > 1 ? `同じ線を ${b.rows} 列並べて、約 ${fx(((b.rows || 1) - 1) * (b.rowGap || 0.6) + 0.4)}mm の太さにします` : '2 列以上にすると、同じ線を平行に並べて太さを出します（手刺しゅうで線を何列か並べるのと同じ）')
    + ((b.rows || 1) > 1 ? numF('列の間隔', 'rowGap', b.rowGap || 0.6, 0.3, 3, 0.05, 'mm') : '');
  if (k === 'line' && t === 'chain') lv1 += numF('輪の長さ', 'len', b.len, 1, 6, 0.1, 'mm') + numF('輪の幅', 'width', b.width || 1.6, 0.6, 5, 0.1, 'mm');
  if (k === 'line' && t === 'straight') lv1 += `<div class="hint" style="margin-left:0">点と点の間を1針で渡します。長い針を分ける長さ（くわしい設定）より長いときだけ分けます</div>`;
  if (k === 'line' && t === 'estitch') lv1 += numF('とげの長さ', 'width', b.width, 0.5, 6, 0.1, 'mm');
  if (t === 'triple') lv1 += segF('重ねる回数', 'reps', [[3, '3回'], [5, '5回']], b.reps);
  if (t === 'motif' || t === 'motifline') {
    lv1 += `<div class="sub-h" style="margin-top:0">模様の元 <span style="font-weight:500">（ライブラリで自分の模様も登録できます）</span></div><div class="libgrid motifs pick">${allMotifs().map((m) => `<div class="libcard sm${b.motif === m.id ? ' on' : ''}" data-pickmotif="${m.id}" title="${esc(m.nm)}">${motifSVG(m, 32)}<span>${esc(m.nm)}</span></div>`).join('')}</div>`
      + numF('模様の大きさ', 'motifSize', b.motifSize, 1, 40, 0.5, 'mm') + numF('模様の間', 'motifGap', b.motifGap, t === 'motifline' ? -5 : 0, 20, 0.5, 'mm') + numF('針目の長さ', 'len', b.len, 0.5, 4, 0.1, 'mm', '模様の大きさの 1/6 より長いときは、自動で短くします');
  }
  // 密度のグラデーション（円形：中心から外へ／直線：向きに沿って）
  if (k === 'fill' && GRAD_TYPES.includes(t)) {
    const g = b.grad, gt = g ? g.type : 'none';
    lv1 += `<div class="sub-h">密度のグラデーション</div>` + segF('変え方', 'gradType', t === 'circles' ? [['none', 'なし'], ['radial', '円形（中心から外へ）']] : [['none', 'なし'], ['radial', '円形'], ['linear', '直線']], gt);
    if (g) {
      lv1 += numF(gt === 'radial' ? '中心の間隔' : '始まりの間隔', 'gradFrom', g.from != null ? g.from : b.density, 0.2, 5, 0.05, 'mm') + numF(gt === 'radial' ? '外側の間隔' : '終わりの間隔', 'gradTo', g.to != null ? g.to : +(b.density * 3).toFixed(2), 0.2, 5, 0.05, 'mm')
        + numF('変わりきる距離', 'gradR', (gt === 'radial' ? g.r : g.len) || 0, 0, 200, 0.5, 'mm', '0 は自動（形のいちばん遠い所まで）')
        + (gt === 'linear' ? numF('向き', 'gradA', g.a || 0, -180, 180, 1, '°', '0 で右へ進むほど、90 で下へ進むほど変わります') : '')
        + segF('変わり方', 'gradCurve', [['linear', '一定'], ['ease', 'なめらか']], g.curve || 'linear')
        + (gt === 'radial' ? `<div style="display:flex;gap:6px;align-items:center"><button class="btn sm" id="gradMid">中心を形の真ん中に</button><span class="hint" style="margin:0">キャンバスの緑の点をドラッグで中心を動かせます</span></div>` : '')
        + (gt === 'radial' && t !== 'circles' ? '<div class="hint" style="margin-left:0">タタミ・サテンに円形をかけると段がゆるく曲がります。中心から外へ円く縫いたいときは、縫い方を「同心円」にするときれいです</div>' : '');
    }
  }
  let dirs = '';
  if ((k === 'fill' || k === 'text') && (['tatami', 'satin', 'motif', 'zigzagf', 'hatch', 'longshort', 'fishbone', 'flame', 'basket', 'program'].includes(t) || (['stem', 'outlinef', 'backf'].includes(t) && b.stemFollow !== 'contour'))) {
    const one = !b.dirs || b.dirs.length === 1, ang = b.dirs ? Math.round(((Math.atan2(b.dirs[0][3][1] - b.dirs[0][0][1], b.dirs[0][3][0] - b.dirs[0][0][0]) * 180 / Math.PI % 180) + 180) % 180) : 45;
    const tsat = k === 'text' && t === 'satin', tnote = tsat ? `<div class="hint" style="margin-left:0">${b.dirsAuto !== false ? '文字のサテンは、ふだん線ごとに直角に糸を渡します。角度を変えると、全部の線がその向きにそろいます' : '向きを決めているので、全部の線がこの向きにそろいます'}</div>${b.dirsAuto === false ? '<div style="margin:-2px 0 10px"><button class="btn sm" id="txAutoDir">線ごとに直角にもどす</button></div>' : ''}` : '';
    dirs = `<div class="sub-h">${t === 'fishbone' ? '背骨の向き' : '糸の向き'}</div>${tnote}${one ? numF('角度', 'angle', ang, 0, 179, 1, '°') : ''}
      <div class="dirs">${(b.dirs || []).map((g, i) => `<div><i></i><span>向き線 ${i + 1}</span><button class="btn sm" data-deldir="${i}" ${one ? 'disabled' : ''}>削除</button></div>`).join('')}</div>
      <div style="display:flex;gap:6px;margin-top:6px"><button class="btn sm" id="addDir" style="flex:1">＋ 向き線を足す</button></div>
      <p class="note">${one ? '2本以上にすると、線の間でなめらかに向きを変えます。向き線ツール（D）でも引けます。' : 'ピンクの点をドラッグすると、糸の流れがその場で変わります。'}</p>`;
  }
  const changed = Object.keys(DEFV).some((x) => b[x] !== undefined && String(b[x]) !== String(DEFV[x]));
  let lv2 = '';
  if (t === 'tatami' && (k === 'fill' || k === 'punch')) lv2 += segF('段のずらし方', 'stagger', [['1/4', '1/4'], ['1/3', '1/3'], ['rand', 'ランダム']], b.stagger);
  if (k !== 'line' && k !== 'feed') {
    lv2 += numF('引き補正', 'pull', b.pull, 0, 1, 0.05, 'mm', '糸に引っぱられて縮む分だけ、形を外へ広げます');
    lv2 += `<div class="sub-h">下縫い</div>` + selF('種類', 'ul', k === 'fill' || k === 'text' ? [['auto', 'おまかせ'], ['none', 'なし'], ['edge', 'ふち'], ['tatami', 'タタミ']] : [['auto', 'おまかせ'], ['none', 'なし'], ['center', '中心'], ['edge', 'ふち'], ['zigzag', 'ジグザグ']], b.ul)
      + (b.ul === 'auto' ? `<div class="hint">今は：${autoUl(b)}</div>` : '') + numF('内側に寄せる', 'ulInset', b.ulInset, 0, 2, 0.1, 'mm');
  }
  lv2 += `<div class="sub-h">つなぎ</div>` + segF('入口', 'start', [['auto', '自動（近い点）'], ['pin', '指定']], b.start) + togF('止め縫い（始め）', 'tieIn', b.tieIn) + togF('止め縫い（終わり）', 'tieOut', b.tieOut)
    + segF('終わったら糸を', 'trim', [['auto', '自動'], ['always', '切る'], ['never', '切らない']], b.trim)
    + `<div class="hint" style="margin-left:0">自動：次のブロックまで3mm以内なら縫ってつなぎ、遠ければ糸を切って移動します</div>`;
  lv2 += `<div class="sub-h">ミシンを止める</div>` + togF('この前でミシンを止める', 'stopBefore', b.stopBefore)
    + `<div class="hint" style="margin-left:0">同じ色が続いていても、ここで色替えとして止まります（アップリケの布を置く、別の糸に替える、など）</div>`
    + (b.stopBefore ? `<div class="f"><label class="nodrag">止める理由</label><input class="txt" id="stopNote" value="${esc(b.stopNote || '')}" placeholder="例：ここで布を置く"></div>` : '');
  lv2 += `<div class="sub-h">針目の整理</div>` + numF('長い針を分ける', 'maxLen', b.maxLen, 3, 12, 0.5, 'mm') + numF('短い針を省く', 'minLen', b.minLen, 0, 1, 0.05, 'mm')
    + (k === 'fill' || k === 'punch' ? (P.hideUnder !== false
      ? togF('このブロックは下も全部縫う', 'sewUnder', b.sewUnder) + `<div class="hint" style="margin-left:0">作品の設定で「見えている形のとおりに縫う」がオンです。上に重なる所も縫いたいとき（ぼかし・重ね縫いなど）だけオンにします</div>`
      : togF('下に隠れる所を縫わない', 'overlap', b.overlap) + `<div class="hint" style="margin-left:0">作品の設定の「見えている形のとおりに縫う」がオフなので、このブロックだけ選べます</div>`) : '');
  // 画面ごとに並びを変える：デザインは形と配置（縫い方は1行の要約）、縫い方は縫いの設定を上に、縫い順は縫う順を上に
  const sHead = `<section class="sec"><div class="sec-h"><input class="txt" value="${esc(b.nm)}" style="font-weight:700" id="nmIn"></div>
      <div class="f"><label class="nodrag">種類</label><div class="ctl">${k === 'punch' ? '<span style="color:var(--sub)">帯（マニュアルパンチ）</span>' : k === 'feed' ? '<span style="color:var(--sub)">送り（縫わずに針を動かす）</span>' : k === 'text' ? '<span style="color:var(--sub)">文字</span>' : `<span class="seg" id="kindSeg">${['fill', 'column', 'line'].map((x) => `<button class="${x === k ? 'on' : ''}" data-kind="${x}">${KIND[x]}</button>`).join('')}</span>`}</div></div>
      <div class="f"><label class="nodrag">糸の色</label>${swBtn(b.c)}</div>${txt}</section>`;
  const sStitch = `<section class="sec"><div class="sec-h">縫い方 <small>${p ? p.count.toLocaleString() + '針' : ''}</small></div>
      ${typePicker(b, card)}
      <div style="margin-top:12px">${lv1}</div>${dirs}</section>`;
  const sEdge = ['fill', 'text', 'punch'].includes(k) ? edgeSection(b) : '';
  const sAdv = `<section class="sec"><details class="adv" id="adv" ${S.advOpen ? 'open' : ''}><summary>くわしい設定${changed ? '<span class="dot" title="初期値から変えた項目があります"></span>' : ''}</summary>${lv2}</details></section>`;
  const sSym = symSection([b]);
  const sOrder = `<section class="sec"><div class="sec-h">${S.ws === 3 ? '縫う順' : '重なり'} <small>${S.ws === 3 ? sewBlocks().indexOf(b) + 1 : P.blocks.length - P.blocks.indexOf(b)} / ${P.blocks.length}番目${S.ws === 3 ? '' : '（上から）'}</small><span class="qhelp" title="${ordTip()}">?</span></div>${orderBtns()}
      <div class="sub-h" style="margin:12px 0 6px">配置 ${b.grp ? '・グループ' : ''}${b.locked ? '・ロック中' : ''}</div>${alignBar()}</section>`;
  const sAct = `<section class="sec" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;border-bottom:0">${k === 'fill' || k === 'text' ? '<button class="btn sm" id="addBorder" title="このブロックのふち（線）をサテンで縫う">ふちをサテンで縫う</button>' : ''}${['fill', 'text', 'punch'].includes(k) && !b.appl ? '<button class="btn sm" id="mkAppl" title="位置・仮止め・ふちを順番どおりに作る">アップリケにする…</button>' : ''}${!b.appl && !b.patch ? '<button class="btn sm" id="mkPatch" title="まわりを囲むサテンのふちと切り取り線">ワッペンにする…</button>' : ''}<button class="btn sm" id="copySet" title="この縫い方の設定を、同じ種類のほかのブロックに写す">設定をほかのブロックへ</button></section>`;
  const sumTxt = [b.kind === 'column' ? '幅 ' + fx(b.width || 3) + 'mm' : '', b.density != null && b.kind !== 'line' && !(b.kind === 'column' && b.densAuto) ? '間隔 ' + b.density + 'mm' : '', b.edge && b.edge.on ? 'ふち あり' : ''].filter(Boolean).join('・');
  const sMini = TYPES[k] && TYPES[k].main.length > 1 ? `<section class="sec"><div class="sec-h">縫い方 <small>${p ? p.count.toLocaleString() + '針' : ''}</small></div><button class="tsum" id="goStitch" title="縫い方の画面で変える（⌘2）">${miniSVG(t)}<span class="tc-t"><b>${typeName(b)}</b><span>${sumTxt || TYPE_DESC[t] || ''}</span></span><span class="tc-go">変える ›</span></button></section>` : '';
  if (S.ws === 1) return sHead + sSym + sOrder + sMini + sAct;
  if (S.ws === 3) return sHead + sOrder + sStitch + sEdge + sAdv + sSym + sAct;
  return sHead + sStitch + sEdge + sAdv + sSym + sOrder + sAct;
}

// 縫い方の選び方。面は「今の縫い方」を1行で見せ、押すと分類した一覧が開く。種類が少ないもの（柱・線・文字など）は一覧をそのまま出す
function typePicker(b, card) {
  const t = b.type, T = TYPES[b.kind] || TYPES.fill, all = [...T.main, ...T.more], desc = TYPE_DESC[t] ? `<p class="tdesc">${TYPE_DESC[t]}</p>` : '';
  if (b.kind !== 'fill') return `<div class="small4">${all.map(card).join('')}</div>${desc}`;
  const cur = all.find((x) => x[0] === t) || [t, t], byId = Object.fromEntries(all.map((x) => [x[0], x]));
  return `<details class="more tpick" id="tpick" ${S.typeOpen ? 'open' : ''}><summary class="tcur">${miniSVG(t)}<span class="tc-t"><b>${cur[1]}</b><span>${TYPE_DESC[t] || ''}</span></span><span class="tc-go">${S.typeOpen ? '閉じる' : '変える'}</span></summary>
    <div class="tgroups">${FILL_GROUPS.map(([g, ts]) => `<div class="tg-h">${g}</div><div class="small4">${ts.filter((x) => byId[x]).map((x) => card(byId[x])).join('')}</div>`).join('')}</div></details>`;
}
// 対称のセクション（ブロックの右パネル）。ここでは「どの対称を使うか」だけ。細かい設定は「対称の設定」に1か所でまとめる
const symSummary = (s) => [s.snap !== false ? '軸に吸い付く' : '', s.type === 'mirror' && s.clip !== false ? '軸を越えない' : '', s.merge !== false ? `${s.mergeDist != null ? s.mergeDist : 2}mm 以内はつなぐ` : 'つながない', `縫い方：${{ auto: 'おまかせ', mirror: 'ミラー', solid: '実体' }[s.stitch || 'auto']}`].filter(Boolean).join('・');
// 重なり（レイヤー）・縫う順のボタン（縫い順の画面では縫う順、ほかでは重なり）
const orderBtns = () => S.ws === 3
  ? `<div class="ops ord4"><button class="btn" data-ord="first" title="一番先に縫う ⇧⌘[">最初へ</button><button class="btn" data-ord="-1" title="1つ先に縫う ⌘[">1つ前へ</button><button class="btn" data-ord="1" title="1つ後に縫う ⌘]">1つ後へ</button><button class="btn" data-ord="last" title="一番後に縫う ⇧⌘]">最後へ</button></div>`
  : `<div class="ops ord4"><button class="btn" data-ord="last" title="一番手前へ ⇧⌘]">一番手前へ</button><button class="btn" data-ord="1" title="1つ手前へ ⌘]">1つ手前へ</button><button class="btn" data-ord="-1" title="1つ奥へ ⌘[">1つ奥へ</button><button class="btn" data-ord="first" title="一番奥へ ⇧⌘[">一番奥へ</button></div>${P.sewOrder ? '<div class="hint" style="margin:6px 0 0">縫う順は「縫い順」の画面で別に決めています</div>' : ''}`;
// 重なり・縫う順の説明（見出しの ? に出す）
const ordTip = () => S.ws === 3 ? '縫う順だけが変わります（重なりはそのまま）' : '左の一覧では上にあるほど手前です。手前の形に隠れる所は、奥の形を縫いません。' + (P.sewOrder ? '' : '縫う順もこの並び（下から）です');
function symSection(bs) {
  const ids = [...new Set(bs.map((b) => b.sym || ''))], cur = ids.length === 1 && ids[0] ? (P.syms || []).find((s) => s.id === ids[0]) : null;
  const opts = `<option value="">なし</option>${(P.syms || []).map((s) => `<option value="${s.id}" ${cur && cur.id === s.id ? 'selected' : ''}>${esc(symName(s))}</option>`).join('')}${ids.length > 1 ? '<option selected disabled>混在</option>' : ''}`;
  const tip = 'ボタンを押してから、キャンバスで軸（中心）を置く所をクリックします。選んだもののふちや中心、枠の中心に吸い付きます。軸の位置・吸い付き・はみ出し防止・縫い方は「対称の設定」でまとめて変えます';
  const btns = `<div class="symq"><button class="btn sm" data-qsym="v" title="縦の軸を置く（クリックした所。ふち・中心に吸い付く）">縦ミラー</button><button class="btn sm" data-qsym="h" title="横の軸を置く">横ミラー</button><button class="btn sm" data-qsym="p" title="点対称の中心を置く">点対称</button><button class="btn sm" data-qsym="r" title="回転の中心を置く（6つ）">回転</button><button class="btn sm" data-qsym="k" title="万華鏡の中心を置く（鏡3枚）">万華鏡</button></div>`;
  // ふだんは1行にたたむ（使う頻度が低いので縫い方より下に置く）。対称が付いているときは開いておく
  return `<section class="sec"><details class="adv" id="symBox" ${cur || S.symOpen || (S.symOpen == null && S.ws === 1) ? 'open' : ''}><summary>対称 <small style="color:var(--sub);font-weight:500">${cur ? esc(symName(cur)) : ids.length > 1 ? '混在' : 'なし'}</small><span class="qhelp" title="${tip}">?</span></summary>
    ${cur ? `<div class="f"><label class="nodrag">使う対称</label><select class="sel" id="symSel">${opts}</select></div>
      <button class="linkish" id="symSum" title="クリックで対称の設定を開く（縫い方：おまかせ・ミラー・実体もここ）">${esc(symSummary(cur))} ›</button>
      <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm" style="flex:1" id="symOpen">対称の設定…</button><button class="btn sm" id="symApply" title="写しを本物の形にして、あとから点を編集できるようにする">確定</button><button class="btn sm" id="symOff">外す</button></div><div class="sub-h" style="margin:12px 0 6px">別の軸を置く</div>${btns}`
    : `${btns}${(P.syms || []).length || ids.length > 1 ? `<div class="f" style="margin-top:8px"><label class="nodrag">今ある対称</label><select class="sel" id="symSel">${opts}</select></div>` : ''}`}</details></section>`;
}
function bindSymSection() {
  const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; }, side = $('#side');
  const sb = document.getElementById('symBox'); if (sb) sb.ontoggle = () => { S.symOpen = sb.open; };
  on('symSel', 'onchange', (e) => { const v = e.target.value; change('対称を選ぶ', () => { selBlocks().forEach((b) => { b.sym = v || null; }); cleanSyms(); }); });
  // どのボタンも「軸を置く」に入る（ミラーツールと同じ）
  side.querySelectorAll('[data-qsym]').forEach((x) => x.onclick = () => { const q = x.dataset.qsym;
    if (q === 'v') startMirrorPlace('mirror', 90); else if (q === 'h') startMirrorPlace('mirror', 0); else if (q === 'p') startMirrorPlace('point');
    else if (q === 'r') startMirrorPlace('radial', null, 6); else startMirrorPlace('kaleido', null, 3); });
  on('symOpen', 'onclick', () => { const s = symOf(selBlocks()[0]); if (s) openSymPanel(s.id); });
  on('symSum', 'onclick', () => { const s = symOf(selBlocks()[0]); if (s) openSymPanel(s.id); });
  on('symApply', 'onclick', applySym); on('symOff', 'onclick', clearSym);
  bindSymPanel();
}
// 対称の設定を開く（ブロックの選択はいったん外し、「閉じる」でもどす）
function openSymPanel(id) { S.symFrom = S.sel.slice(); S.symSel = id; S.sel = []; S.guideSel = null; invalidate({ side: true, tools: true }); }
function closeSymPanel() { const back = (S.symFrom || []).filter((id) => byId(id)); S.symSel = null; S.symFrom = null; S.sel = back; invalidate({ side: true, tools: true }); }
// 対称の設定（1か所にまとめた画面）
function panelSym(s) {
  const bs = P.blocks.filter((b) => b.sym === s.id), gs = (P.guides || []).filter((g) => g.sym === s.id), ang = Math.round(((s.a % 360) + 360) % 360 * 10) / 10, st = s.stitch || 'auto';
  const stHint = { auto: '軸をまたぐ・軸につながる面は1つの形として、離れた面は縫い目ごと写して縫います。線・柱は軸でつないで1本にします', mirror: '元の側だけを縫って、縫い目ごと写します（縫う向きも反転）。軸の上で突き合わせになります', solid: '対称にしてできた形全体を、1つの形として縫います。向き線は形全体に共通です' }[st];
  return `<section class="sec"><div class="sec-h">対称の設定<span class="r"><button class="btn sm" id="symBack" title="Esc">閉じる</button></span></div>
    <div class="f"><label class="nodrag">名前</label><input class="txt" id="symNm" value="${esc(s.nm || '')}" placeholder="${esc(symAutoName(s))}"></div>
    ${segF('種類', 'symType', [['mirror', 'ミラー'], ['radial', '回転'], ['kaleido', '万華鏡']], s.type)}
    ${s.type !== 'mirror' ? numF('数', 'symN', s.n, 2, 24, 1, s.type === 'kaleido' ? '枚' : 'つ', s.type === 'radial' && s.n === 2 ? '2 で点対称' : '') : ''}
    ${numF('角度', 'symA', ang, -180, 180, 1, '°')}
    <div class="f"><label class="nodrag">中心</label><div class="ctl">X<input class="num" id="symX" value="${fx(s.c[0] / MM)}">Y<input class="num" id="symY" value="${fx(s.c[1] / MM)}"><span class="u">mm</span></div></div>
    <div style="display:flex;gap:6px;align-items:center"><button class="btn sm" id="symCenterHoop">中心を枠の中心へ</button><span class="hint" style="margin:0">紫の点をドラッグで中心、小さい点で向き（15°ごと。Alt で自由）</span></div></section>
  <section class="sec"><div class="sec-h">軸での形の扱い <small>モデリングソフトのミラーと同じ</small></div>
    ${togF('軸に吸い付く', 'symSnap', s.snap !== false)}<div class="hint">描く・点を動かすとき、軸の近くで軸の上に乗ります</div>
    ${s.type === 'mirror' ? togF('軸を越えない', 'symClip', s.clip !== false) + '<div class="hint">点を動かしても反対側へはみ出しません。Ctrl を押している間は越えられます</div>' : ''}
    ${togF('軸の近くの点をつなぐ', 'symMerge', s.merge !== false)}
    ${s.merge !== false ? numF('つなぐ距離', 'symDist', s.mergeDist != null ? s.mergeDist : 2, 0.1, 10, 0.1, 'mm') : ''}
    <div class="hint">軸からこの距離以内の点は軸の上にそろえ、写しとつなぎます（面は1つの形、線は1本、両端なら閉じた形）</div></section>
  <section class="sec"><div class="sec-h">縫い方</div>
    ${segF('縫い方', 'symStitchS', [['auto', 'おまかせ'], ['mirror', 'ミラー'], ['solid', '実体']], st)}<div class="hint" style="margin-left:0">${stHint}</div></section>
  <section class="sec"><div class="sec-h">使っているもの <small>ブロック ${bs.length}個${gs.length ? `・ガイド ${gs.length}本` : ''}</small></div>
    <div class="dirs">${bs.map((b) => `<div><i style="background:${hexOf(b.c)}"></i><span>${esc(b.nm)}</span><button class="btn sm" data-selb="${b.id}">選ぶ</button></div>`).join('') || '<div><span style="color:var(--sub)">まだありません</span></div>'}</div>
    ${togF('これから作る形にも使う', 'symAutoOn', P.symAuto === s.id)}
    <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm" style="flex:1" id="symSelAll" ${bs.length ? '' : 'disabled'}>全部を選ぶ</button><button class="btn sm" style="flex:1" id="symApplyAll" ${bs.length ? '' : 'disabled'}>確定（実体にする）</button><button class="btn sm" style="flex:1" id="symDel">対称を消す</button></div></section>`;
}
function bindSymPanel() {
  const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; }, side = $('#side'), cur = activeSym(); if (!cur) return;
  on('symBack', 'onclick', closeSymPanel);
  on('symNm', 'onchange', (e) => change('対称の名前', () => { cur.nm = e.target.value.trim() || null; }, { side: true }));
  on('symNm', 'onkeydown', (e) => { if (e.key === 'Enter' && !imeKey(e)) e.target.blur(); });
  on('symCenterHoop', 'onclick', () => change('対称の中心を枠の中心へ', () => { cur.c = [0, 0]; }));
  const num = (id, fn) => on(id, 'onchange', (e) => { const v = parseFloat(e.target.value); if (isFinite(v)) change('対称の中心', () => fn(v)); });
  num('symX', (v) => { cur.c = [v * MM, cur.c[1]]; }); num('symY', (v) => { cur.c = [cur.c[0], v * MM]; });
  side.querySelectorAll('[data-selb]').forEach((x) => x.onclick = () => { S.symSel = null; S.symFrom = null; selectBlock(x.dataset.selb, false, true); });
  on('symSelAll', 'onclick', () => { S.sel = P.blocks.filter((b) => b.sym === cur.id).map((b) => b.id); S.symSel = null; S.symFrom = null; invalidate({ side: true, tools: true }); });
  on('symApplyAll', 'onclick', () => { S.sel = P.blocks.filter((b) => b.sym === cur.id).map((b) => b.id); S.symSel = null; S.symFrom = null; applySym(); });
  on('symDel', 'onclick', () => { change('対称を消す', () => { P.blocks.forEach((b) => { if (b.sym === cur.id) b.sym = null; }); (P.guides || []).forEach((g) => { if (g.sym === cur.id) g.sym = null; }); if (P.symAuto === cur.id) P.symAuto = null; P.syms = P.syms.filter((x) => x !== cur); S.symSel = null; }); });
}

function panelMulti(bs) {
  const same = (k) => bs.every((b) => String(b[k]) === String(bs[0][k])) ? bs[0][k] : undefined;
  const kinds = [...new Set(bs.map((b) => b.kind))], c = same('c');
  return `<section class="sec"><div class="sec-h" style="white-space:nowrap;overflow:hidden">${bs.length}個を選択中 <small style="overflow:hidden;text-overflow:ellipsis" title="${bs.map((b) => esc(b.nm)).join('、')}">${bs.map((b) => esc(b.nm)).join('、')}</small></div>
    <div class="f"><label class="nodrag">糸の色</label>${swBtn(c || '900', !c)}</div>
    ${kinds.length === 1 ? `<div class="f"><label class="nodrag">縫い方</label><select class="sel" id="multiType">${[...TYPES[kinds[0]].main, ...TYPES[kinds[0]].more].filter((x) => x[2] !== false).map(([v, l]) => `<option value="${v}" ${same('type') === v ? 'selected' : ''}>${l}</option>`).join('')}${same('type') ? '' : '<option selected disabled>混在</option>'}</select></div>` : `<p class="note" style="margin-bottom:10px">種類（面・柱・線）が混ざっているので、共通の項目だけ出しています。</p>`}
    ${bs.some((b) => !['line', 'stitch', 'feed'].includes(b.kind)) ? numF('行の間隔', 'density', same('density'), 0.2, 1.5, 0.01, 'mm') + numF('引き補正', 'pull', same('pull'), 0, 1, 0.05, 'mm') : ''}
    <p class="note">「混在」の欄に値を入れると、選んでいる全部に反映されます。</p>
    <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm" style="flex:1" id="mFirst">先頭に固定</button><button class="btn sm" style="flex:1" id="mLast">最後に固定</button><button class="btn sm" style="flex:1" id="mDel">削除</button></div></section>
    <section class="sec"><div class="sec-h">${S.ws === 3 ? '縫う順' : '重なり'}<span class="qhelp" title="${ordTip()}">?</span></div>${orderBtns()}</section>
    <section class="sec"><div class="sec-h">配置 <small>グループは1つのかたまりとしてそろえます</small></div>${alignBar()}
      <div style="display:flex;gap:6px;margin-top:8px"><button class="btn sm" style="flex:1" id="mGroup">${bs.every((b) => b.grp && b.grp === bs[0].grp) ? 'グループを解除 ⇧⌘G' : 'グループにする ⌘G'}</button><button class="btn sm" style="flex:1" id="mLock">ロック ⌘L</button></div></section>
    <section class="sec" style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><button class="btn sm" id="mkAppl">アップリケにする…</button><button class="btn sm" id="mkPatch">ワッペンにする…</button></section>${symSection(bs)}`;
}
// サテンにできる細い面（タタミで、いちばん太い所の幅が lim mm 以下。対称・グラデーション・アップリケやワッペンなど作る機能の面は除く）
function satinCandidates(lim) {
  return P.blocks.filter((b) => b.vis && b.kind === 'fill' && b.type === 'tatami' && !b.sym && !b.grad && !b.patch && !b.appl && !b.kd && !b.sewUnder && !b.fillOff && ES.stitch.autoSatinProps(b, lim));
}
// 書き出し前のチェック
function checks() {
  const out = [], h = hoopOf();
  if (!R || !R.count) { out.push({ ok: false, t: 'まだ縫い目がありません' }); return out; }
  const outside = R.seq.filter(([x, y]) => Math.abs(x) > h.w * 5 || Math.abs(y) > h.h * 5).length;
  out.push(outside ? { ok: false, t: `枠（${h.nm}）からはみ出している針が ${outside.toLocaleString()} 本あります`, s: '大きさか位置を直すか、大きい枠を選んでください' } : { ok: true, t: `枠（${h.nm}）に収まっています` });
  P.blocks.forEach((b) => {
    if (!b.vis) return;
    const p = perOf(b);
    if (b.kind === 'feed') return;
    if ((!p || !p.count) && !(b.fillOff && perEdge(b) && perEdge(b).count)) { out.push({ ok: false, t: `「${b.nm}」に縫い目がありません`, s: '形が小さすぎるか、線が閉じていない可能性があります', b: b.id }); return; }
    { const minD = densMin(b.kind, b.type); if (b.density < minD && !b.densAuto && !['line', 'stitch'].includes(b.kind)) out.push({ ok: false, t: `「${b.nm}」の密度が高すぎます（${b.density}mm）`, s: `${minD}mm 以上がおすすめです`, b: b.id }); }
    if (b.kind === 'column' && b.width > 10) out.push({ ok: false, t: `「${b.nm}」のサテン幅が ${b.width}mm あります`, s: '10mm を超えると浮きやすいので、面（タタミ）がおすすめです', b: b.id });
    if (b.kind === 'column' && b.width < 1) out.push({ ok: false, t: `「${b.nm}」のサテン幅が細すぎます（${b.width}mm）`, b: b.id });
    if (b.kind === 'text' && b.size < 6.2) out.push({ ok: false, t: `「${b.nm}」の文字が小さめです（${b.size}mm）`, s: '大文字だけなら 5mm、小文字を含むなら 6.2mm 以上がおすすめです', b: b.id });
    if (b.kind === 'fill' && b.type === 'stipple') { const rs = ES.stitch.ringsOf(b), area = rs.reduce((a, r) => a + Math.abs(G.ringArea(r)), 0) / 100, need = area / ((b.density || 2) * (b.len || 2)) * 0.35;
      if (p && p.count < need) out.push({ ok: false, t: `「${b.nm}」の蛇行がほとんど入っていません（${p.count}針）`, s: '細い所・小さい所は蛇行の道が通りません。線の間隔を小さくするか、タタミや輪郭に沿うにしてください', b: b.id }); }
    if (b.kind === 'fill') { const bb = bboxB(b); if (Math.min(bb.w, bb.h) < 20) out.push({ ok: false, t: `「${b.nm}」は小さい面です（${fx(Math.min(bb.w, bb.h) / MM)}mm）`, s: '線やサテンのほうがきれいに縫えます', b: b.id }); }
  });
  { const lim = P.autoSatinW > 0 ? P.autoSatinW : 9, ids = satinCandidates(lim).map((x) => x.id);
    if (ids.length) out.push({ ok: false, t: `サテンにするとつやよく縫える細い面が ${ids.length}個あります`, s: `いちばん太い所の幅が ${lim}mm 以下のタタミの面です。「サテンにする」で形に沿うサテンに変えます（取り消せます）`, act: { id: 'toSatin', label: 'サテンにする', ids } }); }
  const colorsSeen = new Set(); let again = false, prevC = null; R.design.colors.forEach((c) => { if (colorsSeen.has(c.c) && !(c.stop && prevC === c.c)) again = true; colorsSeen.add(c.c); prevC = c.c; });
  if (again) out.push({ ok: false, t: '同じ色の糸を2回以上かけ直す順番になっています', s: '縫い順の「色優先」で減らせる場合があります', ws: 3 });
  P.blocks.filter((b) => b.kind === 'stitch' && b.vis && Math.abs((b.scl || 1) - 1) > 0.1).forEach((b) => out.push({ ok: false, t: `読み込んだ縫い目「${b.nm}」を ${Math.round(b.scl * 100)}% にしています`, s: '90〜110% を超えると針の間隔が変わり、詰まったり透けたりします', b: b.id }));
  { const lay = layerMap(), seq = sewBlocks().filter((b) => b.vis), pos = new Map(seq.map((b, i) => [b.id, i])), m = P.underMargin != null ? P.underMargin : 0.5, bad = [];
    if (P.hideUnder === false || m > 0) for (const a of seq) for (const c of seq) {
      if (!['fill', 'punch'].includes(a.kind) || !['fill', 'punch', 'text'].includes(c.kind) || lay[a.id] >= lay[c.id] || pos.get(a.id) < pos.get(c.id) || !overlaps(a, c)) continue; bad.push([a, c]); }
    if (bad.length) { const [a, c] = bad[0]; out.push({ ok: false, t: `「${a.nm}」は「${c.nm}」より下の重なりなのに、あとに縫います${bad.length > 1 ? `（ほか ${bad.length - 1}組）` : ''}`, s: P.hideUnder === false ? 'あとに縫った糸が上に乗るので、見た目が重なりと逆になります。縫い順の画面で並べ直してください' : `境目の重ね（${m}mm）の幅だけ、下の糸が上の形のふちに乗ります。気になるときは縫う順を入れ替えるか、境目の重ねを 0 以下にします`, ws: 3 }); } }
  const da = denseArea(); if (da > 0 && da <= 20) out.push({ ok: true, t: `糸が4層以上重なる所は小さい（${Math.round(da)}mm²）ので、そのまま縫えます` }); if (da > 20) out.push({ ok: false, t: `糸が4層以上重なっている所が ${Math.round(da)}mm² あります`, s: '表示の「密度」で赤い所を確かめてください。重なりを減らすには、行の間隔を広げる・下縫いを「なし」にする・作品の設定の「境目の重ね」を小さく（マイナスですき間）する、などがあります', dens: true });
  if ((P.fabric === 'towel' || P.fabric === 'fleece') && !P.blocks.some((b) => b.kd)) out.push({ ok: false, t: `生地が「${FABRICS[P.fabric].nm}」です。下敷きがありません`, s: '「作る」メニューの「タオル用の下敷き」で、毛足を寝かせる粗い面を最初に縫えます', kd: true });
  if (R.count > 500000) out.push({ ok: false, t: `針数が ${R.count.toLocaleString()} あります`, s: '機種によっては 50万針が上限です' });
  const nm = P.name || ''; if (!/^[\x20-\x7e]*$/.test(nm) || nm.length > 8) out.push({ ok: false, t: 'デザイン名はミシンの画面に半角8文字までしか出ません', s: '英数字8文字以内にすると、そのまま表示されます' });
  else out.push({ ok: true, t: 'デザイン名はミシンの画面にそのまま出ます' });
  { let long = 0; for (const c of R.design.colors) for (const r of c.runs) for (let i = 1; i < r.length; i++) if (Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]) > 121) long++;
    out.push(long ? { ok: false, t: `12mm を超える長い針が ${long}本あります`, s: '「くわしい設定」の「短い針を省く」を小さくするか、「長い針を分ける」を短くしてください' } : { ok: true, t: '長い針は自動で分けています' }); }
  return out;
}
function colorRows() {
  const rows = []; let prev = null;
  sewList().filter((b) => b.vis && S.per && S.per[b.id] && S.per[b.id].count).forEach((b) => { const pb = S.per[b.id]; if (!prev || prev.c !== b.c || b.stopBefore) rows.push({ c: b.c, st: 0, names: [], stop: b.stopBefore ? (b.stopNote || 'ここで止める') : '' }); const r = rows[rows.length - 1]; r.st += pb.count; r.names.push(b.nm); prev = b; });
  return rows;
}
function panelExport() {
  const st = stats(), rows = colorRows(), ck = checks(), all = R ? R.seq : [], bb = all.length ? G.bboxOf(all) : { w: 0, h: 0 };
  // 上から順に：チェック → 数字 → 名前と書き出し（主ボタンは1つ）→ 糸の順番 → ほかの書き出し。注意のある項目を先に、問題のない項目はたたむ
  const li = (c, i) => `<li class="${c.ok ? '' : (c.b || c.ws || c.dens || c.kd ? 'go' : '')}" data-ck="${i}"><span class="${c.ok ? 'ok' : 'wn'}">${c.ok ? '✓' : '!'}</span><span>${esc(c.t)}${c.s ? `<br><small>${esc(c.s)}</small>` : ''}${c.act ? `<br><button class="btn sm" data-ckact="${c.act.id}">${esc(c.act.label)}</button>` : ''}</span></li>`;
  const ng = ck.map((c, i) => [c, i]).filter(([c]) => !c.ok), okc = ck.map((c, i) => [c, i]).filter(([c]) => c.ok);
  return `<section class="sec"><div class="sec-h">書き出す前のチェック <small>${ng.length ? '注意 ' + ng.length + '件・クリックでその場所へ' : 'すべて OK'}</small></div><ul class="checks">${ng.map(([c, i]) => li(c, i)).join('')}</ul>
    ${okc.length ? `<details class="okfold" ${ng.length ? '' : 'open'}><summary>問題のない項目 ${okc.length}件</summary><ul class="checks">${okc.map(([c, i]) => li(c, i)).join('')}</ul></details>` : ''}</section>
  <section class="sec"><div class="stats"><div class="stat"><small>大きさ</small><b>${fx(bb.w / MM)}</b>×<b>${fx(bb.h / MM)}</b>mm</div><div class="stat"><small>針数</small><b>${st.st.toLocaleString()}</b></div><div class="stat"><small>縫う時間</small><b>約${st.min}</b>分</div></div></section>
  <section class="sec"><div class="f"><label class="nodrag">デザイン名</label><input class="txt" id="eName" value="${esc(P.name)}" maxlength="16"></div>
    <button class="btn primary wide" id="pesBtn">PESを書き出す（${esc(ES.store.safeName(P.name))}.pes）</button>
    ${ng.length ? `<div class="hint" style="margin:6px 0 0;color:var(--warn)">注意が ${ng.length}件あります（書き出すことはできます）</div>` : ''}
    <p class="note">形式は PES（ブラザーの家庭用ミシンで広く読める版）。デザインは枠の中心に置かれます。PES には形や縫い方の設定が残らないので、続きを編集するには作業データも保存してください。</p></section>
  <section class="sec"><div class="sec-h">糸の順番 <small>${rows.length}色・糸替え ${st.ch}回</small><span class="r"><button class="btn sm" id="printBtn">印刷する</button></span></div>
    <table class="ttab">${rows.map((r, i) => `<tr><td class="n">${i + 1}</td><td><i style="background:${hexOf(r.c)}"></i> ${r.c} ${TH[r.c].nm}<div style="color:var(--sub);font-size:11px">${r.names.map(esc).join('、')}</div>${r.stop ? `<div class="stopnote">⏸ ${esc(r.stop)}</div>` : ''}</td><td class="n">${r.st.toLocaleString()}針</td></tr>`).join('')}</table></section>
  <section class="sec"><div class="sec-h">ほかの書き出し</div>
    <div class="exgrid"><button class="btn" id="saveBtn">作業データを保存</button><button class="btn" id="pngBtn" title="仕上がり表示と同じ見た目の画像。1mm を 30 画素で描く（原寸より細かい）">仕上がりの画像（PNG）</button><button class="btn" id="printActBtn" title="実寸の図・中心線・位置合わせのしるし">原寸で印刷</button></div></section>`;
}
function panelGuide(g) {
  const s = g.sym && (P.syms || []).find((x) => x.id === g.sym);
  return `<section class="sec"><div class="sec-h">ガイド</div>
    ${numF('角度', 'gA', Math.round(((g.a % 180) + 180) % 180 * 10) / 10, 0, 179.9, 0.5, '°')}
    <div class="f"><label class="nodrag">通る点</label><div class="ctl">X<input class="num" id="gX" value="${fx(g.p[0] / MM)}">Y<input class="num" id="gY" value="${fx(g.p[1] / MM)}"><span class="u">mm</span></div></div>
    <div class="f"><label class="nodrag">ミラー</label><select class="sel" id="gSym"><option value="">なし</option>${(P.syms || []).map((x) => `<option value="${x.id}" ${s && s.id === x.id ? 'selected' : ''}>${esc(symName(x))}</option>`).join('')}<option value="new-v">＋ 枠の中心で縦ミラー</option><option value="new-r">＋ 枠の中心で回転（6）</option></select></div>
    <p class="note">ミラーをつけると、ガイドの写しも出ます（点線）。写しにも吸い付きます。R で回す、G で動かすこともできます。</p>
    <div style="display:flex;gap:6px"><button class="btn sm" style="flex:1" id="gDup">複製</button><button class="btn sm" style="flex:1" id="gDel">消す</button></div></section>`;
}
function renderSide() {
  const side = $('#side');
  // 出す中身が変わったら（書き出しの画面へ・別のブロックへ）一番上から見せる
  const key = S.ws === 4 ? 'export' : S.sel.join(',') || (S.symSel ? 'sym' + S.symSel : S.guideSel ? 'g' + S.guideSel : 'doc'), y = key === S.sideKey ? side.scrollTop : 0; S.sideKey = key;
  if (S.sel.length && S.symSel) { S.symSel = null; S.symFrom = null; }   // ブロックを選んだら対称の設定は閉じる
  if (S.ws === 4) side.innerHTML = panelExport();
  else if (!S.sel.length && S.guideSel && (P.guides || []).some((g) => g.id === S.guideSel)) side.innerHTML = panelGuide(P.guides.find((g) => g.id === S.guideSel));
  else if (!S.sel.length && S.symSel && (P.syms || []).some((x) => x.id === S.symSel)) side.innerHTML = panelSym(P.syms.find((x) => x.id === S.symSel));
  else if (!S.sel.length) side.innerHTML = panelDoc();
  else if (S.sel.length > 1) side.innerHTML = panelMulti(selBlocks());
  else side.innerHTML = panelBlock(selBlocks()[0]);
  foldSections(side); side.scrollTop = y; bindSide();
}
// 右パネルの大項目（見出しのある欄）をたためるようにする。見出しをクリックで開け閉め。閉じた見出しはこのブラウザに覚えておく
// 見出しに入力欄があるもの（ブロックの名前）と、もともとたためる欄（くわしい設定・対称）はそのまま
let foldClosed = null;
function foldSections(side) {
  if (!foldClosed) { try { foldClosed = new Set(JSON.parse(localStorage.getItem('es-fold') || '[]')); } catch (e) { foldClosed = new Set(); } }
  side.querySelectorAll(':scope > section.sec').forEach((sec) => {
    const h = sec.firstElementChild; if (!h || !h.classList.contains('sec-h') || h.querySelector('input,select,textarea')) return;
    const t = (h.childNodes[0] && h.childNodes[0].nodeType === 3 ? h.childNodes[0].nodeValue : h.textContent).trim().replace(/\s.*$/, ''); if (!t) return;
    const key = (S.ws === 4 ? 'x:' : '') + t; sec.classList.add('fold'); sec.dataset.fold = key; if (foldClosed.has(key)) sec.classList.add('closed');
    h.onclick = (e) => { if (e.target.closest('button,a,input,select,.qhelp,label')) return; const c = sec.classList.toggle('closed'); if (c) foldClosed.add(key); else foldClosed.delete(key); try { localStorage.setItem('es-fold', JSON.stringify([...foldClosed])); } catch (er) { /* 覚えられなくても使える */ } };
  });
}
// 値の変更（ドラッグ中は取り消しに1回だけ積む）
let editT = 0;
function setVal(k, v, first) {
  const u = P.underlay;
  if (k === 'ulOpacity') { if (first) pushUndo('下絵の濃さ'); u.opacity = v / 100; invalidate({ photo: true }); scheduleSave(); return; }
  if (k === 'ulScale') { if (first) pushUndo('下絵の大きさ'); const cx = u.x + u.w / 2, cy = u.y + u.h / 2, k2 = v / 100; u.w = (u.iw || u.w) * k2; u.h = (u.ih || u.h) * k2; u.x = cx - u.w / 2; u.y = cy - u.h / 2; invalidate({ photo: true }); scheduleSave(); return; }
  if (k === 'edgeW') { if (first) pushUndo('ふちの幅'); selBlocks().forEach((x) => { x.edge = { ...edgeOf(x), width: Math.min(8, Math.max(0.8, v)) }; }); invalidate({ shapes: true }); scheduleSave(); return; }
  if (k === 'edgeLen') { if (first) pushUndo('ふちの針目の長さ'); selBlocks().forEach((x) => { x.edge = { ...edgeOf(x), len: Math.min(7, Math.max(1, v)) }; }); invalidate({}); scheduleSave(); return; }
  if (k === 'edgeDens') { if (first) pushUndo('ふちの間隔'); selBlocks().forEach((x) => { x.edge = { ...edgeOf(x), density: Math.min(1.5, Math.max(0.1, v)), dAuto: false }; }); invalidate({}); scheduleSave(); return; }
  if (k === 'autoSatinW') { if (first) pushUndo('サテンにする幅の上限'); P.autoSatinW = Math.max(5, Math.min(12, v)); scheduleSave(); return; }
  if (k === 'underMargin') { if (first) pushUndo('境目の重ね'); P.underMargin = Math.max(-3, Math.min(2, v)); invalidate({}); scheduleSave(); return; }
  if (['gradFrom', 'gradTo', 'gradR', 'gradA'].includes(k)) { if (first) pushUndo('密度のグラデーション'); selBlocks().forEach((x) => { if (!x.grad) return; if (k === 'gradFrom') x.grad.from = v; else if (k === 'gradTo') x.grad.to = v; else if (k === 'gradA') x.grad.a = v; else if (x.grad.type === 'radial') x.grad.r = v || null; else x.grad.len = v || null; }); invalidate({}); scheduleSave(); return; }
  if (k === 'symA' || k === 'symN' || k === 'symDist') { const sy = activeSym(); if (!sy) return; if (first) pushUndo('対称の設定'); if (k === 'symA') sy.a = v; else if (k === 'symDist') sy.mergeDist = Math.min(10, Math.max(0.1, v)); else sy.n = Math.min(24, Math.max(2, Math.round(v))); invalidate({ shapes: true }); scheduleSave(); return; }
  if (k === 'gA') { const g = (P.guides || []).find((x) => x.id === S.guideSel); if (!g) return; if (first) pushUndo('ガイドの角度'); g.a = v; renderOverlay(); scheduleSave(); return; }
  if (first) pushUndo('設定の変更');
  if (['tsize', 'tspacing', 'tradius', 'tline'].includes(k)) { selBlocks().forEach((b) => { if (b.kind !== 'text') return;
    if (k === 'tradius' && (b.arc === 'top' || b.arc === 'bottom')) { const r0 = (b.radius || 30) * MM, r1 = v * MM; b.y += b.arc === 'top' ? r0 - r1 : r1 - r0; }   // 円の中心を動かさない
    b[{ tsize: 'size', tspacing: 'spacing', tradius: 'radius', tline: 'lineHeight' }[k]] = v; textGeom(b); if (b.dirsAuto) b.dirs = textDirs(b); }); invalidate({ shapes: true }); scheduleSave(); return; }
  selBlocks().forEach((b) => {
    if (k === 'angle') { const g = b.dirs ? b.dirs[0] : autoDir(b)[0], m = G.lerp(g[0], g[3], 0.5), Lh = G.dist(g[0], g[3]) / 2, a = v * Math.PI / 180;
      const p0 = [m[0] - Math.cos(a) * Lh, m[1] - Math.sin(a) * Lh], p3 = [m[0] + Math.cos(a) * Lh, m[1] + Math.sin(a) * Lh]; b.dirs = [[p0, G.lerp(p0, p3, 1 / 3), G.lerp(p0, p3, 2 / 3), p3]]; b.dirsAuto = false; }
    else b[k] = v;
  });
  invalidate(['width', 'taperS', 'taperE', 'rows', 'rowGap'].includes(k) ? { shapes: true, side: k === 'rows' } : {}); scheduleSave();
}
function bindSide() {
  const side = $('#side'), b = S.sel.length === 1 ? byId(S.sel[0]) : null;
  const on2 = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; };
  side.querySelectorAll('[data-k]').forEach((inp) => {
    if (inp.classList.contains('seg')) { inp.querySelectorAll('button').forEach((bt) => bt.onclick = () => { let v = bt.dataset.val; if (v !== '' && !isNaN(+v)) v = +v;
      if (inp.dataset.k === 'tarc') { change('文字の並べ方', () => selBlocks().forEach((x) => { if (x.kind !== 'text') return;
        if (v !== 'none' && !x.radius) { const bb = G.bboxOf(blockPts(x)); x.radius = Math.max(15, Math.round(bb.w / MM / 2)); }
        x.arc = v === 'none' ? null : v; textGeom(x); if (x.dirsAuto) x.dirs = textDirs(x); }), { side: true, shapes: true, tools: true }); return; }
      if (['edgeType', 'edgeOrder', 'edgeShape', 'edgeNear'].includes(inp.dataset.k)) { const f = { edgeType: 'type', edgeOrder: 'order', edgeShape: 'shape', edgeNear: 'near' }[inp.dataset.k]; change('ふちの設定', () => selBlocks().forEach((x) => { x.edge = { ...edgeOf(x), [f]: v }; }), { side: true, shapes: true }); return; }
      if (inp.dataset.k === 'gradType') { change('密度のグラデーション', () => selBlocks().forEach((x) => { x.grad = v === 'none' ? null : { ...(x.grad || {}), type: v, from: (x.grad && x.grad.from) || x.density, to: (x.grad && x.grad.to) || Math.min(5, +(x.density * 3).toFixed(2)) }; }), { side: true }); return; }
      if (inp.dataset.k === 'gradCurve') { change('グラデーションの変わり方', () => selBlocks().forEach((x) => { if (x.grad) x.grad.curve = v; }), { side: true }); return; }
      if (inp.dataset.k === 'symStitchS') { const sy = activeSym(); if (sy) change('対称の縫い方', () => { sy.stitch = v; P.blocks.forEach((b) => { if (b.sym === sy.id) b.symStitch = 'auto'; }); }, { side: true }); return; }
      if (inp.dataset.k === 'symType') { const sy = activeSym(); if (sy) change('対称の種類', () => { sy.type = v; if (v !== 'mirror' && (!sy.n || sy.n < 2)) sy.n = v === 'kaleido' ? 3 : 6; }); return; }
      change('設定の変更', () => selBlocks().forEach((x) => { x[inp.dataset.k] = v; if (inp.dataset.k === 'start' && v === 'auto') x.pins = null; }), { side: true }); }); return; }
    const k = inp.dataset.k; let first = true;
    if (inp.tagName === 'SELECT') { const ef = { edgeType: 'type', edgeOrder: 'order', edgeShape: 'shape', edgeNear: 'near' }[k];
      inp.onchange = () => change(ef ? 'ふちの設定' : '設定の変更', () => selBlocks().forEach((x) => { if (ef) x.edge = { ...edgeOf(x), [ef]: inp.value }; else if (k === 'ghost' && !inp.value) delete x.ghost; else x[k] = inp.value; }), { side: true, shapes: !!ef }); return; }
    if (k === 'snapOn') { inp.onchange = () => { S.snap = inp.checked; }; return; }
    if (k === 'ulLock') { inp.onchange = () => { change('下絵の固定', () => { P.underlay.locked = inp.checked; S.ulSel = false; }, { side: true }); if (!inp.checked) { setTool('select'); toast('下絵の固定を外しました。下絵をドラッグで移動、四隅で大きさを変えられます'); } }; return; }
    if (k === 'edgeOn') { inp.onchange = () => change(inp.checked ? 'ふちを縫う' : 'ふちを縫わない', () => selBlocks().forEach((x) => { if (!['fill', 'text', 'punch'].includes(x.kind)) return; x.edge = { ...edgeOf(x), on: inp.checked }; if (!inp.checked) x.fillOff = false; }), { side: true, shapes: true }); return; }
    if (k === 'fillOn') { inp.onchange = () => { const bs = selBlocks(); if (!inp.checked && bs.some((x) => !(x.edge && x.edge.on))) { toast('面を縫わないのは、ふちを縫うときだけです'); inp.checked = true; return; } change(inp.checked ? '面を縫う' : '面を縫わない', () => bs.forEach((x) => { x.fillOff = !inp.checked; }), { side: true, shapes: true }); }; return; }
    if (k === 'autoSatin') { inp.onchange = () => change('細い面はサテンで作る', () => { P.autoSatin = inp.checked; }, { side: true }); return; }
    if (k === 'hideUnder') { inp.onchange = () => change('見えている形のとおりに縫う', () => { P.hideUnder = inp.checked; }, { side: true }); return; }
    if (k === 'ghostCover') { inp.onchange = () => change('縫わない面でも下を隠す', () => { P.ghostCover = inp.checked; }, { side: true }); return; }
    if (['symSnap', 'symClip', 'symMerge'].includes(k)) { inp.onchange = () => { const sy = activeSym(); if (sy) change('対称の設定', () => { sy[{ symSnap: 'snap', symClip: 'clip', symMerge: 'merge' }[k]] = inp.checked; }, { side: true, shapes: true }); }; return; }
    if (k === 'symAutoOn') { inp.onchange = () => { const sy = activeSym(); if (sy) change('これから作る形の対称', () => { P.symAuto = inp.checked ? sy.id : null; }, { side: true }); }; return; }
    if (k === 'tvert') { inp.onchange = () => change('縦書き', () => selBlocks().forEach((x) => { if (x.kind !== 'text') return; x.vertical = inp.checked; textGeom(x); if (x.dirsAuto) x.dirs = textDirs(x); }), { side: true, tools: true }); return; }
    if (k === 'tbold') { inp.onchange = () => change('太字', () => selBlocks().forEach((x) => { x.bold = inp.checked; textGeom(x); if (x.dirsAuto) x.dirs = textDirs(x); })); return; }
    if (inp.type === 'checkbox') { inp.onchange = () => change('設定の変更', () => selBlocks().forEach((x) => { x[k] = inp.checked; }), { side: true }); return; }
    inp.addEventListener('focus', () => { first = true; if (inp.value === '混在') inp.value = ''; });
    inp.addEventListener('input', () => {
      let v = inp.value;
      if (inp.classList.contains('num')) { if (!/^[\d.+\-*/() ]+$/.test(v)) return; try { v = +Function('return (' + v + ')')(); } catch (e) { return; } if (!isFinite(v)) return;
        const lab = inp.closest('.f') && inp.closest('.f').querySelector('label[data-scrub]'); if (lab) { const mn = +lab.dataset.min, mx = +lab.dataset.max; if (isFinite(mn) && v < mn) v = mn; if (isFinite(mx) && v > mx) v = mx; } }
      else v = +v;
      setVal(k, v, first); first = false;
      side.querySelectorAll(`[data-k="${k}"]`).forEach((o) => { if (o !== inp) o.value = v; });
    });
    inp.addEventListener('change', () => { first = true; invalidate({ side: true }); });
    if (inp.classList.contains('num')) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !imeKey(e)) inp.blur(); });
  });
  // − ＋ のボタン：1目盛り（Shift で 10）。押し続けると連続で。1回押している間の変更は取り消し1回分
  const stepBy = (k, dir, big, first) => {
    const lab = side.querySelector(`label[data-scrub="${k}"]`), num = side.querySelector(`input.num[data-k="${k}"]`); if (!lab || !num) return;
    const step = +lab.dataset.step, min = +lab.dataset.min, max = +lab.dataset.max, dec = Math.max(0, (String(lab.dataset.step).split('.')[1] || '').length);
    let v0 = parseFloat(num.value); if (!isFinite(v0)) v0 = min;
    const nv = +Math.min(max, Math.max(min, Math.round((v0 + dir * step * (big ? 10 : 1)) / step) * step)).toFixed(dec);
    if (nv === v0 && !first) return; setVal(k, nv, first); side.querySelectorAll(`[data-k="${k}"]`).forEach((o) => { o.value = nv; o.classList.remove('mixed'); });
  };
  side.querySelectorAll('button.sb').forEach((bt) => bt.onpointerdown = (e) => {
    e.preventDefault(); const k = bt.dataset.stp, d = +bt.dataset.d; let first = true, t = null;
    const once = () => { stepBy(k, d, e.shiftKey, first); first = false; };
    once(); t = setTimeout(function rep() { once(); t = setTimeout(rep, 70); }, 420);
    const stop = () => { clearTimeout(t); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); invalidate({ side: true }); };
    window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
  });
  side.querySelectorAll('input.num[data-k]').forEach((inp) => inp.addEventListener('keydown', (e) => {
    if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || imeKey(e) || !side.querySelector(`label[data-scrub="${inp.dataset.k}"]`)) return;
    e.preventDefault(); stepBy(inp.dataset.k, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey, !inp.dataset.stepping); inp.dataset.stepping = '1';
  }));
  side.querySelectorAll('input.num[data-k]').forEach((inp) => inp.addEventListener('keyup', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') delete inp.dataset.stepping; }));
  // ラベルを左右にドラッグして値を増減（Shiftで細かく）
  side.querySelectorAll('label[data-scrub]').forEach((lab) => lab.onpointerdown = (e) => {
    const k = lab.dataset.scrub, step = +lab.dataset.step, min = +lab.dataset.min, max = +lab.dataset.max, num = lab.parentElement.querySelector('.num');
    let v0 = parseFloat(num.value); if (isNaN(v0)) v0 = min; const x0 = e.clientX; let first = true; lab.setPointerCapture(e.pointerId);
    lab.onpointermove = (ev) => { let nv = v0 + Math.round((ev.clientX - x0) / (ev.shiftKey ? 12 : 3)) * step; nv = +Math.min(max, Math.max(min, nv)).toFixed(3);
      setVal(k, nv, first); first = false; side.querySelectorAll(`[data-k="${k}"]`).forEach((o) => o.value = nv); };
    lab.onpointerup = () => { lab.onpointermove = null; if (!first) invalidate({ side: true }); };
  });
  bindSymSection();
  const g = !S.sel.length && S.guideSel ? (P.guides || []).find((x) => x.id === S.guideSel) : null;
  on2('gX', 'onchange', (e) => { const v = parseFloat(e.target.value); if (g && isFinite(v)) change('ガイドの位置', () => { g.p = [v * MM, g.p[1]]; }); });
  on2('gY', 'onchange', (e) => { const v = parseFloat(e.target.value); if (g && isFinite(v)) change('ガイドの位置', () => { g.p = [g.p[0], v * MM]; }); });
  on2('gSym', 'onchange', (e) => { const v = e.target.value; change('ガイドのミラー', () => { g.sym = v === 'new-v' ? newSym('mirror', [0, 0], 90).id : v === 'new-r' ? newSym('radial', [0, 0], -90, 6).id : (v || null); cleanSyms(); }); });
  on2('gDup', 'onclick', () => change('ガイドを複製', () => { const n = addGuide([g.p[0] + 50, g.p[1] + 50], g.a); n.sym = g.sym; S.guideSel = n.id; }));
  on2('gDel', 'onclick', delGuide);
  on2('gAddV', 'onclick', () => change('ガイドを引く', () => { S.guideSel = addGuide([0, 0], 90).id; }));
  on2('gAddH', 'onclick', () => change('ガイドを引く', () => { S.guideSel = addGuide([0, 0], 0).id; }));
  on2('symAuto', 'onchange', (e) => { const v = e.target.value; change('これから作る形の対称', () => { P.symAuto = v === 'new-v' ? newSym('mirror', [0, 0], 90).id : v === 'new-p' ? newSym('radial', [0, 0], 0, 2).id : v === 'new-r' ? newSym('radial', [0, 0], -90, 6).id : (v || null); cleanSyms(); }); });
  side.querySelectorAll('[data-opensym]').forEach((x) => x.onclick = () => openSymPanel(x.dataset.opensym));
  side.querySelectorAll('[data-pickmotif]').forEach((c) => c.onclick = () => useMotif(c.dataset.pickmotif));
  side.querySelectorAll('.tcard').forEach((c) => c.onclick = () => {
    if (c.classList.contains('soon')) { toast('この縫い方は準備中です'); return; }
    S.typeOpen = false; change('縫い方の変更', () => { switchType(b, c.dataset.type); if (b.kind === 'fill' && !b.dirs) { b.dirs = autoDir(b); b.dirsAuto = true; } });
  });
  const tp = $('#tpick'); if (tp) tp.ontoggle = () => { S.typeOpen = tp.open; const g = tp.querySelector('.tc-go'); if (g) g.textContent = tp.open ? '閉じる' : '変える'; };
  side.querySelectorAll('#kindSeg button').forEach((bt) => bt.onclick = () => convertKind(b, bt.dataset.kind));
  // 選んだブロックの糸を変えると、これから作る形の糸もその色に（Illustrator と同じ）
  const th = $('#thBtn'); if (th) th.onclick = (e) => { e.stopPropagation(); openThreads(th, (no) => { S.curColor = no; change('糸の色の変更', () => selBlocks().forEach((x) => { x.c = no; }), { all: true }); }); };
  const adv = $('#adv'); if (adv) adv.ontoggle = () => { S.advOpen = adv.open; };
  const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; };
  on('txIn', 'oninput', (e) => { clearTimeout(S.txT); S.txT = setTimeout(() => change('文字の変更', () => { b.text = e.target.value || ' '; textGeom(b); if (b.dirsAuto) b.dirs = textDirs(b); }, { shapes: true, left: true }), 250); });
  on('txFont', 'onchange', (e) => change('フォントの変更', () => { b.font = e.target.value; textGeom(b); if (b.dirsAuto) b.dirs = textDirs(b); }));
  on('nmIn', 'onchange', (e) => change('名前の変更', () => { b.nm = e.target.value; }, { left: true }));
  on('addDir', 'onclick', () => change('向き線を足す', () => { addDirLine(b); if (S.ws === 1) setWs(2); }));
  side.querySelectorAll('[data-deldir]').forEach((x) => x.onclick = () => change('向き線を消す', () => { b.dirs.splice(+x.dataset.deldir, 1); }));
  side.querySelectorAll('[data-same]').forEach((x) => x.onclick = () => { S.sel = P.blocks.filter((y) => y.c === x.dataset.same).map((y) => y.id); invalidate({ side: true, tools: true }); });
  on('fabSel', 'onchange', (e) => change('生地', () => { P.fabric = e.target.value; }, { side: true }));
  on('fabAll', 'onclick', () => { const f = FABRICS[P.fabric]; change('生地に合わせる', () => P.blocks.forEach((x) => { if (x.kind !== 'line' && x.kind !== 'stitch' && x.kind !== 'feed') { x.pull = f.pull; if (x.kind === 'fill' || x.kind === 'text' || x.kind === 'punch') x.density = fabDensity(x.kind, x.type); } })); toast(`全部のブロックを「${f.nm}」に合わせました`, '元に戻す', doUndo); });
  on('hoopSel', 'onchange', (e) => { change('刺繍枠', () => { P.hoop = e.target.value; }); fitView(); });
  on('dName', 'onchange', (e) => change('デザイン名', () => { P.name = e.target.value || 'DESIGN'; }, { side: true }));
  on('eName', 'onchange', (e) => change('デザイン名', () => { P.name = e.target.value || 'DESIGN'; }, { side: true }));
  on('ulLoad', 'onclick', async () => { const f = await ES.store.pickFile('image/*'); if (f) setUnderlayFile(f); });
  on('ulDel', 'onclick', () => change('下絵を外す', () => { P.underlay = null; }));
  on('ulFit', 'onclick', () => change('下絵を枠に合わせる', () => { const u = P.underlay, h = hoopOf(), k = Math.min(h.w * MM * 0.9 / (u.iw || u.w), h.h * MM * 0.9 / (u.ih || u.h)); u.w = (u.iw || u.w) * k; u.h = (u.ih || u.h) * k; u.x = -u.w / 2; u.y = -u.h / 2; }));
  on('ulCenter', 'onclick', () => change('下絵を中央に', () => { const u = P.underlay; u.x = -u.w / 2; u.y = -u.h / 2; }));
  on('ulMeasure', 'onclick', startMeasure); on('ulAuto', 'onclick', openAutopunch);
  const ulNum = (id, fn) => on(id, 'onchange', (e) => { let v = e.target.value; if (!/^[\d.+\-*/() ]+$/.test(v)) return; try { v = +Function('return (' + v + ')')(); } catch (er) { return; } if (!isFinite(v)) return; change('下絵の大きさ・位置', () => fn(P.underlay, v), { photo: true, side: true }); });
  ulNum('ulW', (u, v) => { if (v <= 0) return; const k = v * MM / u.w, cx = u.x + u.w / 2, cy = u.y + u.h / 2; u.w *= k; u.h *= k; u.x = cx - u.w / 2; u.y = cy - u.h / 2; });
  ulNum('ulH', (u, v) => { if (v <= 0) return; const k = v * MM / u.h, cx = u.x + u.w / 2, cy = u.y + u.h / 2; u.w *= k; u.h *= k; u.x = cx - u.w / 2; u.y = cy - u.h / 2; });
  ulNum('ulX', (u, v) => { u.x = v * MM - u.w / 2; }); ulNum('ulY', (u, v) => { u.y = v * MM - u.h / 2; });
  on('copySet', 'onclick', () => copySettings(b)); on('addBorder', 'onclick', () => addBorder(b));
  side.querySelectorAll('[data-ord]').forEach((x) => x.onclick = () => { const v = x.dataset.ord; moveSel(v === 'first' || v === 'last' ? v : +v); });
  const ecb = $('#edgeCol'); if (ecb) ecb.onclick = (e) => { e.stopPropagation(); openThreads(ecb, (no) => change('ふちの糸の色', () => selBlocks().forEach((x) => { x.edge = { ...edgeOf(x), c: no }; }), { side: true, shapes: true })); };
  on('edgeColSame', 'onclick', () => change('ふちの糸の色', () => selBlocks().forEach((x) => { x.edge = { ...edgeOf(x), c: null }; }), { side: true, shapes: true }));
  on('gradMid', 'onclick', () => change('グラデーションの中心', () => { if (b.grad) delete b.grad.c; }));
  on('lnThick', 'onchange', (e) => { let v = parseFloat(e.target.value); if (!isFinite(v) || v <= 0) { e.target.value = 0; return; } v = Math.min(12, Math.max(0.8, v));
    const D = ES.model.DEF.column; change('線に太さを付ける', () => { b.kind = 'column'; b.type = 'satin'; for (const k2 in D) if (b[k2] == null) b[k2] = D[k2]; b.width = v; b.densAuto = true; }); });
  on('colToLine', 'onclick', () => { const D = ES.model.DEF.line; change('細い線にもどす', () => { b.kind = 'line'; b.type = 'run'; for (const k2 in D) if (b[k2] == null) b[k2] = D[k2]; }); });
  on('goStitch', 'onclick', () => setWs(2));
  on('txAutoDir', 'onclick', () => change('線ごとに直角にもどす', () => { b.dirs = textDirs(b); b.dirsAuto = true; }));
  on('satShort', 'onclick', () => change('糸の向きを短い方向に', () => { const a = shortAxisDeg(b); if (a != null) { b.dirs = autoDir(b, a); b.dirsAuto = true; } }));
  on('reseed', 'onclick', () => change('別の形にする', () => { b.seed = (b.seed || 1) + 1; }));
  on('mkAppl', 'onclick', openApplique); on('mkPatch', 'onclick', openPatch); bindAlign(side);
  on('mGroup', 'onclick', () => { const bs = selBlocks(); if (bs.every((x) => x.grp && x.grp === bs[0].grp)) ungroupSel(); else groupSel(); }); on('mLock', 'onclick', lockSel);
  const tc = (id, fn) => on(id, 'onchange', (e) => { const v = parseFloat(e.target.value); if (isFinite(v) && b) change('円の中心', () => { fn(v * MM); textGeom(b); if (b.dirsAuto) b.dirs = textDirs(b); }, { side: true, shapes: true }); });
  tc('tcx', (v) => { b.x = v; }); tc('tcy', (v) => { b.y = b.arc === 'top' ? v - (b.radius || 30) * MM : v + (b.radius || 30) * MM; });
  on('stopNote', 'onchange', (e) => change('止める理由', () => { b.stopNote = e.target.value; }, { side: true }));
  on('multiType', 'onchange', (e) => change('縫い方の変更', () => selBlocks().forEach((x) => switchType(x, e.target.value))));
  on('mFirst', 'onclick', () => pinSel('first')); on('mLast', 'onclick', () => pinSel('last')); on('mDel', 'onclick', delSel);
  side.querySelectorAll('[data-ckact="toSatin"]').forEach((bt) => bt.onclick = (e) => { e.stopPropagation();
    const c = checks().find((x) => x.act && x.act.id === 'toSatin'); if (!c) return;
    change('細い面をサテンにする', () => c.act.ids.forEach((id) => { const b = P.blocks.find((x) => x.id === id), a = b && ES.stitch.autoSatinProps(b, P.autoSatinW > 0 ? P.autoSatinW : 9); if (b && a) Object.assign(b, a); }));
    toast(`${c.act.ids.length}個の面をサテンにしました`, '元に戻す', doUndo); });
  side.querySelectorAll('.checks li.go').forEach((li) => li.onclick = () => { const c = checks()[+li.dataset.ck]; if (c.dens) { setWs(2); toggleDensity(true); } else if (c.kd) openKnockdown(); else if (c.ws) setWs(c.ws); else if (c.b) { setWs(2); selectBlock(c.b); zoomToSel(); } });
  on('pesBtn', 'onclick', exportPES); on('pesBtnTop', 'onclick', exportPES); on('saveBtn', 'onclick', saveProjectFile); on('printBtn', 'onclick', printThreads); on('printActBtn', 'onclick', printActual); on('pngBtn', 'onclick', () => RV.savePNG());
  // 生地の色：動かしている間は見た目だけ、離したら保存（取り消しに1回）
  const fabLive = (v) => { document.documentElement.style.setProperty('--fab', v); };
  ['fabCol', 'fabCol2'].forEach((id) => { on(id, 'oninput', (e) => fabLive(e.target.value)); on(id, 'onchange', (e) => change('生地の色', () => { P.fabColor = e.target.value; }, { side: true })); });
  side.querySelectorAll('[data-fabc]').forEach((x) => x.onclick = () => { change('生地の色', () => { P.fabColor = x.dataset.fabc; }, { side: true }); fabLive(P.fabColor); });
}
// ---- ふち取り ----
// 面のいちばん外側の輪
function outerRing(b) { const rings = ES.stitch.ringsOf(b); return rings.sort((x, y) => Math.abs(G.ringArea(y)) - Math.abs(G.ringArea(x)))[0] || null; }
// 輪の形（外の輪の中に穴が1つ）の面なら、真ん中を通る線と幅を返す
function ringMidline(b) {
  const rings = ES.stitch.ringsOf(b); if (rings.length !== 2) return null;
  const [outer, inner] = rings.sort((x, y) => Math.abs(G.ringArea(y)) - Math.abs(G.ringArea(x)));
  if (!G.inside(inner[0], [outer])) return null;
  const o = G.resample(outer.concat([outer[0]]), 15, false).slice(0, -1), ws = [], mids = [];
  for (const p of o) { let best = null, bd = Infinity; for (const q of inner) { const d = G.dist(p, q); if (d < bd) { bd = d; best = q; } } ws.push(bd); mids.push(G.lerp(p, best, 0.5)); }
  const sorted = ws.slice().sort((x, y) => x - y), w = sorted[Math.floor(sorted.length / 2)];
  if (sorted[Math.floor(sorted.length * 0.9)] > w * 2) return null;   // 幅のばらつきが大きいものは帯にしない
  const pts = G.simplifyRing(mids, 2);
  return { path: G.smoothPath(pts, true, 0.8), width: Math.round(w / MM * 10) / 10 };
}
// 外周に沿うサテンの帯。帯の中心を形のふちに置く（外と内に半分ずつかかり、面のふちのギザギザを隠す）
// 内側へ寄せると、とがった角やへこんだ角で線が自分と交差してこぶができるので寄せない
function outlinePath(b, w) {
  const r = outerRing(b); if (!r) return null;
  return G.smoothPath(G.simplifyRing(r, 2), true, 0.6);
}
function addBorder(b) {
  if (!b || !['fill', 'text', 'punch'].includes(b.kind)) { toast('面のブロックを選んでください'); return; }
  change('ふちをサテンで縫う', () => { b.edge = { ...edgeOf(b), on: true, type: 'satin', width: b.edge && b.edge.on ? edgeOf(b).width : 3.0 }; }, { side: true, shapes: true });
  toast('このブロックのふち（線）をサテンで縫うようにしました。幅・色・縫う順は右の「ふち（線）」で変えられます');
  setTimeout(() => { const x = document.getElementById('edgeSec'); if (x) x.scrollIntoView({ block: 'center' }); }, 60);
}

// 種類の変換（面・柱・線）
function convertKind(b, kind) {
  if (b.kind === kind) return;
  const D = ES.model.DEF[kind];
  if (b.kind === 'fill' && kind === 'column') {
    // 輪の形ならその真ん中を通る帯に、そうでなければ外周に沿う帯にする
    const m = ringMidline(b), w = m ? m.width : 3.5, path = m ? m.path : outlinePath(b, w);
    if (!path) return;
    change('柱に変える', () => { b.kind = 'column'; b.type = 'satin'; b.paths = [path]; b.width = w; b.dirs = null; for (const k in D) if (b[k] == null) b[k] = D[k]; });
    toast(m ? `輪の真ん中を通るサテン（幅 ${w}mm）にしました` : '外周に沿うサテン（幅 3.5mm）にしました');
    return;
  }
  change(`${KIND[kind]}に変える`, () => {
    if (kind === 'fill') b.paths.forEach((p) => { p.closed = true; });
    b.kind = kind; b.type = D.type;
    for (const k in D) if (b[k] == null) b[k] = D[k];
    if (kind === 'column' && !b.width) b.width = 3;
    if (kind === 'fill' && !b.dirs) { b.dirs = autoDir(b); b.dirsAuto = true; }
  });
}
function copySettings(b) {
  const others = P.blocks.filter((x) => x !== b && x.kind === b.kind); if (!others.length) { toast('同じ種類のほかのブロックがありません'); return; }
  const keys = ['type', 'density', 'len', 'stagger', 'pull', 'ul', 'ulInset', 'tieIn', 'tieOut', 'trim', 'maxLen', 'minLen', 'reps', 'width'];
  change('設定をほかのブロックへ', () => others.forEach((x) => keys.forEach((k) => { if (b[k] !== undefined) x[k] = b[k]; })));
  toast(`${others.length}個の${KIND[b.kind]}ブロックに設定を写しました`, '元に戻す', doUndo);
}
function printThreads() {
  const rows = colorRows(), st = stats(), w = window.open('', '_blank');
  if (!w) { toast('ポップアップが止められました。ブラウザの設定を確認してください'); return; }
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(P.name)} 糸の順番</title><style>body{font-family:-apple-system,"Hiragino Sans",sans-serif;padding:24px}td{padding:6px 10px;border-bottom:1px solid #ddd}i{display:inline-block;width:16px;height:16px;border:1px solid #999;vertical-align:-3px}</style>
    <h2>${esc(P.name)}</h2><p>針数 ${st.st.toLocaleString()}・色 ${rows.length}・糸替え ${st.ch}回・約${st.min}分</p><table>${rows.map((r, i) => `<tr><td>${i + 1}</td><td><i style="background:${hexOf(r.c)}"></i> ${r.c} ${TH[r.c].nm}</td><td>${r.names.map(esc).join('、')}${r.stop && i ? `<br><small>⏸ ${esc(r.stop)}</small>` : ''}</td><td>${r.st.toLocaleString()}針</td></tr>`).join('')}</table><script>print()<\/script>`);
  w.document.close();
}

// ---- 糸の色を選ぶ ----
function openThreads(anchor, onPick) {
  closePops(); const r = anchor.getBoundingClientRect(), p = document.createElement('div'); p.className = 'pop';
  p.style.left = Math.min(r.left, innerWidth - 300) + 'px'; p.style.top = Math.min(r.bottom + 6, innerHeight - 320) + 'px';
  p.innerHTML = `<div style="display:flex;gap:6px"><input class="txt" placeholder="番号か名前で探す（例: 209、アオ）" id="thQ"><button class="btn sm" id="thDrop" title="下絵の色から一番近い糸を選ぶ">スポイト</button></div>
    <div class="thgrid" id="thGrid"></div><div class="thinfo" id="thInfo"><span>ブラザー刺繍糸</span><span>${ES.threads.THREADS.length}色</span></div>`;
  document.body.appendChild(p);
  const draw = (q) => {
    $('#thGrid').innerHTML = ES.threads.THREADS.filter((t) => !q || t.no.includes(q) || t.nm.includes(q)).map((t) => `<span class="chip" style="background:${t.hex}" data-no="${t.no}" title="${t.no} ${t.nm}"></span>`).join('');
    $('#thGrid').querySelectorAll('.chip').forEach((c) => {
      c.onmouseenter = () => { $('#thInfo').innerHTML = `<span>${c.dataset.no} ${TH[c.dataset.no].nm}</span><span>ミシンの色番号 ${TH[c.dataset.no].pec}</span>`; };
      c.onclick = (e) => { e.stopPropagation(); closePops(); onPick(c.dataset.no); };
    });
  };
  draw(''); $('#thQ').oninput = (e) => draw(e.target.value.trim()); $('#thQ').focus();
  // Enter で一覧の先頭の糸を選ぶ・Esc で閉じる
  $('#thQ').onkeydown = (e) => { if (imeKey(e)) return; if (e.key === 'Enter') { const c = $('#thGrid .chip'); if (c) { closePops(); onPick(c.dataset.no); } e.preventDefault(); } else if (e.key === 'Escape') closePops(); }; p.onclick = (e) => e.stopPropagation();
  $('#thDrop').onclick = (e) => { e.stopPropagation(); closePops(); startEyedrop(onPick); };
}
function closePops() { document.querySelectorAll('.pop,.ctxm').forEach((x) => x.remove()); }

// ---- 右クリックメニュー（入れ子なし。同じ操作は右パネルかメニューにも入口がある） ----
function openCtxMenu(x, y) {
  closePops(); const m = document.createElement('div'); m.className = 'ctxm';
  // よく使う項目だけを出し、残りは「その他」にまとめる（縫い順の画面では、縫う順の固定を前に出す）
  const ord = S.ws === 3
    ? [['縫う順：最初へ', '⇧⌘[', () => moveSel('first')], ['縫う順：1つ前へ', '⌘[', () => moveSel(-1)], ['縫う順：1つ後へ', '⌘]', () => moveSel(1)], ['縫う順：最後へ', '⇧⌘]', () => moveSel('last')], ['先頭に固定する', '', () => pinSel('first')], ['最後に固定する', '', () => pinSel('last')], ['固定をやめる', '', () => pinSel(null)]]
    : [['重なり：一番手前へ', '⇧⌘]', () => moveSel('last')], ['重なり：1つ手前へ', '⌘]', () => moveSel(1)], ['重なり：1つ奥へ', '⌘[', () => moveSel(-1)], ['重なり：一番奥へ', '⇧⌘[', () => moveSel('first')]];
  const main = [['糸の色を変える…', '', () => { const t = $('#thBtn'); if (t) t.click(); }], ['複製', '⌘D', dupSel], ['削除', '⌫', delSel], '-', ...ord, '-',
    ['同じ色をすべて選ぶ', '', () => { const c = selBlocks()[0].c; S.sel = P.blocks.filter((b) => b.c === c).map((b) => b.id); invalidate({ side: true }); }], ['グループにする', '⌘G', groupSel], ['ロック', '⌘L', lockSel], '-', ['その他', '▸', null]];
  const more = [['縫い方を変える…', '', () => { if (S.ws !== 2) setWs(2); }], ...(S.ws === 3 ? [] : [['先頭に固定する（縫う順）', '', () => pinSel('first')], ['最後に固定する（縫う順）', '', () => pinSel('last')], ['固定をやめる', '', () => pinSel(null)]]), '-',
    ['ふちをサテンで縫う', '', () => addBorder(selBlocks()[0])], ['アップリケにする…', '', openApplique], ['ワッペンにする…', '', openPatch], '-',
    ['グループを解除', '⇧⌘G', ungroupSel], ['設定だけ貼り付け', '⌥⌘V', () => pasteAttrs(true)], ['枠の中央へ', '', () => alignSel('hoop')], ['ここを拡大', '', zoomToSel], '-', ['パーツとして登録', '', addPart], ['模様の元として登録', '', addMotifFromSel], '-', ['もどる', '◂', null]];
  const show = (items) => {
    m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<div class="mi" data-i="${i}"><span>${it[0]}</span><kbd>${it[1]}</kbd></div>`).join('');
    m.querySelectorAll('.mi').forEach((d) => d.onclick = (e) => { e.stopPropagation(); const it = items[+d.dataset.i]; if (!it[2]) { show(it[0] === 'その他' ? more : main); place(); return; } closePops(); it[2](); });
  };
  const place = () => { m.style.left = Math.min(x, innerWidth - 230) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px'; };
  show(main); document.body.appendChild(m); place();
}

// ---- コマンド検索（⌘K） ----
function commands() {
  const c = [];
  Object.entries(TOOLS).forEach(([k, [nm, key]]) => c.push({ t: `ツール：${nm}`, k: key, f: () => setTool(k) }));
  [['デザイン', '⌘1', 1], ['縫い方', '⌘2', 2], ['縫い順', '⌘3', 3], ['書き出し', '⌘4', 4]].forEach(([n, k, w]) => c.push({ t: `画面：${n}`, k, f: () => setWs(w) }));
  [['形', 'shape'], ['縫い目', 'stitch'], ['仕上がり', 'real']].forEach(([n, v]) => c.push({ t: `表示：${n}`, k: '', f: () => setView(v) }));
  STRATS.forEach(([k, l]) => c.push({ t: `縫い順を自動で並べる：${l}`, k: '', f: () => { setWs(3); applyStrat(k, true); } }));
  ['行の間隔', '針目の長さ', '引き補正', '下縫い', '止め縫い', '角度', '長い針を分ける', '幅', 'ふちも縫う', 'ふちの形', '近くのふち', '密度のグラデーション', '糸の向き', '対称', '始まりを細く', '終わりを細く'].forEach((n) => c.push({ t: `設定：${n}`, k: '', sub: '選んでいるブロックの欄へ', f: () => focusField(n) }));
  c.push({ t: '作業データを保存（ダウンロード）', k: '⌘S', f: saveProjectFile }, { t: '作業データを開く', k: '⌘O', f: openFileDialog }, { t: '下絵を読み込む', k: '', f: async () => { const f = await ES.store.pickFile('image/*'); if (f) setUnderlayFile(f); } },
    { t: 'PESを書き出す', k: '⌘E', f: exportPES }, { t: '見本を開く（鳥のワッペン）', k: '', f: openSample }, { t: '新しく作る', k: '', f: showEmpty },
    { t: 'ショートカット一覧', k: '?', f: showKeys }, { t: 'パッチノートを見る', k: '', f: openPatchNotes }, { t: '使い方（マニュアル）を見る', k: '', f: openManual }, { t: 'チュートリアル（作りたいものから探す）', k: '', f: openTutorials }, { t: '取り消し', k: '⌘Z', f: doUndo }, { t: 'やり直し', k: '⇧⌘Z', f: doRedo },
    { t: '画面の色を切り替える（ダーク／ライト）', k: '', f: toggleTheme }, { t: 'パーツとして登録', k: '', f: addPart }, { t: '模様の元として登録', k: '', f: addMotifFromSel }, { t: 'ライブラリを開く', k: '', f: () => { S.leftTab = 'lib'; renderLeft(); } }, { t: 'ライブラリを書き出す', k: '', f: exportLibrary }, { t: 'ライブラリを読み込む', k: '', f: importLibrary }, { t: '縦ミラー', k: '', f: () => startMirrorPlace('mirror', 90) }, { t: '横ミラー', k: '', f: () => startMirrorPlace('mirror', 0) }, { t: '点対称', k: '', f: () => startMirrorPlace('point') }, { t: '回転対称', k: '', f: () => startMirrorPlace('radial', null, 6) }, { t: '万華鏡', k: '', f: () => startMirrorPlace('kaleido', null, 3) }, { t: '対称を確定', k: '', f: applySym }, { t: '対称の設定を開く', k: '', f: () => { const sy = activeSym() || (P.syms || [])[0]; if (sy) openSymPanel(sy.id); else toast('まだ対称がありません'); } }, { t: '定規の表示・非表示', k: '⌘R', f: () => { S.rulers = S.rulers === false; renderRulers(); } }, { t: 'ガイドの表示・非表示', k: '⌘;', f: () => { S.showGuides = S.showGuides === false; renderOverlay(); } }, { t: '選んだものの中心にガイド', k: '⌘5', f: guidesFromSel }, { t: 'パスをつなぐ・閉じる', k: '⌘J', f: joinPaths }, { t: '点を編集する（ダブルクリック）', k: 'Enter', f: toggleEditMode }, { t: '隠す', k: 'H', f: hideSel }, { t: 'すべて表示', k: 'Alt+H', f: unhideAll }, { t: '移動（その場で）', k: 'G', f: () => startModal('G') }, { t: '回転（その場で）', k: 'R', f: () => startModal('R') }, { t: '拡大縮小（その場で）', k: 'S', f: () => startModal('S') }, { t: '下絵：2点で長さを合わせる', k: '', f: startMeasure }, { t: 'ツールオプションバーの表示・非表示', k: '', f: () => $('#app').classList.toggle('noctx') }, { t: 'すべて選択', k: '⌘A', f: selectAll },
    { t: 'アップリケにする', k: '', f: openApplique }, { t: 'ワッペンにする', k: '', f: openPatch }, { t: 'グループにする', k: '⌘G', f: groupSel }, { t: 'グループを解除', k: '⇧⌘G', f: ungroupSel },
    { t: 'ロック', k: '⌘L', f: lockSel }, { t: 'ロックをすべて外す', k: '⌥⌘L', f: unlockAll }, { t: '設定だけ貼り付け（色も）', k: '⌥⌘V', f: () => pasteAttrs(true) }, { t: '設定だけ貼り付け（色はそのまま）', k: '', f: () => pasteAttrs(false) },
    { t: '原寸で印刷', k: '', f: printActual }, { t: '下絵からまるごと作る（オートパンチ）', k: '', f: openAutopunch }, { t: 'PES を読み込む', k: '', f: async () => { const f = await ES.store.pickFile('.pes,.pec'); if (f) importPESFile(f); } }, { t: 'タオル用の下敷き', k: '', f: openKnockdown }, { t: 'しつけ', k: '', f: openBasting }, { t: '密度マップ', k: '', f: () => toggleDensity(!S.densOn) }, { t: 'SVG を形として読み込む', k: '', f: async () => { const f = await ES.store.pickFile('.svg,image/svg+xml'); if (f) importSVGFile(f); } },
    ...ALIGN_BTNS.map(([k, t]) => ({ t: `整列：${t}`, k: '', f: () => alignSel(k) })));
  // メニューの項目も全部引けるようにする（同じ名前がすでにあれば足さない）
  const seen = new Set(c.map((x) => x.t.replace(/[…（）()]/g, '')));
  Object.entries(MENUS).forEach(([m, its]) => its.forEach((i) => { if (i === '-') return; const t = i[0].replace(/…$/, ''); if (!seen.has(t.replace(/[…（）()]/g, ''))) { c.push({ t, k: i[1], sub: m + 'メニュー', f: i[2] }); seen.add(t); } }));
  return c;
}
function openPalette() {
  closePops(); document.querySelectorAll('.pal').forEach((x) => x.remove()); const w = document.createElement('div'); w.className = 'pal';
  w.innerHTML = `<div class="pal-box"><input placeholder="やりたいことを入力（例: 下縫い、色優先、ペン）" id="palQ"><div class="pal-list" id="palL"></div></div>`;
  document.body.appendChild(w); let cur = 0, list = [];
  const draw = (q) => { list = commands().filter((c) => !q || c.t.toLowerCase().includes(q.toLowerCase())); cur = Math.max(0, Math.min(cur, list.length - 1));
    $('#palL').innerHTML = list.map((c, i) => `<div class="mi${i === cur ? ' cur' : ''}" data-i="${i}"><span>${c.t}${c.sub ? `<small>${c.sub}</small>` : ''}</span><kbd>${c.k}</kbd></div>`).join('') || '<div class="mi">見つかりません</div>';
    $('#palL').querySelectorAll('.mi[data-i]').forEach((d) => d.onclick = () => run(+d.dataset.i)); };
  const run = (i) => { const c = list[i]; w.remove(); if (c) c.f(); };
  $('#palQ').oninput = (e) => { cur = 0; draw(e.target.value); };
  $('#palQ').onkeydown = (e) => { if (imeKey(e)) return; if (e.key === 'ArrowDown') { cur = Math.min(list.length - 1, cur + 1); draw($('#palQ').value); e.preventDefault(); } else if (e.key === 'ArrowUp') { cur = Math.max(0, cur - 1); draw($('#palQ').value); e.preventDefault(); } else if (e.key === 'Enter') run(cur); else if (e.key === 'Escape') w.remove(); };
  w.onclick = (e) => { if (e.target === w) w.remove(); }; draw(''); $('#palQ').focus();
}
function focusField(n) {
  if (S.sel.length !== 1) { toast('先にブロックを1つ選んでください'); return; } if (S.ws === 4) setWs(2);
  if (['下縫い', '止め縫い', '長い針を分ける', '引き補正'].includes(n)) { S.advOpen = true; renderSide(); }
  if (n === '対称') { S.symOpen = true; renderSide(); }
  const lab = [...$('#side').querySelectorAll('.f>label,.f .tgl,.sub-h,summary')].find((l) => l.textContent.includes(n));
  if (lab) { lab.scrollIntoView({ block: 'center' }); const row = lab.closest('.f') || lab; row.animate([{ background: 'var(--sel)' }, { background: 'transparent' }], { duration: 1600 }); }
  else toast(`このブロックには「${n}」の設定がありません`);
}
// キー操作の一覧（docs/keymap.md と同じ内容）
const KEYLIST = [
  ['ツール', [['V', '選択'], ['A', 'ダイレクト選択（点と線）'], ['ダブルクリック / Enter', 'ブロックの点を編集（Tab でも切り替え）'], ['⌘[ / ⌘]', '重なりを1つ奥 / 手前（縫い順の画面では縫う順を1つ前 / 後）'], ['⇧⌘[ / ⇧⌘]', '重なりを一番奥 / 手前（縫い順の画面では縫う順の最初 / 最後）'], ['一覧をドラッグ', '重なり（縫い順の画面では縫う順）を入れ替え'], ['Esc', 'どのツールでも：途中の操作をやめる → 選択ツールにもどる → 選択を外す'], ['P', 'ペン'], ['+ / -', '点を追加 / 削除'], ['Shift+C', 'アンカーポイント（ハンドルを出す）'], ['M / L', '長方形 / 楕円'], ['Shift+M / Shift+L', '多角形 / 星'], ['Q', '投げ縄'], ['Y', '色で選ぶ'], ['I', 'スポイト'], ['T', '文字'], ['C', '柱'], ['K', 'マニュアルパンチ（使用中は Z/X/V/B で直線ブロック・曲線ブロック・走り・送り）'], ['D', '向き線'], ['E', '入口'], ['Shift+O', 'クリック順'], ['O', 'ミラー（Alt＋クリックで点対称）'], ['Z', 'ズーム'], ['Space＋ドラッグ', '画面を動かす']]],
  ['その場で変形（Blender 風）', [['G / R / S', '移動 / 回転 / 拡大縮小'], ['変形中に X / Y', 'その向きだけ'], ['変形中に数字', '値を入れる（mm・度・倍率）'], ['S → 0 → X', 'X の位置をそろえる（Y も同様）'], ['変形中に Ctrl', '刻みに吸い付く'], ['変形中に Shift', '細かく'], ['クリック / Enter', '確定'], ['Esc / 右クリック', '取り消し'], ['Shift+D', '複製してそのまま移動']]],
  ['点の編集', [['Alt＋点をドラッグ', 'ハンドルを出す'], ['点をダブルクリック', '角 ⇔ 曲線'], ['Alt＋ハンドルをドラッグ', '片側だけ動かす'], ['線をドラッグ', '曲げる'], ['Shift＋ドラッグ', '45°ごと'], ['⌘A（点の編集中）', 'すべての点を選ぶ'], ['⌘J', 'パスをつなぐ・閉じる'], ['向き線をクリック', '線を選ぶ（点なら点だけ。Shift で追加）'], ['向き線を選んで G/R/S', '動かす・回す・拡大縮小'], ['向き線を選んで Delete', '消す']]],
  ['そのほか', [['スクロール', '画面を動かす（Shift で横）'], ['⌥＋スクロール / ⌘＋スクロール / ピンチ', 'ズーム'], ['X / Delete / ⌘⌫', '削除'], ['H / Alt+H', '隠す / すべて表示'], ['⌘C / ⌘V / ⌘D', 'コピー / 貼り付け / 複製'], ['⌘Z / ⇧⌘Z', '取り消し / やり直し'], ['.（ピリオド）', '選んだものを画面いっぱいに'], ['Home / ⌘0', '全体を表示'], ['矢印（Shift）', '0.1mm（1mm）動かす'], ['⌘1〜⌘4', '画面の切り替え'], ['⌘K', 'コマンド検索'], ['⌘B', 'ブロックの一覧（表）'], ['数値の欄で ↑↓', '1目盛り増減（Shift で 10）'], ['⌘S / ⌘O / ⌘E', '保存 / 開く / PES 書き出し'], ['⌘R', '定規'], ['⌘; / ⌥⌘;', 'ガイドの表示 / ロック'], ['⌘5', '選んだものの中心にガイド'], ['定規からドラッグ', 'ガイドを引く'], ['Ctrl を押しながら', '吸い付かない'], ['⌘G / ⇧⌘G', 'グループ / 解除'], ['Alt＋クリック', 'グループの中の1つだけ選ぶ'], ['⌘L / ⌥⌘L', 'ロック / すべて外す'], ['⌥⌘V', '設定だけ貼り付け']]],
];
function showKeys() {
  document.querySelectorAll('.pal').forEach((x) => x.remove()); const w = document.createElement('div'); w.className = 'pal';
  w.innerHTML = `<div class="pal-box" style="width:860px;max-height:84vh"><div style="padding:14px 20px 0;font-weight:700">キー操作 <span style="color:var(--sub);font-weight:500;font-size:12px">Illustrator を基本に、Blender・Plasticity の「その場で変形」を混ぜています</span></div><div class="keys">${KEYLIST.map(([g, list]) => `<section><div class="kg">${g}</div>${list.map(([k, n]) => `<div><span>${n}</span><kbd>${k}</kbd></div>`).join('')}</section>`).join('')}</div></div>`;
  document.body.appendChild(w); w.onclick = () => w.remove();
}
function openPatchNotes() { window.open('patchnotes.html', '_blank'); }
function openManual() { window.open('manual.html', '_blank'); }
function openTutorials() { window.open('tutorials.html', '_blank'); }

// ---- メニュー ----
const MENUS = {
  'ファイル': [['新しく作る…', '', () => showEmpty()], ['作業データを開く…', '⌘O', () => openFileDialog()], ['見本を開く（鳥のワッペン）', '', () => openSample()], '-', ['下絵を読み込む…', '', async () => { const f = await ES.store.pickFile('image/*'); if (f) setUnderlayFile(f); }], ['SVG を形として読み込む…', '', async () => { const f = await ES.store.pickFile('.svg,image/svg+xml'); if (f) importSVGFile(f); }], ['PES を読み込む…', '', async () => { const f = await ES.store.pickFile('.pes,.pec'); if (f) importPESFile(f); }], '-', ['作業データを保存（ダウンロード）', '⌘S', () => saveProjectFile()], ['PESを書き出す', '⌘E', () => exportPES()], ['糸の順番を印刷…', '', () => printThreads()], ['原寸で印刷…', '', () => printActual()], '-', ['ライブラリを開く', '', () => { S.leftTab = 'lib'; renderLeft(); }], ['選んだものをパーツとして登録', '', () => addPart()], ['選んだ線・面を模様の元として登録', '', () => addMotifFromSel()], ['ライブラリを書き出す（.stitchlib）', '', () => exportLibrary()], ['ライブラリを読み込む', '', () => importLibrary()]],
  '編集': [['取り消し', '⌘Z', () => doUndo()], ['やり直し', '⇧⌘Z', () => doRedo()], '-', ['コピー', '⌘C', () => copySel()], ['貼り付け', '⌘V', () => pasteClip()], ['複製', '⌘D', () => dupSel()], ['削除', '⌫', () => delSel()], ['設定だけ貼り付け', '⌥⌘V', () => pasteAttrs(true)], '-', ['すべて選択', '⌘A', () => selectAll()], '-', ['グループにする', '⌘G', () => groupSel()], ['グループを解除', '⇧⌘G', () => ungroupSel()], ['ロック', '⌘L', () => lockSel()], ['ロックをすべて外す', '⌥⌘L', () => unlockAll()]],
  '作る': [['下絵からまるごと作る（オートパンチ）…', '', () => openAutopunch()], '-', ['アップリケにする…', '', () => openApplique()], ['ワッペンにする…', '', () => openPatch()], ['ふちをサテンで縫う', '', () => addBorder(selBlocks()[0])], '-', ['タオル用の下敷き…', '', () => openKnockdown()], ['しつけ…', '', () => openBasting()]],
  'ブロック': [['点を編集する', 'ダブルクリック', () => toggleEditMode()], ['パスをつなぐ・閉じる', '⌘J', () => joinPaths()], ['柱（サテン）に変える', '', () => { const b = selBlocks()[0]; if (b) convertKind(b, 'column'); }], '-', ['隠す', 'H', () => hideSel()], ['すべて表示', '⌥H', () => unhideAll()], '-', ['重なり：一番手前へ', '⇧⌘]', () => moveSel('last')], ['重なり：1つ手前へ', '⌘]', () => moveSel(1)], ['重なり：1つ奥へ', '⌘[', () => moveSel(-1)], ['重なり：一番奥へ', '⇧⌘[', () => moveSel('first')], '-', ['左右反転', '', () => flipSel(true)], ['上下反転', '', () => flipSel(false)], '-', ['整列：左', '', () => alignSel('l')], ['整列：左右中央', '', () => alignSel('hc')], ['整列：右', '', () => alignSel('r')], ['整列：上', '', () => alignSel('t')], ['整列：上下中央', '', () => alignSel('vc')], ['整列：下', '', () => alignSel('b')], ['横に等間隔', '', () => alignSel('dh')], ['縦に等間隔', '', () => alignSel('dv')], ['枠の中央へ', '', () => alignSel('hoop')], '-', ['対称：縦ミラー（軸を置く）', '', () => startMirrorPlace('mirror', 90)], ['対称：横ミラー（軸を置く）', '', () => startMirrorPlace('mirror', 0)], ['対称：点対称', '', () => startMirrorPlace('point')], ['対称：回転対称（6）', '', () => startMirrorPlace('radial', null, 6)], ['対称：万華鏡（3）', '', () => startMirrorPlace('kaleido', null, 3)], ['対称の設定を開く…', '', () => { const sy = activeSym() || (P.syms || [])[0]; if (sy) openSymPanel(sy.id); else toast('まだ対称がありません'); }], ['対称を確定（実体にする）', '', () => applySym()], ['対称を外す', '', () => clearSym()]],
  '縫い': [['生地の設定（作品の設定）', '', () => { S.sel = []; if (S.ws === 4) setWs(1); invalidate({ all: true }); }], '-', ['自動で並べる…', '', () => setWs(3)], ['クリックした順に並べる', '⇧O', () => startPick()], '-', ['縫いの再生', '', () => setWs(3)]],
  '表示': [['形', '', () => setView('shape')], ['縫い目', '', () => setView('stitch')], ['仕上がり', '', () => setView('real')], '-', ['下絵', '', () => $('#chkPhoto').click()], ['下縫い', '', () => $('#chkUnder').click()], ['針の点', '', () => $('#chkPts').click()], ['密度マップ', '', () => toggleDensity(!S.densOn)], '-', ['ブロックの一覧（表）', '⌘B', () => toggleTable()], ['ツールオプションバー', '', () => $('#app').classList.toggle('noctx')], ['定規', '⌘R', () => { S.rulers = S.rulers === false; renderRulers(); }], ['ガイド', '⌘;', () => { S.showGuides = S.showGuides === false; renderOverlay(); }], ['ガイドのロック', '⌥⌘;', () => { S.guidesLocked = !S.guidesLocked; }], ['選んだものの中心にガイド', '⌘5', () => guidesFromSel()], '-', ['全体を表示', '⌘0', () => fitView()], ['選んだものを表示', '', () => zoomToSel()], '-', ['ダーク／ライト', '', () => toggleTheme()]],
  'ヘルプ': [['使い方（マニュアル）', '', () => openManual()], ['チュートリアル（作りたいものから探す）', '', () => openTutorials()], ['ショートカット一覧', '?', () => showKeys()], ['コマンド検索', '⌘K', () => openPalette()], ['パッチノート（変更の記録）', '', () => openPatchNotes()]],
};
function buildMenus() {
  $('#menus').innerHTML = Object.entries(MENUS).map(([m, its], mi) => `<div class="menu"><button>${m}</button><div class="dd">${its.map((i, ii) => i === '-' ? '<hr>' : `<div class="mi" data-m="${mi}" data-i="${ii}"><span>${i[0]}</span><kbd>${i[1]}</kbd></div>`).join('')}</div></div>`).join('');
  document.querySelectorAll('.menu>button').forEach((b) => b.onclick = (e) => { e.stopPropagation(); const m = b.parentElement, was = m.classList.contains('open'); document.querySelectorAll('.menu.open').forEach((x) => x.classList.remove('open')); if (!was) m.classList.add('open'); });
  document.querySelectorAll('.dd .mi').forEach((d) => d.onclick = (e) => { e.stopPropagation(); const it = Object.values(MENUS)[+d.dataset.m][+d.dataset.i]; document.querySelectorAll('.menu.open').forEach((x) => x.classList.remove('open')); it[2](); });
}

// ---- 新しく作る・開く（空の状態） ----
function showEmpty() {
  const e = $('#empty'); e.classList.remove('hidden'); S.emptyShown = true;
  e.innerHTML = `<div class="empty-box"><h2>刺繍を作りはじめる</h2><p>下絵の画像をなぞってブロックを作り、縫い方と縫い順を決めて PES を書き出します。</p>
    <div class="drop" id="emDrop"><b>ここに画像か作業データをドロップ</b>PNG・JPG（下絵）・SVG（形）・PES（縫い目）／ 作業データ（.stitch）</div>
    <div class="empty-row"><div><label>生地</label><select class="sel" id="emFab">${Object.entries(FABRICS).map(([k, f]) => `<option value="${k}" ${k === P.fabric ? 'selected' : ''}>${f.nm}</option>`).join('')}</select></div><div><label>刺繍枠</label><select class="sel" id="emHoop">${Object.entries(HOOPS).map(([k, x]) => `<option value="${k}" ${k === P.hoop ? 'selected' : ''}>${x.nm}</option>`).join('')}</select></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="emImg">下絵を読み込む</button><button class="btn" id="emOpen">作業データを開く</button><button class="btn" id="emSample">見本を開く</button><button class="btn" id="emBlank">白紙から</button>${P.blocks.length || P.underlay ? '<button class="btn" id="emClose" style="margin-left:auto">閉じる</button>' : ''}</div>
    <p class="note" style="margin-top:14px">作業は自動で保存されます。ブラウザを閉じても、次に開くと続きから始まります。作業データとして保存しておけば、別のパソコンでも続きができます。<a href="manual.html" target="_blank" style="color:var(--accent)">使い方（マニュアル）</a>・<a href="tutorials.html" target="_blank" style="color:var(--accent)">チュートリアル</a></p></div>`;
  const opts = () => ({ fabric: $('#emFab').value, hoop: $('#emHoop').value });
  $('#emSample').onclick = () => { newProject(opts()); openSample(); hideEmpty(); };
  $('#emBlank').onclick = () => { newProject(opts()); hideEmpty(); };
  $('#emImg').onclick = async () => { const f = await ES.store.pickFile('image/*'); if (!f) return; newProject(opts()); setUnderlayFile(f); hideEmpty(); };
  $('#emOpen').onclick = async () => { const f = await ES.store.pickFile('.stitch,.json,application/json'); if (f) { await openProjectFile(f); hideEmpty(); } };
  const c = $('#emClose'); if (c) c.onclick = hideEmpty;
}
function hideEmpty() { $('#empty').classList.add('hidden'); }
function updateEmpty() { if (!P.blocks.length && !P.underlay && !S.emptyShown) { S.emptyShown = true; showEmpty(); } }
function openSample() { const blocks = ES.model.sampleBird(); change('見本を開く', () => { P.blocks = blocks; P.name = 'HELLO'; P.sewOrder = null; S.sel = []; }); recompute(); P.sewOrder = autoOrder('color').map((b) => b.id); invalidate({ all: true }); scheduleSave(); fitView(); hideEmpty(); }
async function openFileDialog() { const f = await ES.store.pickFile('.stitch,.json,application/json'); if (f) openProjectFile(f); }

// ---- 画面の切り替え：データ・選択・表示位置はそのまま ----
function setWs(n) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  if (S.pick && n !== 3) endPick(false);
  if (S.draw && S.draw.nodes) finishDraw(true); else if (S.draw) finishDraw(false);   // 描きかけのパスは捨てずにブロックにする
  S.ws = n; document.querySelectorAll('#ws button').forEach((b) => b.classList.toggle('on', +b.dataset.ws === n));
  const app = $('#app'); app.classList.toggle('ws-order', n === 3); app.classList.toggle('ws-export', n === 4);
  if (n === 4 && !['hand', 'zoom'].includes(S.tool)) { S.toolBefore = S.tool; S.tool = 'hand'; }
  else if (n !== 4 && S.toolBefore) { S.tool = S.toolBefore; S.toolBefore = null; }
  setView(n === 1 ? 'shape' : n === 4 ? 'real' : 'stitch');
  $('#chkPhoto').checked = n <= 2; L.photo.style.display = n <= 2 && P.underlay ? '' : 'none';
  $('#sim').classList.toggle('hidden', n !== 3); $('#legend').classList.toggle('hidden', n !== 3);
  if (n !== 3) { stopSim(); S.simV = null; L.sim.innerHTML = ''; L.stitch.style.display = ''; L.under.style.visibility = ''; hideAdjust(); }
  invalidate({ all: true });
  // 書き出しの画面は全体を見せる。ほかは表示の中心と倍率をそのまま保つ
  requestAnimationFrame(() => { if (n === 4) fitView(); else fitKeep(); });
}
// 画面の幅が変わっても、表示の中心と倍率を保つ
function fitKeep() { if (!S.vb) return; const v = S.vb, r = cv.clientWidth / Math.max(1, cv.clientHeight), cx = v.x + v.w / 2, cy = v.y + v.h / 2; v.h = v.w / r; v.x = cx - v.w / 2; v.y = cy - v.h / 2; applyVB(); }
function selectAll() { S.sel = P.blocks.filter((b) => !b.locked).map((b) => b.id); invalidate({ side: true, tools: true }); }
function toggleTheme() { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('es-theme', r.dataset.theme); } catch (e) { /* 保存できない環境では毎回ダーク */ } }

// ---- フッター ----
function renderFoot() {
  const st = stats(), [nm, , help] = S.pick ? TOOLS.order : TOOLS[S.tool], warn = R && P.blocks.length ? checks().filter((c) => !c.ok).length : 0   // 白紙のうちは注意を出さない;
  const saved = S.saveErr ? `<span class="warn" title="${esc(S.saveMsg)}">自動保存できません</span>` : S.lastSaved ? `<span>自動保存 ${S.lastSaved.toTimeString().slice(0, 5)}</span>` : '<span>未保存</span>';
  $('#foot').innerHTML = `<button class="ftbtn${S.table ? ' on' : ''}" id="ftTable" title="ブロックの一覧（表）を開く・閉じる（⌘B）">一覧</button><span class="prompt"><b>${nm}</b>　${help}</span><span id="pos">${S.mouse ? `X ${fx(S.mouse[0] / MM)} Y ${fx(S.mouse[1] / MM)}mm` : 'X 0.0 Y 0.0mm'}</span><span>針数 <b>${st.st.toLocaleString()}</b></span><span>糸替え <b>${st.ch}</b></span><span>約<b>${st.min}</b>分</span>${warn ? `<span class="warn" id="ftWarn" title="書き出す前のチェックに注意があります（クリックで書き出しの画面へ）">注意 ${warn}件</span>` : ''}${saved}`;
  const fw = $('#ftWarn'); if (fw) fw.onclick = () => setWs(4);
  const ft = $('#ftTable'); if (ft) ft.onclick = () => toggleTable();
}

// 向き線を足す：今の向きのまま平行に置く（足した直後も縫い目の流れは変わらない）
// 1本 → 2本：今の線と同じ向きの線を、形の両側に1本ずつ。3本目から：最後の線の隣に同じ向きで
function addDirLine(b) {
  const g0 = (b.dirs && b.dirs[0]) || autoDir(b)[0], a = Math.atan2(g0[3][1] - g0[0][1], g0[3][0] - g0[0][0]), n = [-Math.sin(a), Math.cos(a)];
  const pts = blockPts(b), c = G.lerp(g0[0], g0[3], 0.5), proj = pts.map((p) => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]);
  const lo = Math.min(...proj), hi = Math.max(...proj), m = Math.max(10, (hi - lo) * 0.08), shift = (g, d) => g.map((p) => [p[0] + n[0] * d, p[1] + n[1] * d]);
  if (!b.dirs || b.dirs.length === 1) b.dirs = [shift(g0, lo - m), shift(g0, hi + m)];
  else {
    const last = b.dirs[b.dirs.length - 1], prev = b.dirs[b.dirs.length - 2], la = Math.atan2(last[3][1] - last[0][1], last[3][0] - last[0][0]), ln = [-Math.sin(la), Math.cos(la)];
    const gap = ((G.lerp(last[0], last[3], 0.5)[0] - G.lerp(prev[0], prev[3], 0.5)[0]) * ln[0] + (G.lerp(last[0], last[3], 0.5)[1] - G.lerp(prev[0], prev[3], 0.5)[1]) * ln[1]) || (hi - lo) / 3;
    b.dirs.push(last.map((p) => [p[0] + ln[0] * gap * 0.5, p[1] + ln[1] * gap * 0.5]));
  }
  b.dirsAuto = false;
}
