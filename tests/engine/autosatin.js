// 細い面はサテンで作る（v0.25）の確認：形のいちばん太い所の幅（maxWidthOf）・計算の時間・作品の設定の初期値・autoSatinProps
// 使い方: node tests/engine/autosatin.js
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'textsatin', 'sym', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, S = ES.stitch, M = ES.model, MM = 10;

let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
const near = (v, want, tol, m) => ok(Math.abs(v - want) <= tol, `${m}（${v.toFixed(2)}mm・期待 ${want}±${tol}）`);
const rect = (w, h, ox = 0, oy = 0) => [[ox, oy], [ox + w, oy], [ox + w, oy + h], [ox, oy + h]].map((p) => [p[0] * MM, p[1] * MM]);
const circ = (r, n = 240) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * r * MM, Math.sin(i / n * 2 * Math.PI) * r * MM]);
// 幅 w mm の C 字の帯（半径 20mm の円弧 270°）
function cBand(w) {
  const N = 120, R = [], O = [], I = [];
  for (let i = 0; i <= N; i++) { const a = (-135 + 270 * i / N) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); O.push([c * (20 + w / 2) * MM, s * (20 + w / 2) * MM]); I.push([c * (20 - w / 2) * MM, s * (20 - w / 2) * MM]); }
  return O.concat(I.reverse());
}

near(S.maxWidthOf([rect(5, 30)]), 5, 0.3, '5×30mm の長方形');
near(S.maxWidthOf([circ(6)]), 12, 0.3, '半径 6mm の円');
near(S.maxWidthOf([cBand(5)]), 5, 0.3, '幅 5mm の C 字の帯');
// 穴のある枠：穴の中は形の外。角では帯の幅より大きな円が入る（3×3mm の角の内側の角に接する円：直径 3(1+√2)/(1+√2)... 約 3.5mm）。穴を無視すると 20mm になるので、それより十分小さいこと
{ const w = S.maxWidthOf([rect(20, 20), rect(14, 14, 3, 3)]); near(w, 3.51, 0.3, '外 20×20mm に中 14×14mm の穴の枠（角の内側の角に接する円で 3.51mm）'); ok(w < 5, '穴の中は形の外として測っている'); }
near(S.maxWidthOf([rect(8.5, 40)]), 8.5, 0.3, '8.5×40mm の長方形');
ok(S.maxWidthOf([]) === 0, 'からの形は 0');
{ const t = process.hrtime.bigint(); const w = S.maxWidthOf([rect(80, 80)]); const ms = Number(process.hrtime.bigint() - t) / 1e6; near(w, 80, 0.6, '80×80mm の形'); ok(ms <= 200, `80×80mm の計算時間 ${ms.toFixed(1)}ms（200ms 以内）`); }
{ const t = process.hrtime.bigint(); S.maxWidthOf([circ(40, 800)]); const ms = Number(process.hrtime.bigint() - t) / 1e6; ok(ms <= 200, `半径 40mm の円（800点）の計算時間 ${ms.toFixed(1)}ms`); }

// autoSatinProps
const mk = (rings) => M.makeBlock('fill', { paths: rings.map((r) => ({ closed: true, nodes: r.map(([x, y]) => ES.geom.mkNode(x, y)) })) });
{ const a = S.autoSatinProps(mk([rect(5, 30)]), 9); ok(a && a.type === 'satin' && a.satinFlow === 'shape' && a.dirsAuto === true && a.maxLen == null, '5mm 幅：サテン・形に沿う・向きは自動・maxLen は変えない'); }
{ const a = S.autoSatinProps(mk([rect(8, 30)]), 9); ok(a && Math.abs(a.maxLen - 8.5) <= 0.4, `8mm 幅：maxLen は幅+0.5 ほど（${a && a.maxLen}）`); }
{ const a = S.autoSatinProps(mk([rect(9, 30)]), 9.5); ok(a && Math.abs(a.maxLen - 9.5) <= 0.4, `9mm 幅：maxLen 9.5 ほど（${a && a.maxLen}）`); }
{ const a = S.autoSatinProps(mk([rect(11.5, 30)]), 12); ok(a && a.maxLen === 10, `11.5mm 幅（上限 12）：maxLen は 10 まで（${a && a.maxLen}）`); }
ok(S.autoSatinProps(mk([rect(20, 20)]), 9) === null, '20×20mm：タタミのまま（null）');
ok(S.autoSatinProps(mk([rect(5, 30)]), 0) === null, '上限 0：何もしない');

// 作品の設定の初期値
{ const p = M.newProject(); ok(p.autoSatin === false && p.autoSatinW === 9, 'newProject：autoSatin false（v0.25.1）・autoSatinW 9'); }
{ const p = M.normalizeProject({ format: M.FORMAT, version: 1, blocks: [] }); ok(p.autoSatin === false && p.autoSatinW === 9, '前の作業データ（設定なし）：初期値が入る（v0.25.1 でオフ）'); }
{ const p = M.normalizeProject({ format: M.FORMAT, version: 1, blocks: [], autoSatin: false, autoSatinW: 7 }); ok(p.autoSatin === false && p.autoSatinW === 7, '保存された設定（オフ・7mm）はそのまま残る'); }
{ const b = { id: 'x', kind: 'fill', type: 'tatami', paths: [] }, p = M.normalizeProject({ format: M.FORMAT, version: 1, blocks: [b] }); ok(p.blocks[0].type === 'tatami', '前の作業データの面の縫い方は変わらない'); }

console.log(fail ? `NG ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
