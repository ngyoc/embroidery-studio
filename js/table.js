// ブロックの一覧（表）：After Effects のタイムラインのように、縦にブロック・横に設定を並べて、どのブロックがどんな設定かを見比べる
// 画面の下に開く（⌘B・表示メニュー・ステータスバーの「一覧」）。値はその場で変えられる
//   数値：左右にドラッグで増減（Shift で細かく）・クリックで入力（↑↓ で増減）
//   選んでいる行の値を変えると、選んでいるブロックにまとめて同じ値を入れる
//   初期値から変えた値は色を付ける
'use strict';

// 列の定義。ok(b)：その列がこのブロックに意味を持つか。get(b)：表示する値。def(b)：初期値（違えば色を付ける）
const TBL_KIND = { fill: '面', column: '柱', line: '線', text: '文字', punch: '帯', feed: '送り', stitch: '読込' };
const TBL_UL = { fill: [['auto', 'おまかせ'], ['none', 'なし'], ['edge', 'ふち'], ['tatami', 'タタミ']], column: [['auto', 'おまかせ'], ['none', 'なし'], ['center', '中心'], ['edge', 'ふち'], ['zigzag', 'ジグザグ']] };
const TBL_EDGE = [['', 'なし'], ['run', '走り縫い'], ['triple', '3重縫い'], ['satin', 'サテン'], ['estitch', 'Eステッチ']];
const sewn = (b) => !['feed', 'stitch'].includes(b.kind);
const hasLen = (b) => sewn(b) && !(b.kind === 'column' && b.type !== 'tatami' && b.type !== 'estitch') && !['satin', 'motif', 'cross', 'fishbone', 'longshort'].includes(b.type) && b.kind !== 'text';
const DEFOF = (b, k) => { const D = (ES.model.DEF && ES.model.DEF[b.kind]) || {}; return D[k]; };
const TCOLS = [
  { k: 'type', lab: '縫い方', w: 112, ok: (b) => sewn(b) && (TYPES[b.kind] || {}).main, sel: (b) => { const T = TYPES[b.kind]; return [...T.main, ...T.more].filter((x) => x[2] !== false).map(([v, l]) => [v, l]); } },
  { k: 'density', lab: '間隔', u: 'mm', w: 66, num: [0.1, 6, 0.05], ok: (b) => sewn(b) && b.kind !== 'line' && !(b.kind === 'column' && b.densAuto), get: (b) => b.density, def: (b) => (b.kind === 'fill' || b.kind === 'text' ? fabDensity(b.kind, b.type) : DEFOF(b, 'density')), na: (b) => (b.kind === 'column' && b.densAuto ? '自動' : '') },
  { k: 'len', lab: '針目', u: 'mm', w: 62, num: [0.5, 7, 0.1], ok: hasLen, get: (b) => b.len, def: (b) => (TYPE_DEF[b.type] && TYPE_DEF[b.type].len) || DEFOF(b, 'len') },
  { k: 'width', lab: '幅', u: 'mm', w: 62, num: [0.8, 12, 0.1], ok: (b) => b.kind === 'column', get: (b) => b.width, def: () => S.colWidth },
  { k: 'pull', lab: '引き補正', u: 'mm', w: 70, num: [0, 1, 0.05], ok: (b) => sewn(b) && b.kind !== 'line', get: (b) => b.pull || 0, def: () => 0 },
  { k: 'ul', lab: '下縫い', w: 84, ok: (b) => ['fill', 'text', 'column', 'punch'].includes(b.kind), sel: (b) => (b.kind === 'fill' || b.kind === 'text' ? TBL_UL.fill : TBL_UL.column), def: () => 'auto' },
  { k: 'edge', lab: 'ふち', w: 86, ok: (b) => ['fill', 'text', 'punch'].includes(b.kind), sel: () => TBL_EDGE, get: (b) => (b.edge && b.edge.on ? edgeOf(b).type : ''), def: () => '' },
  { k: 'sym', lab: '対称', w: 96, ok: (b) => b.kind !== 'stitch', sel: () => [['', 'なし'], ...(P.syms || []).map((s) => [s.id, symName(s)])], get: (b) => b.sym || '', def: () => '' },
  { k: 'stopBefore', lab: '止める', w: 50, tog: true, ok: (b) => b.kind !== 'feed', get: (b) => !!b.stopBefore, def: () => false },
];

let tblDrag = null;
function toggleTable(on) {
  S.table = on == null ? !S.table : !!on;
  try { localStorage.setItem('es-table', S.table ? '1' : '0'); } catch (e) { /* 覚えられない環境では毎回閉じた状態から */ }
  $('#dock').classList.toggle('hidden', !S.table); renderTable(); renderFoot();
  requestAnimationFrame(() => { if (typeof applyVB === 'function') applyVB(); });   // キャンバスの大きさが変わるので描き直す
}
function fmtNum(v, step) { const d = Math.max(0, (String(step).split('.')[1] || '').length); return v == null || !isFinite(v) ? '' : String(+(+v).toFixed(d)); }
function tblCell(b, c) {
  if (!c.ok(b)) return `<td class="na"></td>`;
  const v = c.get ? c.get(b) : b[c.k], d = c.def ? c.def(b) : DEFOF(b, c.k), chg = d !== undefined && String(v) !== String(d);
  const cls = chg ? ' chg' : '';
  if (c.na && c.na(b)) return `<td class="na"><span class="tna">${c.na(b)}</span></td>`;
  if (c.tog) return `<td class="tc${cls}"><input type="checkbox" data-tk="${c.k}" ${v ? 'checked' : ''}></td>`;
  if (c.sel) return `<td class="${cls.trim()}"><select class="tsel" data-tk="${c.k}">${c.sel(b).map(([o, l]) => `<option value="${esc(o)}" ${String(o) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td>`;
  const [min, max, step] = c.num;
  return `<td class="tn${cls}"><span class="tnum" data-tk="${c.k}" data-min="${min}" data-max="${max}" data-step="${step}" title="左右にドラッグで増減（Shift で細かく）・クリックで入力">${fmtNum(v, step)}</span><span class="tu">${c.u}</span></td>`;
}
// 列：先頭の4つ（表示・鍵・#・色）は固定。ほかは見出しをドラッグで並べ替え、右端をドラッグで幅を変えられる。見出しのクリックで並べ替え（ソート）
// 設定（並び・幅・ソート）は、このブラウザに覚えておく
const TFIX = [{ k: 'vis', lab: '表示', w: 34 }, { k: 'lock', lab: '鍵', w: 30 }, { k: 'idx', lab: '#', w: 34 }, { k: 'col', lab: '色', w: 30 }];
function tblColDefs(order) {
  const optLab = (c, b) => { const v = String(c.get ? c.get(b) : b[c.k]); const o = c.sel ? c.sel(b).find((x) => String(x[0]) === v) : null; return o ? o[1] : v; };
  return [
    { k: 'name', lab: '名前', w: 160, sortv: (b) => b.nm || '', cell: (b) => `<td class="tname"><span class="tnm" title="クリックで名前を変える（選んでいる行）・ダブルクリックでも変えられる">${esc(b.nm || '（名前なし）')}</span></td>` },
    { k: 'kind', lab: '種類', w: 50, sortv: (b) => TBL_KIND[b.kind] || b.kind, cell: (b) => `<td class="tkind">${TBL_KIND[b.kind] || b.kind}</td>` },
    ...TCOLS.map((c) => ({ k: c.k, lab: c.lab, w: c.w, src: c, sortv: (b) => (!c.ok(b) ? null : c.num ? +(c.get ? c.get(b) : b[c.k]) : c.tog ? (c.get(b) ? 1 : 0) : optLab(c, b)), cell: (b) => tblCell(b, c) })),
    { k: 'sew', lab: '縫う順', w: 56, sortv: (b) => order.indexOf(b), cell: (b) => `<td class="tidx">${order.indexOf(b) + 1}</td>` },
    { k: 'count', lab: '針数', w: 76, r: true, sortv: (b) => (perOf(b) || {}).count || 0, cell: (b) => `<td class="r tcnt">${perOf(b) ? perOf(b).count.toLocaleString() : ''}</td>` },
  ];
}
function tblCfg() {
  if (!S.tblCfg) { S.tblCfg = { order: null, w: {}, sort: null }; try { const j = JSON.parse(localStorage.getItem('es-tblcfg') || 'null'); if (j) S.tblCfg = { order: j.order || null, w: j.w || {}, sort: j.sort || null }; } catch (e) { /* 覚えていなければ初期の並び */ } }
  return S.tblCfg;
}
function saveTblCfg() { try { localStorage.setItem('es-tblcfg', JSON.stringify(S.tblCfg)); } catch (e) { /* 覚えられなくても使える */ } }
function renderTable() {
  const dock = $('#dock'); if (!dock || !S.table) return;
  const sewing = S.ws === 3, B = sewing ? sewBlocks() : P.blocks.slice().reverse(),   // 左の一覧と同じく、重なりは上ほど手前
    order = sewBlocks(), filt = S.tblFilter || 'all', cfg = tblCfg();
  const defs = tblColDefs(order), byK = Object.fromEntries(defs.map((c) => [c.k, c]));
  const keys = (cfg.order || []).filter((k) => byK[k]).concat(defs.map((c) => c.k).filter((k) => !(cfg.order || []).includes(k)));
  const cols = keys.map((k) => byK[k]), wOf = (c) => cfg.w[c.k] || c.w;
  let rows = B.filter((b) => filt === 'all' || b.kind === filt || (filt === 'fill' && b.kind === 'punch'));
  const so = cfg.sort && byK[cfg.sort.k] ? cfg.sort : null;
  if (so) { const f = byK[so.k].sortv, d = so.dir === 'desc' ? -1 : 1;
    rows = rows.map((b, i) => [b, f(b), i]).sort((x, y) => { if (x[1] == null && y[1] == null) return x[2] - y[2]; if (x[1] == null) return 1; if (y[1] == null) return -1; const c = typeof x[1] === 'number' && typeof y[1] === 'number' ? x[1] - y[1] : String(x[1]).localeCompare(String(y[1]), 'ja'); return c * d || x[2] - y[2]; }).map((x) => x[0]); }
  const arrow = (k) => (so && so.k === k ? (so.dir === 'desc' ? ' ▼' : ' ▲') : '');
  const colg = `<colgroup>${TFIX.map((c) => `<col style="width:${c.w}px">`).join('')}${cols.map((c) => `<col style="width:${wOf(c)}px">`).join('')}</colgroup>`;
  const head = `<tr>${TFIX.map((c) => `<th class="tc${c.k === 'idx' ? ' tsort' : ''}" ${c.k === 'idx' ? 'data-sort="idx" title="クリックで元の並び（重なり・縫う順）にもどす"' : ''}>${c.lab}${c.k === 'idx' && !so ? ' ▲' : ''}</th>`).join('')}${cols.map((c) => `<th class="tsort${c.r ? ' r' : ''}" draggable="true" data-col="${c.k}" data-sort="${c.k}" title="クリックで並べ替え・ドラッグで列の場所を変える・右端をドラッグで幅を変える"><span>${c.lab}${arrow(c.k)}</span><i class="tcw" data-cw="${c.k}"></i></th>`).join('')}</tr>`;
  const body = rows.map((b) => { const i = B.indexOf(b);
    return `<tr class="${S.sel.includes(b.id) ? 'on' : ''}${b.vis ? '' : ' off'}${b.locked ? ' lk' : ''}" data-b="${b.id}">
      <td class="tc"><button class="tic${b.vis ? ' act' : ''}" data-tv="vis" title="表示・非表示">${b.vis ? '●' : '○'}</button></td>
      <td class="tc"><button class="tic${b.locked ? ' act' : ''}" data-tv="locked" title="ロック">${b.locked ? '■' : '□'}</button></td>
      <td class="tidx">${i + 1}</td>
      <td><button class="tsw" data-tcol="1" style="background:${hexOf(b.c)}" title="${b.c} ${TH[b.c] ? TH[b.c].nm : ''}"></button></td>
      ${cols.map((c) => c.cell(b)).join('')}</tr>`; }).join('');
  const tw = TFIX.reduce((a, c) => a + c.w, 0) + cols.reduce((a, c) => a + wOf(c), 0);
  const y = (dock.querySelector('.tbody') || {}).scrollTop || 0, x = (dock.querySelector('.tbody') || {}).scrollLeft || 0;
  dock.innerHTML = `<div class="dock-grip" id="dockGrip" title="ドラッグで高さを変える"></div>
    <div class="dock-h"><b>ブロックの一覧</b><span class="seg" id="tblFilt">${[['all', 'すべて'], ['fill', '面'], ['column', '柱'], ['line', '線'], ['text', '文字']].map(([v, l]) => `<button data-v="${v}" class="${filt === v ? 'on' : ''}">${l}</button>`).join('')}</span>
      <span class="dock-note"><i class="chgdot"></i>初期値から変えた値 ／ 見出しをクリックで並べ替え・ドラッグで列を動かす ／ 選んでいる行を変えると、まとめて入る</span><button class="btn sm" id="tblReset" title="列の並び・幅・並べ替えを初めにもどす">列をもどす</button><button class="btn sm" id="dockClose" title="閉じる（⌘B）">閉じる</button></div>
    <div class="tbody"><table class="tbl" style="width:${tw}px">${colg}<thead>${head}</thead><tbody>${body || `<tr><td colspan="${cols.length + TFIX.length}" class="tempty">ブロックがありません</td></tr>`}</tbody></table></div>`;
  const tb = dock.querySelector('.tbody'); tb.scrollTop = y; tb.scrollLeft = x;
  bindTable(dock); bindTable2(dock); bindTableHead(dock);
}
// 見出し：クリックで並べ替え（昇順 → 降順 → なし）、ドラッグで列の場所、右端のつまみで幅
function bindTableHead(dock) {
  const cfg = tblCfg();
  dock.querySelector('#tblReset').onclick = () => { S.tblCfg = { order: null, w: {}, sort: null }; saveTblCfg(); renderTable(); };
  dock.querySelectorAll('th[data-sort]').forEach((th) => th.onclick = (e) => {
    if (e.target.classList.contains('tcw') || th.dataset.justDragged) return;
    const k = th.dataset.sort; if (k === 'idx') cfg.sort = null;
    else if (!cfg.sort || cfg.sort.k !== k) cfg.sort = { k, dir: 'asc' }; else if (cfg.sort.dir === 'asc') cfg.sort.dir = 'desc'; else cfg.sort = null;
    saveTblCfg(); renderTable();
  });
  dock.querySelectorAll('.tcw').forEach((h) => h.onpointerdown = (e) => {
    e.preventDefault(); e.stopPropagation(); const k = h.dataset.cw, th = h.closest('th'), x0 = e.clientX, w0 = th.getBoundingClientRect().width;
    const col = dock.querySelectorAll('col')[[...th.parentElement.children].indexOf(th)], tbl = dock.querySelector('table.tbl'), tw0 = tbl.getBoundingClientRect().width;
    const mv = (ev) => { const w = Math.max(30, Math.round(w0 + ev.clientX - x0)); col.style.width = w + 'px'; tbl.style.width = (tw0 + w - w0) + 'px'; cfg.w[k] = w; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); saveTblCfg(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  dock.querySelectorAll('th[data-col]').forEach((th) => {
    th.ondragstart = (e) => { if (e.target.classList && e.target.classList.contains('tcw')) { e.preventDefault(); return; } S.tblDragCol = th.dataset.col; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', th.dataset.col); };
    th.ondragover = (e) => { if (!S.tblDragCol) return; e.preventDefault(); dock.querySelectorAll('th.dropl,th.dropr').forEach((x) => x.classList.remove('dropl', 'dropr')); const r = th.getBoundingClientRect(); th.classList.add(e.clientX > r.left + r.width / 2 ? 'dropr' : 'dropl'); };
    th.ondragleave = () => th.classList.remove('dropl', 'dropr');
    th.ondrop = (e) => { e.preventDefault(); const from = S.tblDragCol, to = th.dataset.col, r = th.getBoundingClientRect(), af = e.clientX > r.left + r.width / 2; S.tblDragCol = null; if (!from || from === to) { renderTable(); return; }
      const keys = [...dock.querySelectorAll('th[data-col]')].map((x) => x.dataset.col).filter((k) => k !== from); keys.splice(keys.indexOf(to) + (af ? 1 : 0), 0, from);
      cfg.order = keys; saveTblCfg(); renderTable(); };
    th.ondragend = () => { S.tblDragCol = null; dock.querySelectorAll('th.dropl,th.dropr').forEach((x) => x.classList.remove('dropl', 'dropr')); };
  });
}
// 値を入れる先：この行が選ばれていれば選んでいる全部（その列が意味を持つものだけ）、そうでなければこの行だけ
function tblTargets(b, c) { const bs = S.sel.includes(b.id) ? selBlocks() : [b]; return bs.filter((x) => !c || c.ok(x)); }
function tblSet(b, k, v) {
  if (k === 'edge') { b.edge = v ? { ...edgeOf(b), on: true, type: v } : { ...edgeOf(b), on: false }; if (!v) b.fillOff = false; return; }
  if (k === 'type') { switchType(b, v); if (b.kind === 'fill' && !b.dirs) { b.dirs = autoDir(b); b.dirsAuto = true; } return; }
  if (k === 'sym') { b.sym = v || null; return; }
  b[k] = v;
}
function bindTable(dock) {
  const rowOf = (el) => byId(el.closest('tr').dataset.b), colOf = (k) => TCOLS.find((c) => c.k === k);
  dock.querySelector('#dockClose').onclick = () => toggleTable(false);
  dock.querySelectorAll('#tblFilt button').forEach((bt) => bt.onclick = () => { S.tblFilter = bt.dataset.v; renderTable(); });
  // 高さを変える
  dock.querySelector('#dockGrip').onpointerdown = (e) => {
    e.preventDefault(); const y0 = e.clientY, h0 = dock.getBoundingClientRect().height;
    const mv = (ev) => { const h = Math.max(120, Math.min(window.innerHeight * 0.7, h0 - (ev.clientY - y0))); dock.style.height = h + 'px'; };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); try { localStorage.setItem('es-dockH', parseInt(dock.style.height, 10)); } catch (er) { /* 覚えなくても困らない */ } applyVB(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  // 行のクリックで選ぶ（Shift・⌘ で足す）
  // 選んでいる行の名前をもう一度クリックすると、名前の入力になる（ダブルクリックは、1回目で表を描き直すため届かない）
  dock.querySelectorAll('tbody tr[data-b]').forEach((tr) => tr.onclick = (e) => {
    if (e.target.closest('select,input,button,.tnum')) return;
    const id = tr.dataset.b, add = e.shiftKey || e.metaKey || e.ctrlKey, nm = e.target.closest('.tnm');
    if (nm && !add && S.sel.length === 1 && S.sel[0] === id) { tblRename(nm, rowOf(nm)); return; }
    S.sel = add ? (S.sel.includes(id) ? S.sel.filter((x) => x !== id) : [...S.sel, id]) : [id];
    invalidate({ side: true, tools: true, noCalc: true }); renderTable();
  });
}
// 名前を変える（Enter で決める・Esc でやめる。日本語の変換中の Enter では決めない）
function tblRename(s, b) {
  {
    const inp = document.createElement('input'); inp.className = 'txt tin'; inp.value = b.nm; s.replaceWith(inp); inp.focus(); inp.select();
    const done = (ok) => { if (ok && inp.value.trim() && inp.value !== b.nm) change('名前の変更', () => { b.nm = inp.value.trim(); }, { left: true }); renderTable(); };
    inp.onkeydown = (e) => { if (imeKey(e)) return; if (e.key === 'Enter') { e.preventDefault(); inp.onblur = null; done(true); } else if (e.key === 'Escape') { inp.onblur = null; done(false); } };
    inp.onblur = () => done(true);
  }
}
function bindTable2(dock) {
  const rowOf = (el) => byId(el.closest('tr').dataset.b), colOf = (k) => TCOLS.find((c) => c.k === k);
  dock.querySelectorAll('[data-tv]').forEach((bt) => bt.onclick = () => { const b = rowOf(bt), k = bt.dataset.tv; change(k === 'vis' ? '表示の切り替え' : 'ロックの切り替え', () => { b[k] = !b[k]; }); });
  dock.querySelectorAll('[data-tcol]').forEach((bt) => bt.onclick = (e) => { e.stopPropagation(); const b = rowOf(bt), bs = tblTargets(b); openThreads(bt, (no) => change('糸の色の変更', () => bs.forEach((x) => { x.c = no; }), { all: true })); });
  dock.querySelectorAll('select.tsel').forEach((sl) => sl.onchange = () => { const b = rowOf(sl), c = colOf(sl.dataset.tk); change(c.lab + 'の変更', () => tblTargets(b, c).forEach((x) => { const opts = c.sel(x).map((o) => String(o[0])); if (opts.includes(sl.value)) tblSet(x, c.k, sl.value); }), { side: true, shapes: true, left: true }); });
  dock.querySelectorAll('input[type=checkbox][data-tk]').forEach((cb) => cb.onchange = () => { const b = rowOf(cb), c = colOf(cb.dataset.tk); change(c.lab + 'の変更', () => tblTargets(b, c).forEach((x) => tblSet(x, c.k, cb.checked)), { side: true, left: true }); });
  // 数値：ドラッグで増減、動かさずに離したら入力
  dock.querySelectorAll('.tnum').forEach((sp) => sp.onpointerdown = (e) => {
    e.preventDefault(); const b = rowOf(sp), c = colOf(sp.dataset.tk), min = +sp.dataset.min, max = +sp.dataset.max, step = +sp.dataset.step;
    const v0 = parseFloat(sp.textContent) || min, x0 = e.clientX, bs = tblTargets(b, c); let moved = false, pushed = false;
    sp.setPointerCapture(e.pointerId);
    sp.onpointermove = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return; moved = true;
      const nv = +Math.min(max, Math.max(min, Math.round((v0 + Math.round((ev.clientX - x0) / (ev.shiftKey ? 12 : 4)) * step) / step) * step)).toFixed(4);
      if (!pushed) { pushUndo(c.lab + 'の変更'); pushed = true; }
      bs.forEach((x) => tblSet(x, c.k, nv)); sp.textContent = fmtNum(nv, step); invalidate({ shapes: c.k === 'width' });
    };
    sp.onpointerup = () => { sp.onpointermove = sp.onpointerup = null; if (moved) { scheduleSave(); invalidate({ side: true, left: true }); return; } tblEdit(sp, b, c); };
  });
}
// 数値をクリックで入力（Enter で決める・Esc でやめる・↑↓ で1目盛り）
function tblEdit(sp, b, c) {
  const [min, max, step] = c.num, inp = document.createElement('input'); inp.className = 'num tin'; inp.value = sp.textContent; sp.replaceWith(inp); inp.focus(); inp.select();
  const apply = () => { const v = parseFloat(inp.value); if (isFinite(v)) { const nv = Math.min(max, Math.max(min, v)); change(c.lab + 'の変更', () => tblTargets(b, c).forEach((x) => tblSet(x, c.k, nv)), { side: true, shapes: c.k === 'width', left: true }); } else renderTable(); };
  inp.onkeydown = (e) => {
    if (imeKey(e)) return;
    if (e.key === 'Enter') { e.preventDefault(); inp.onblur = null; apply(); }
    else if (e.key === 'Escape') { inp.onblur = null; renderTable(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const v = parseFloat(inp.value) || 0; inp.value = fmtNum(Math.min(max, Math.max(min, v + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))), step); }
  };
  inp.onblur = apply;
}
