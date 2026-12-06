// ライブラリ：作ったパーツ（ブロックのまとまり）と「模様の元」を保存して、ほかの作品でも使う（制作の資産）
// 保存先はブラウザ（IndexedDB の 'library'）。ファイル（.stitchlib）に書き出して持ち運べる
'use strict';
let LIB = { parts: [], motifs: [] };
async function loadLibrary() {
  try { const l = await ES.store.get('library'); if (l) LIB = { parts: l.parts || [], motifs: l.motifs || [] }; }
  catch (e) { console.warn('ライブラリを読めませんでした', e); }
}
async function saveLibrary() {
  try { await ES.store.put('library', JSON.parse(JSON.stringify(LIB))); }
  catch (e) { toast('ライブラリを保存できませんでした：' + e.message); }
}
const libId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
// 使える模様の元：組み込み＋この作品に入っているもの＋ライブラリ（重複は除く）
function allMotifs() {
  const seen = new Set(), out = [];
  for (const m of ES.model.MOTIFS.concat(P.motifs || [], LIB.motifs)) { if (seen.has(m.id)) continue; seen.add(m.id); out.push(m); }
  return out;
}
const motifById = (id) => allMotifs().find((m) => m.id === id);
// 模様の元の小さな絵
function motifSVG(m, sz = 40) {
  const d = m.lines.map((l) => 'M' + l.map(([x, y]) => `${(x * 0.8 + 0.5) * sz},${(y * 0.8 + 0.5) * sz}`).join('L')).join('');
  return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
// パーツの小さな絵（形を糸の色で）
function partSVG(part, sz = 64) {
  const pts = [].concat(...part.blocks.map(blockPts)); if (!pts.length) return '';
  const bb = G.bboxOf(pts), k = (sz - 8) / Math.max(bb.w, bb.h, 1), ox = 4 + ((sz - 8) - bb.w * k) / 2 - bb.x0 * k, oy = 4 + ((sz - 8) - bb.h * k) / 2 - bb.y0 * k;
  const tf = (p) => { const q = JSON.parse(JSON.stringify(p)); G.transformPath(q, ([x, y]) => [x * k + ox, y * k + oy]); return G.pathD(q); };
  return `<svg viewBox="0 0 ${sz} ${sz}" width="${sz}" height="${sz}">${part.blocks.map((b) => { const d = b.paths.map(tf).join(''), col = hexOf(b.c);
    return b.kind === 'line' || b.kind === 'column' ? `<path d="${d}" fill="none" stroke="${col}" stroke-width="${b.kind === 'column' ? Math.max(1.5, (b.width || 3) * MM * k) : 1.5}" stroke-linecap="round"/>` : `<path d="${d}" fill="${col}" fill-rule="evenodd"/>`; }).join('')}</svg>`;
}

// ---- パーツとして登録・置く ----
function addPart() {
  const bs = selBlocks(); if (!bs.length) { toast('パーツにしたいブロックを選んでください'); return; }
  const nm = prompt('パーツの名前', bs.length === 1 ? bs[0].nm : `パーツ ${LIB.parts.length + 1}`); if (nm === null) return;
  const syms = (P.syms || []).filter((s) => bs.some((b) => b.sym === s.id));
  const motifs = allMotifs().filter((m) => !m.builtin && bs.some((b) => b.motif === m.id));
  LIB.parts.unshift({ id: libId('p'), nm: nm || 'パーツ', blocks: JSON.parse(JSON.stringify(bs)), syms: JSON.parse(JSON.stringify(syms)), motifs: JSON.parse(JSON.stringify(motifs)), created: Date.now() });
  saveLibrary(); S.leftTab = 'lib'; renderLeft(); toast(`「${nm}」をライブラリに登録しました。ほかの作品でも使えます`);
}
// パーツを置く（at：置く中心。なければ画面の中央）
function placePart(part, at) {
  const c = at || [S.vb.x + S.vb.w / 2, S.vb.y + S.vb.h / 2];
  const blocks = JSON.parse(JSON.stringify(part.blocks)), pts = [].concat(...blocks.map(blockPts)), bb = G.bboxOf(pts);
  const dx = c[0] - (bb.x0 + bb.x1) / 2, dy = c[1] - (bb.y0 + bb.y1) / 2, symIds = {};
  change(`パーツ「${part.nm}」を置く`, () => {
    (part.syms || []).forEach((s) => { const ns = newSym(s.type, [s.c[0] + dx, s.c[1] + dy], s.a, s.n); symIds[s.id] = ns.id; });
    (part.motifs || []).forEach((m) => { if (!(P.motifs || []).some((x) => x.id === m.id)) (P.motifs = P.motifs || []).push(JSON.parse(JSON.stringify(m))); });
    blocks.forEach((b) => { b.id = ES.model.newId(); b.pin = null; b.sym = b.sym ? symIds[b.sym] || null : null; translateBlock(b, dx, dy); insertBlock(b); });
    S.sel = blocks.map((b) => b.id);
  });
}
// ---- 模様の元として登録（選んだ線・面の形から） ----
function addMotifFromSel() {
  const bs = selBlocks(); if (!bs.length) { toast('模様にしたい線か面を選んでください'); return; }
  const lines = []; bs.forEach((b) => b.paths.forEach((p) => { const pts = G.flatten(p, 0.4); if (p.closed) pts.push(pts[0]); if (pts.length >= 2) lines.push(pts); }));
  const bb = G.bboxOf([].concat(...lines)), s = Math.max(bb.w, bb.h, 1), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
  const nm = prompt('模様の名前', `模様 ${LIB.motifs.filter((m) => !m.builtin).length + 1}`); if (nm === null) return;
  const m = { id: libId('m'), nm: nm || '模様', lines: lines.map((l) => G.simplify(l, 0.3).map(([x, y]) => [(x - cx) / s, (y - cy) / s])) };
  LIB.motifs.unshift(m); (P.motifs = P.motifs || []).push(JSON.parse(JSON.stringify(m)));
  saveLibrary(); S.leftTab = 'lib'; renderLeft();
  toast(`「${m.nm}」を模様の元に登録しました。面の縫い方「模様」や、線の「模様」で使えます`);
}
// 模様の元を選んだブロックに使う
function useMotif(id) {
  const bs = selBlocks().filter((b) => b.kind === 'fill' || b.kind === 'line'); if (!bs.length) { toast('模様を使う面か線を選んでください'); return; }
  const m = motifById(id); if (m && !m.builtin && !(P.motifs || []).some((x) => x.id === id)) (P.motifs = P.motifs || []).push(JSON.parse(JSON.stringify(m)));
  change('模様を使う', () => bs.forEach((b) => { b.motif = id; b.type = b.kind === 'fill' ? 'motif' : 'motifline'; if (b.kind === 'fill' && !b.dirs) { b.dirs = autoDir(b, 0); b.dirsAuto = true; } }));
}

// ---- ライブラリの書き出し・読み込み（.stitchlib） ----
function exportLibrary() {
  ES.store.download(new Blob([JSON.stringify({ format: 'embroidery-studio-library', version: 1, ...LIB })], { type: 'application/json' }), 'library.stitchlib');
  toast(`ライブラリを書き出しました（パーツ ${LIB.parts.length}・模様 ${LIB.motifs.length}）`);
}
async function importLibrary() {
  const f = await ES.store.pickFile('.stitchlib,.json,application/json'); if (!f) return;
  try {
    const d = JSON.parse(await ES.store.readText(f)); if (d.format !== 'embroidery-studio-library') throw new Error('ライブラリのファイルではありません');
    let np = 0, nm = 0;
    (d.parts || []).forEach((p) => { if (!LIB.parts.some((x) => x.id === p.id)) { LIB.parts.push(p); np++; } });
    (d.motifs || []).forEach((m) => { if (!LIB.motifs.some((x) => x.id === m.id)) { LIB.motifs.push(m); nm++; } });
    await saveLibrary(); renderLeft(); toast(`ライブラリに追加しました（パーツ ${np}・模様 ${nm}）`);
  } catch (e) { toast('読み込めませんでした：' + e.message); }
}

// ---- 左パネルのライブラリ ----
function libraryHTML() {
  const mine = LIB.motifs, builtin = ES.model.MOTIFS;
  return `<section class="sec"><div class="sec-h">パーツ <small>${LIB.parts.length}個</small><span class="r"><button class="btn sm" id="libAddPart" title="選んでいるブロックをパーツとして登録">＋ 登録</button></span></div>
    ${LIB.parts.length ? `<div class="libgrid">${LIB.parts.map((p) => `<div class="libcard" draggable="true" data-part="${p.id}" title="クリックで画面の中央に置く。キャンバスへドラッグで好きな所に置く。右クリックで名前の変更・削除">${partSVG(p)}<span>${esc(p.nm)}</span></div>`).join('')}</div>`
      : '<p class="note">ブロックを選んで「＋ 登録」すると、パーツとして保存できます。ほかの作品でも、クリックやドラッグで置けます。対称の設定や使っている模様もいっしょに保存します。</p>'}</section>
  <section class="sec"><div class="sec-h">模様の元 <small>${builtin.length + mine.length}種</small><span class="r"><button class="btn sm" id="libAddMotif" title="選んでいる線・面の形を模様の元にする">＋ 登録</button></span></div>
    <div class="libgrid motifs">${builtin.concat(mine).map((m) => `<div class="libcard sm" data-motif="${m.id}" title="クリックで、選んでいる面・線をこの模様で縫う${m.builtin ? '' : '（右クリックで名前の変更・削除）'}">${motifSVG(m)}<span>${esc(m.nm)}</span></div>`).join('')}</div>
    <p class="note">線を描いて「＋ 登録」すると、自分だけの模様の元になります。線の模様は左端から右端へつながる形にすると、線に沿ってきれいにつながります。</p></section>
  <section class="sec" style="display:flex;gap:6px;border-bottom:0"><button class="btn sm" style="flex:1" id="libExport">書き出す</button><button class="btn sm" style="flex:1" id="libImport">読み込む</button></section>`;
}
function bindLibrary() {
  const left = $('#left'), on = (id, fn) => { const x = document.getElementById(id); if (x) x.onclick = fn; };
  on('libAddPart', addPart); on('libAddMotif', addMotifFromSel); on('libExport', exportLibrary); on('libImport', importLibrary);
  left.querySelectorAll('[data-part]').forEach((c) => {
    const part = () => LIB.parts.find((p) => p.id === c.dataset.part);
    c.onclick = () => placePart(part());
    c.ondragstart = (e) => { e.dataTransfer.setData('application/x-es-part', c.dataset.part); e.dataTransfer.effectAllowed = 'copy'; };
    c.oncontextmenu = (e) => { e.preventDefault(); libItemMenu(e, 'part', c.dataset.part); };
  });
  left.querySelectorAll('[data-motif]').forEach((c) => {
    c.onclick = () => useMotif(c.dataset.motif);
    c.oncontextmenu = (e) => { e.preventDefault(); const m = LIB.motifs.find((x) => x.id === c.dataset.motif); if (m) libItemMenu(e, 'motif', m.id); };
  });
}
function libItemMenu(e, kind, id) {
  closePops(); const list = kind === 'part' ? LIB.parts : LIB.motifs, it = list.find((x) => x.id === id); if (!it) return;
  const m = document.createElement('div'); m.className = 'ctxm';
  m.innerHTML = `<div class="mi" data-a="ren"><span>名前を変える</span></div><div class="mi" data-a="del"><span>ライブラリから消す</span></div>`;
  document.body.appendChild(m); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px';
  m.querySelectorAll('.mi').forEach((d) => d.onclick = (ev) => { ev.stopPropagation(); closePops();
    if (d.dataset.a === 'ren') { const nm = prompt('名前', it.nm); if (nm) { it.nm = nm; saveLibrary(); renderLeft(); } }
    else if (confirm(`「${it.nm}」をライブラリから消しますか？（作品の中で使っている分はそのまま残ります）`)) { list.splice(list.indexOf(it), 1); saveLibrary(); renderLeft(); } });
}
// キャンバスにパーツをドロップ
cv.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('application/x-es-part')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
cv.addEventListener('drop', (e) => {
  const id = e.dataTransfer && e.dataTransfer.getData('application/x-es-part'); if (!id) return;
  e.preventDefault(); e.stopPropagation(); const part = LIB.parts.find((p) => p.id === id); if (part) placePart(part, svgPt(e));
});
