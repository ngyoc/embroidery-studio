// 起動とキー操作・ファイルのドロップ
'use strict';
(async function init() {
  try { const t = localStorage.getItem('es-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) { /* 使えない環境ではダーク */ }
  $('#verLbl').textContent = 'v' + APP_VERSION;
  // ブロックの一覧（表）：開いていたか・高さを覚えておく
  try { const h = +localStorage.getItem('es-dockH'); if (h > 0) $('#dock').style.height = h + 'px'; S.table = localStorage.getItem('es-table') === '1'; $('#dock').classList.toggle('hidden', !S.table); } catch (e) { /* 覚えられない環境では閉じた状態から */ }
  buildMenus(); setView('shape'); fitView();
  await loadLibrary();
  // 前回の作業を復元
  let restored = false;
  try {
    const saved = await ES.store.get('current');
    if (saved && saved.blocks) {
      loadProject(saved); restored = true; undoStack.length = 0;
      if (saved.blocks.length || saved.underlay) toast(`前回の作業を復元しました（${new Date(saved.updated || Date.now()).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}）`, '新しく作る', showEmpty);
    }
  } catch (e) { console.warn(e); S.saveErr = true; S.saveMsg = e.message; toast('自動保存が使えません：' + e.message + '（作業データの保存は使えます）'); }
  if (!restored) invalidate({ all: true });
  const q = new URLSearchParams(location.search);
  if (q.has('sample')) openSample();
  if (q.get('ws')) setWs(+q.get('ws'));
})();

// ---- 上部・浮き部品のボタン ----
document.querySelectorAll('#ws button').forEach((b) => b.onclick = () => setWs(+b.dataset.ws));
document.querySelectorAll('#views button').forEach((b) => b.onclick = () => setView(b.dataset.v));
$('#chkPhoto').onchange = (e) => { L.photo.style.display = e.target.checked && P.underlay ? '' : 'none'; };
$('#chkUnder').onchange = (e) => cv.classList.toggle('no-under', !e.target.checked);
$('#chkDens').onchange = (e) => toggleDensity(e.target.checked);
// 仕上がりの糸の太さ（この画面だけの好み。ブラウザに覚える）
const setThw = (v) => { cv.style.setProperty('--thw', v * MM); $('#thw').value = v; $('#thwV').textContent = (+v).toFixed(2); try { localStorage.setItem('es-thw', v); } catch (e) { /* 覚えられない環境では毎回 0.35mm */ } };
{ let v0 = 0.35; try { v0 = +localStorage.getItem('es-thw') || 0.35; } catch (e) { /* 既定のまま */ } setThw(v0); }
$('#thw').oninput = (e) => setThw(+e.target.value);
// 仕上がり表示の下地の塗り（ふだんはオフ。オンにしたかどうかは覚えておく）
const setBase = (on) => { cv.classList.toggle('show-base', on); $('#chkBase').checked = on; try { localStorage.setItem('es-base', on ? '1' : '0'); } catch (e) { /* 覚えられない環境では毎回オフ */ } };
{ let on = false; try { on = localStorage.getItem('es-base') === '1'; } catch (e) { /* 既定のまま */ } setBase(on); }
$('#chkBase').onchange = (e) => setBase(e.target.checked);
$('#chkPts').onchange = (e) => { cv.classList.toggle('show-pts', e.target.checked); if (e.target.checked && S.view !== 'stitch') setView('stitch'); };
$('#cmdkBtn').onclick = (e) => { e.stopPropagation(); openPalette(); };
$('#undoBtn').onclick = doUndo; $('#redoBtn').onclick = doRedo;
$('#zIn').onclick = () => zoomBy(1.25); $('#zOut').onclick = () => zoomBy(0.8); $('#zFit').onclick = fitView;
$('#simR').oninput = (e) => { S.simV = +e.target.value; updSim(); };
$('#simPlay').onclick = playSim;
const simStep = (e) => (e.altKey ? 100 : e.shiftKey ? 10 : 1);
$('#simFwd').onclick = (e) => { S.simV = Math.min(S.simTotal || 0, S.simV + simStep(e)); updSim(); };
$('#simBack').onclick = (e) => { S.simV = Math.max(0, S.simV - simStep(e)); updSim(); };
$('#simNextC').onclick = () => simJump(1); $('#simPrevC').onclick = () => simJump(-1);
$('#simN').onkeydown = (e) => { if (e.key !== 'Enter' || imeKey(e)) return; const v = parseInt(e.target.value, 10); if (isFinite(v)) { S.simV = Math.max(0, Math.min(S.simTotal || 0, v)); updSim(); } e.target.blur(); };
$('#simOnly').onchange = () => { stopSim(); renderSimBase(); S.simV = 0; updSim(); };
document.addEventListener('click', (e) => { document.querySelectorAll('.menu.open').forEach((x) => x.classList.remove('open')); if (!e.target.closest('.pop,.ctxm')) closePops(); });
window.addEventListener('resize', () => fitKeep());
bindRulers();
window.addEventListener('pointermove', () => { if (S.rulers !== false) renderRulers(); });
// 閉じる前に保存を確実に
window.addEventListener('beforeunload', () => { if (saveT) { clearTimeout(saveT); saveNow(); } });

// ---- キー操作（docs/keymap.md）----
document.addEventListener('keydown', (e) => {
  if (imeKey(e)) return;
  // 文字を入れる欄だけキーを渡す（チェックボックス・スライダー・色を押したあとも ⌘Z などが効くように）
  if (e.target.matches && e.target.matches('textarea,select,input:not([type=checkbox]):not([type=range]):not([type=color]):not([type=radio])')) { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.target.matches && e.target.matches('input') && e.key === ' ') e.preventDefault();
  if (document.querySelector('.dlgwrap')) { if (e.key === 'Escape') closeDialog(); return; }
  if (!$('#empty').classList.contains('hidden')) { if (e.key === 'Escape' && (P.blocks.length || P.underlay)) hideEmpty(); return; }   // はじめの画面の間はキャンバスのキーを止める   // ダイアログの間はキャンバスのキーを止める
  // その場で変形の最中は、変形のキーだけを受け付ける
  if (S.modal) { if (modalKey(e)) { e.preventDefault(); return; } }
  // 文字キーは押した場所（e.code）で見る：Mac の ⌥ で入る文字が変わっても（⌥H→「˙」）、日本語入力がオンでも効くように
  const mod = e.metaKey || e.ctrlKey, key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : /^Digit\d$/.test(e.code) && !e.shiftKey ? e.code.slice(5) : e.key.toLowerCase();
  if (mod && key === 'k') { e.preventDefault(); openPalette(); return; }
  if (mod && e.code === 'KeyB') { e.preventDefault(); toggleTable(); return; }
  // 描いている途中の ⌘Z は、最後に打った点だけ消す（Illustrator と同じ）
  if (mod && key === 'z' && !e.shiftKey && S.draw && ((S.draw.nodes && S.draw.nodes.length) || (S.draw.pts && S.draw.pts.length))) { e.preventDefault(); if (S.draw.nodes) { S.draw.nodes.pop(); if (!S.draw.nodes.length) finishDraw(false); } else S.draw.pts.pop(); renderDraw(); return; }
  if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
  if (mod && key === 'y') { e.preventDefault(); doRedo(); return; }
  if (mod && /^[1-4]$/.test(e.key)) { e.preventDefault(); setWs(+e.key); return; }
  if (mod && key === 'a') { e.preventDefault(); if (['direct', 'anchor', 'addpt', 'delpt'].includes(S.tool) && editBlock()) selectAllNodes(); else selectAll(); return; }
  if (mod && key === 's') { e.preventDefault(); saveProjectFile(); return; }
  if (mod && key === 'o') { e.preventDefault(); openFileDialog(); return; }
  if (mod && key === 'e') { e.preventDefault(); exportPES(); return; }
  if (mod && key === 'j') { e.preventDefault(); joinPaths(); return; }
  if (mod && key === 'r') { e.preventDefault(); S.rulers = S.rulers === false; renderRulers(); toast(S.rulers === false ? '定規を隠しました' : '定規を表示しました'); return; }
  if (mod && (e.key === ';' || e.code === 'Semicolon') && e.altKey) { e.preventDefault(); S.guidesLocked = !S.guidesLocked; toast(S.guidesLocked ? 'ガイドをロックしました' : 'ガイドのロックを外しました'); return; }
  if (mod && (e.key === ';' || e.code === 'Semicolon')) { e.preventDefault(); S.showGuides = S.showGuides === false; renderOverlay(); toast(S.showGuides === false ? 'ガイドを隠しました' : 'ガイドを表示しました'); return; }
  if (mod && e.key === '5') { e.preventDefault(); guidesFromSel(); return; }
  if (mod && e.code === 'KeyV' && e.altKey) { e.preventDefault(); pasteAttrs(!e.shiftKey); return; }
  if (mod && e.code === 'KeyG') { e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); return; }
  if (mod && e.code === 'KeyL') { e.preventDefault(); e.altKey ? unlockAll() : lockSel(); return; }
  if (mod && key === 'c') { copySel(); return; }
  if (mod && key === 'v') { pasteClip(); return; }
  if (mod && key === 'd') { e.preventDefault(); dupSel(); return; }
  if (mod && e.key === '0') { e.preventDefault(); fitView(); return; }
  if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); zoomBy(1.25); return; }
  if (mod && e.key === '-') { e.preventDefault(); zoomBy(0.8); return; }
  if (mod && (e.code === 'BracketLeft' || e.key === '[' || e.key === '{')) { e.preventDefault(); moveSel(e.shiftKey ? 'first' : -1); return; }
  if (mod && (e.code === 'BracketRight' || e.key === ']' || e.key === '}')) { e.preventDefault(); moveSel(e.shiftKey ? 'last' : 1); return; }
  // ⌘⌫（Mac の Finder と同じ）でも削除
  if (mod && (e.key === 'Backspace' || e.key === 'Delete') && !S.draw) { e.preventDefault(); delSel(); return; }
  if (mod) return;
  // 図形を描いている途中の ↑↓（辺・角の数）
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && shapeArrow(e.key === 'ArrowUp')) { e.preventDefault(); return; }
  // マニュアルパンチ
  if (S.tool === 'punch' && !mod) {
    const pm = { z: 'line', x: 'curve', v: 'run', b: 'feed' }[key];
    if (pm && !e.shiftKey) { setPunchMode(pm); e.preventDefault(); return; }
    if (S.draw && S.draw.punch) {
      if (e.key === 'Enter') { finishPunch(); e.preventDefault(); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { S.draw.pts.pop(); renderDraw(); e.preventDefault(); return; }
      if (e.key === 'Escape') { if (S.draw.pts.length) { S.draw.pts = []; renderDraw(); } else { S.draw = null; setTool('select'); } return; }
    } else if (e.key === 'Escape') { setTool('select'); return; }
  }
  // 描いている途中
  if (S.draw && S.draw.nodes) {
    if (e.key === 'Enter') { finishDraw(true); e.preventDefault(); return; }
    if (e.key === 'Escape') { finishDraw(true); return; }   // Esc は描いた所までで終える（Illustrator と同じ）
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); S.draw.nodes.pop(); if (!S.draw.nodes.length) finishDraw(false); else renderDraw(); return; }
  }
  if (S.measure && e.key === 'Escape') { S.measure = null; L.draw.innerHTML = ''; renderCtx(); return; }
  if (S.wand) { if (e.key === 'Enter') { wandCommit(false); return; } if (e.key === 'Escape') { wandCancel(); return; } }
  if (S.eyedrop && e.key === 'Escape') { S.eyedrop = null; cv.classList.remove('pick'); return; }
  if (S.pick) { if (e.key === 'Enter') endPick(true); else if (e.key === 'Escape') endPick(false); else if (e.key === 'Backspace') { S.pick.pop(); updPick(); renderOverlay(); } return; }
  if (e.code === 'Space') { e.preventDefault(); if (S.ws === 3) { playSim(); return; } if (!space) { space = true; cv.classList.add('pan'); } return; }
  if (e.key === 'Escape') { closePops(); document.querySelectorAll('.pal').forEach((x) => x.remove()); if (S.nsel.size) { S.nsel = new Set(); if (['direct', 'anchor', 'addpt', 'delpt'].includes(S.tool)) { setTool('select'); return; } renderOverlay(); renderCtx(); return; } if (S.dsel.size) { S.dsel = new Set(); renderOverlay(); renderCtx(); return; } if (S.symSel && !S.sel.length) { closeSymPanel(); return; } if (S.guideSel) { S.guideSel = null; invalidate({ side: true }); return; } if (S.tool !== 'select' && S.ws !== 4) { setTool('select'); return; } if (S.sel.length || S.ulSel) { S.sel = []; S.ulSel = false; invalidate({ side: true, tools: true }); } return; }
  if (e.key === 'Tab') { e.preventDefault(); toggleEditMode(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace' || (key === 'x' && !e.shiftKey && !e.altKey)) {
    e.preventDefault(); if (S.dsel.size && deleteDirs()) return; if (S.guideSel && !S.sel.length && delGuide()) return; if (['direct', 'anchor', 'addpt', 'delpt'].includes(S.tool) && S.nsel.size && deleteNode()) return; delSel(); return;
  }
  if (e.key.startsWith('Arrow') && (S.sel.length || S.nsel.size || S.dsel.size)) { e.preventDefault(); const s = e.shiftKey ? 10 : 1; nudge(e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0); return; }
  // Blender・Plasticity 風
  if (!e.altKey && !e.shiftKey && (key === 'g' || key === 'r' || key === 's')) { startModal(key.toUpperCase()); e.preventDefault(); return; }
  if (key === 'd' && e.shiftKey) { duplicateAndGrab(); return; }
  if (key === 'h' && e.altKey) { e.preventDefault(); unhideAll(); return; }
  if (key === 'h' && !e.shiftKey) { hideSel(); return; }
  if (e.key === '.' || e.code === 'NumpadDecimal') { zoomToSel(); return; }
  if (e.key === 'Home') { fitView(); return; }
  if (e.key === '?') { showKeys(); return; }
  if (key === 'i' && !e.shiftKey) { startEyedrop((no) => { if (S.sel.length) change('糸の色の変更', () => selBlocks().forEach((x) => { x.c = no; })); else { S.curColor = no; invalidate({ tools: true }); } }); return; }
  if (e.key === 'Enter' && S.tool === 'mirror' && S.sel.length) { placeMirror(selCenter()); return; }   // 軸を置く：Enter で選んだものの中心
  if (e.key === 'Enter' && S.sel.length === 1 && S.tool === 'select') { setTool('direct'); return; }
  // 道具のキー：Shift つきは大文字（M＝多角形、L＝星、C＝アンカー、O＝順番）。記号（+ = -）は文字のまま
  const t = KEYMAP[/^[a-z]$/.test(key) ? (e.shiftKey ? key.toUpperCase() : key) : e.key]; if (t && !e.altKey) setTool(t);
});
document.addEventListener('keyup', (e) => { if (e.code === 'Space') { space = false; cv.classList.remove('pan'); } });

// ---- ファイルのドロップ（画像は下絵、.stitch は作業データ） ----
let dragDepth = 0;
const isFileDrag = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
window.addEventListener('dragenter', (e) => { if (!isFileDrag(e)) return; dragDepth++; $('#dropcover').classList.remove('hidden'); });
window.addEventListener('dragleave', (e) => { if (!isFileDrag(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $('#dropcover').classList.add('hidden'); } });
window.addEventListener('dragover', (e) => { if (isFileDrag(e)) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  if (!isFileDrag(e)) return; e.preventDefault(); dragDepth = 0; $('#dropcover').classList.add('hidden');
  const f = e.dataTransfer.files[0]; if (!f) return;
  if (/\.(stitch|json)$/i.test(f.name)) { await openProjectFile(f); hideEmpty(); }
  else if (/\.(pes|pec)$/i.test(f.name)) await importPESFile(f);
  else if (/\.svg$/i.test(f.name) || f.type === 'image/svg+xml') { const n = await importSVGFile(f); if (n) toast(`SVG から ${n}個のブロックを作りました（グループ）`, '下絵として使う', () => { doUndo(); setUnderlayFile(f); }); }
  else if (/^image\//.test(f.type)) { setUnderlayFile(f); hideEmpty(); }
  else toast('読み込めないファイルです（画像・SVG・PES・作業データ .stitch を選んでください）');
});
