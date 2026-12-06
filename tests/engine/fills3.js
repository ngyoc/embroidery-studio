// 面の塗り方その3（js/fills3.js）の確認：いろいろな形 × 6種類（＋opt の別の形）を縫い目にして数値を検査し、SVG のプレビューを出す
// 使い方: node tests/engine/fills3.js [出力SVGのパス]
//   出力を指定すると、全体の一覧（出力.svg）と、80mm 角を大きく見る拡大図（出力_zoom.svg）を書き出す
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, F = ES.fills3, fastInside = ES.fills2.fastInside;

// ---- 形 ----
const ringOf = (p) => G.flatten(p, 0.3);
const rot = (r, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return r.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
const arc = (R, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [Math.cos(a) * R, Math.sin(a) * R]; });
// 葉っぱ：曲がった中心線の両側に幅をつけた形。中心線をそのまま背骨に使う
const leafMid = Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [-360 + 720 * t, -70 * Math.sin(Math.PI * t) + 40 * t]; });
const leafW = (t) => 190 * Math.pow(Math.sin(Math.PI * t), 0.75);
const leafRing = (() => {
  const L = [], R = [];
  leafMid.forEach((p, i) => {
    const t = i / 40, q = leafMid[Math.min(40, i + 1)], o = leafMid[Math.max(0, i - 1)], d = [q[0] - o[0], q[1] - o[1]], l = Math.hypot(d[0], d[1]), n = [-d[1] / l, d[0] / l], w = leafW(t);
    L.push([p[0] + n[0] * w, p[1] + n[1] * w]); R.push([p[0] - n[0] * w, p[1] - n[1] * w]);
  });
  return L.concat(R.slice(1, -1).reverse());
})();
const SHAPES = [
  { nm: '円', rings: [ringOf(G.ellipsePath(0, 0, 300, 300))], simple: true },
  { nm: '星', rings: [ringOf(G.starPath(0, 0, 350, 150, 5))], simple: true },
  { nm: 'ドーナツ', rings: [ringOf(G.ellipsePath(0, 0, 300, 300)), ringOf(G.ellipsePath(0, 0, 120, 120)).reverse()] },
  { nm: '細長い形', rings: [rot(ringOf(G.rectPath(-400, -40, 400, 40, 40)), 20)], simple: true },
  { nm: 'C字', rings: [arc(320, 40, 320, 70).concat(arc(170, 320, 40, 50))] },
  { nm: 'L字', rings: [[[-300, -350], [-100, -350], [-100, 150], [350, 150], [350, 350], [-300, 350]]] },
  { nm: '葉っぱ', rings: [leafRing], simple: true, spine: leafMid },
];
// ---- 縫い方（cov＝埋まり具合の判定の距離）----
const KINDS = [
  { nm: 'ステム', fn: F.stem, opt: {}, cov: 10 },
  { nm: 'ステム(輪郭)', fn: F.stem, opt: { follow: 'contour' }, cov: 10 },
  { nm: 'ロング＆ショート', fn: F.longShort, opt: { seed: 3 }, cov: 7 },
  { nm: 'プログラム(ひし形)', fn: F.program, opt: { pattern: 'diamond' }, cov: 4 },
  { nm: 'プログラム(波)', fn: F.program, opt: { pattern: 'wave' }, cov: 4 },
  { nm: 'プログラム(れんが)', fn: F.program, opt: { pattern: 'brick' }, cov: 4 },
  { nm: 'プログラム(市松)', fn: F.program, opt: { pattern: 'check' }, cov: 4 },
  { nm: 'プログラム(うろこ)', fn: F.program, opt: { pattern: 'scale' }, cov: 4 },
  { nm: 'フィッシュボーン', fn: F.fishbone, opt: {}, cov: 8, spine: true },
  { nm: 'フレイム', fn: F.flame, opt: {}, cov: 7 },
  { nm: 'かご編み', fn: F.basket, opt: { angle: 15 }, cov: 8 },
];
const optOf = (k, sh) => (k.spine && sh.spine ? Object.assign({}, k.opt, { spine: sh.spine }) : k.opt);

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('  NG', msg); } };
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
function edgeDist(p, rings) { let d = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(p, r[i], r[(i + 1) % r.length])); return d; }
function segGrid(segs, cell) {
  const g = new Map(), key = (i, j) => i + ',' + j;
  segs.forEach((s, n) => {
    const i0 = Math.floor(Math.min(s[0][0], s[1][0]) / cell), i1 = Math.floor(Math.max(s[0][0], s[1][0]) / cell);
    const j0 = Math.floor(Math.min(s[0][1], s[1][1]) / cell), j1 = Math.floor(Math.max(s[0][1], s[1][1]) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push(n); }
  });
  return { near: (p) => { const i = Math.floor(p[0] / cell), j = Math.floor(p[1] / cell), out = new Set(); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) (g.get(key(i + a, j + b)) || []).forEach((n) => out.add(n)); return out; } };
}
const segsOf = (runs) => { const s = []; runs.forEach((r) => { for (let i = 1; i < r.length; i++) s.push([r[i - 1], r[i]]); }); return s; };
// 種つきの乱数（テストの点を毎回同じにする）
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// 2本の線分が交わるか（端が触れるだけは数えない）
function crosses(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b), e = 1e-9;
  return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
}

// 1回分の検査。戻り値は表示用の要約
function inspect(sh, k, runs, ms, from) {
  const tag = `${sh.nm}／${k.nm}`, pts = [].concat(...runs), isIn = fastInside(sh.rings);
  check(runs.length >= 1 && pts.length > 0, `${tag}: 針が無い`);
  if (!pts.length) return null;
  check(pts.every((p) => isFinite(p[0]) && isFinite(p[1])), `${tag}: NaN を含む`);
  const maxLen = (k.opt.maxLen || 70) + 0.01;
  let maxSt = 0, dup = 0; runs.forEach((r) => { for (let i = 1; i < r.length; i++) { const L = G.dist(r[i - 1], r[i]); maxSt = Math.max(maxSt, L); if (L < 0.3) dup++; } });
  check(maxSt <= maxLen, `${tag}: 最長の針 ${(maxSt / 10).toFixed(2)}mm`);
  check(dup === 0, `${tag}: 0.03mm 未満の重なった点 ${dup}`);
  // 針の点が形の中（ふちから 0.6mm 以内は許す）
  let outPt = 0, worst = 0; pts.forEach((p) => { if (!isIn(p)) { const d = edgeDist(p, sh.rings); worst = Math.max(worst, d); if (d > 6) outPt++; } });
  check(outPt === 0, `${tag}: 形の外の点 ${outPt}（最大 ${(worst / 10).toFixed(2)}mm）`);
  // 形の外を通る針：ふち（穴も）の辺と交わる針のうち、外へ 0.6mm より出ているもの
  const E = []; sh.rings.forEach((r) => r.forEach((p, i) => E.push([p, r[(i + 1) % r.length]])));
  const eg = segGrid(E, 40), segs = segsOf(runs);
  let crossN = 0, outSeg = 0, segWorst = 0;
  for (const [a, b] of segs) {
    const hit = new Set(); const L = G.dist(a, b), n = Math.max(1, Math.ceil(L / 20));
    for (let s = 0; s <= n; s++) for (const e of eg.near(G.lerp(a, b, s / n))) hit.add(e);
    let c = 0; for (const e of hit) if (crosses(a, b, E[e][0], E[e][1])) c++;
    if (!c) continue;
    crossN++;
    let w = 0; const m = Math.max(2, Math.ceil(L));
    for (let s = 1; s < m; s++) { const p = G.lerp(a, b, s / m); if (!isIn(p)) w = Math.max(w, edgeDist(p, sh.rings)); }
    segWorst = Math.max(segWorst, w); if (w > 6) outSeg++;
  }
  check(outSeg === 0, `${tag}: 形の外を通る針 ${outSeg}本（最大 ${(segWorst / 10).toFixed(2)}mm 外）`);
  // run の数（糸切りの目安）
  const maxRuns = sh.simple ? 3 : 6;
  check(runs.length <= maxRuns, `${tag}: run が ${runs.length} 本（上限 ${maxRuns}）`);
  // 埋まり具合：形の中のランダムな点 3000 個のうち 97% 以上が、最寄りの針の線分から cov 以内
  const sg = segGrid(segs, Math.max(k.cov, 12)), bb = G.bboxOfRings(sh.rings), R = rng(11);
  let n = 0, ok = 0, far = 0;
  while (n < 3000) {
    const p = [bb.x0 + R() * bb.w, bb.y0 + R() * bb.h]; if (!isIn(p)) continue; n++;
    let d = Infinity; for (const s of sg.near(p)) d = Math.min(d, segDist(p, segs[s][0], segs[s][1]));
    if (d <= k.cov) ok++; else far = Math.max(far, Math.min(d, 999));
  }
  const cov = ok / n;
  check(cov >= 0.97, `${tag}: 埋まり ${(cov * 100).toFixed(1)}%（${(k.cov / 10).toFixed(2)}mm 以内）`);
  // 縫い始めが from に近い側か（段のまとまりの端からしか入れないので、形の大きさの 1/2 までの差は許す）
  const tol = Math.max(60, Math.hypot(bb.w, bb.h) / 2), near = Math.min(...pts.map((p) => G.dist(p, from))), d0 = G.dist(runs[0][0], from);
  check(d0 <= near + tol, `${tag}: 縫い始めが from から遠い（${(d0 / 10).toFixed(1)}mm、最寄り ${(near / 10).toFixed(1)}mm）`);
  return `${String(pts.length).padStart(6)}針 run ${runs.length} 最長 ${(maxSt / 10).toFixed(2)}mm 外 ${(worst / 10).toFixed(2)}mm ふち越え ${crossN}本(最大${(segWorst / 10).toFixed(2)}mm) 埋まり ${(cov * 100).toFixed(1)}% ${ms}ms`;
}

const results = [];
for (const sh of SHAPES) {
  console.log(`■ ${sh.nm}`);
  for (const k of KINDS) {
    const from = [-600, -600], opt = optOf(k, sh), t0 = Date.now();
    const runs = k.fn(sh.rings, opt, from), ms = Date.now() - t0;
    results.push({ sh, k, runs });
    const s = inspect(sh, k, runs, ms, from);
    // 同じ opt なら同じ結果
    check(JSON.stringify(k.fn(sh.rings, opt, from)) === JSON.stringify(runs), `${sh.nm}／${k.nm}: 同じ opt で結果が変わる`);
    if (s) console.log(`  ${k.nm.padEnd(12, '　')}${s}`);
  }
}
// 速さ：80mm 角で 1 種類 300ms 以内
{
  console.log('■ 速さ（80mm 角）');
  const sq = [[[-400, -400], [400, -400], [400, 400], [-400, 400]]];
  for (const k of KINDS) {
    k.fn(sq, k.opt, null);   // 1回目は JIT の準備
    const t0 = Date.now(), runs = k.fn(sq, k.opt, [-500, -500]), ms = Date.now() - t0;
    console.log(`  ${k.nm.padEnd(12, '　')}${String([].concat(...runs).length).padStart(6)}針 run ${runs.length} ${ms}ms`);
    check(ms <= 300, `80mm 角／${k.nm}: ${ms}ms`);
  }
}
// ロング＆ショート：seed が違えば違う結果
{
  const r = SHAPES[0].rings, a = JSON.stringify(F.longShort(r, { seed: 1 }, null)), b = JSON.stringify(F.longShort(r, { seed: 2 }, null));
  check(a !== b, 'ロング＆ショートの seed が効いていない');
}
// プログラムフィル：柄の線の上に針が並ぶ（ひし形の線 x/60 ± y/24 = 整数 から 0.05mm 以内の針の点が 2 割以上）
{
  const runs = F.program(SHAPES[0].rings, { pattern: 'diamond' }, null), pts = [].concat(...runs);
  const onLine = pts.filter(([x, y]) => [x / 60 + y / 24, x / 60 - y / 24].some((f) => Math.abs(f - Math.round(f)) / Math.hypot(1 / 60, 1 / 24) < 0.5)).length / pts.length;
  check(onLine > 0.2, `プログラムフィル: 柄の線の上の針 ${(onLine * 100).toFixed(0)}%`);
  console.log(`■ プログラムフィル（円・ひし形）：柄の線の上の針 ${(onLine * 100).toFixed(0)}%`);
}
// かご編み：マスの中の針は、偶数マスは横向き・奇数マスは縦向き（angle 0 の正方形で、マスの中に収まる長い針の向きを数える）
{
  const sq = [[[0, 0], [400, 0], [400, 400], [0, 400]]], runs = F.basket(sq, { size: 40 }, null); let good = 0, bad = 0;
  runs.forEach((r) => { for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], L = G.dist(a, b); if (L < 30) continue;
    const m = G.lerp(a, b, 0.5), ci = Math.floor(m[0] / 40), cj = Math.floor(m[1] / 40), horiz = (ci + cj) % 2 === 0;
    const isH = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]); if (isH === horiz) good++; else bad++;
  } });
  check(bad <= good * 0.02, `かご編みの向き（合う ${good}・違う ${bad}）`);
  console.log(`■ かご編み（40mm 角）：マスの向きに合う針 ${good}、違う針 ${bad}`);
}
// 空の形・小さすぎる形でも落ちない
for (const k of KINDS) {
  check(Array.isArray(k.fn([], k.opt, null)), `${k.nm}: 空の形`);
  const tiny = [ringOf(G.ellipsePath(0, 0, 6, 6))], r = k.fn(tiny, k.opt, null);
  check(Array.isArray(r) && [].concat(...r).every((p) => isFinite(p[0]) && isFinite(p[1])), `${k.nm}: 小さすぎる形`);
}

// ---- プレビュー SVG ----
const outPath = process.argv[2];
const runPath = (run) => `M${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}`;
if (outPath) {
  // 一覧：列＝縫い方、行＝形
  const W = 860, cols = KINDS.length, rowsN = SHAPES.length;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols * W} ${rowsN * W + 70}" width="${cols * 260}" height="${Math.round((rowsN * W + 70) * 260 / W)}">`;
  s += `<rect width="100%" height="100%" fill="#f3efe6"/>`;
  KINDS.forEach((k, c) => { s += `<text x="${c * W + W / 2}" y="50" font-size="46" text-anchor="middle" font-family="sans-serif">${k.nm}</text>`; });
  results.forEach(({ sh, k, runs }) => {
    const c = KINDS.indexOf(k), r = SHAPES.indexOf(sh), ox = c * W + W / 2, oy = 70 + r * W + W / 2;
    s += `<g transform="translate(${ox},${oy})">`;
    sh.rings.forEach((ring) => { s += `<path d="M${ring.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}Z" fill="#fff" stroke="#bbb" stroke-width="2"/>`; });
    runs.forEach((run) => { s += `<path d="${runPath(run)}" fill="none" stroke="#1d4e89" stroke-opacity="0.55" stroke-width="3" stroke-linejoin="round"/>`; });
    const st = runs[0] && runs[0][0]; if (st) s += `<circle cx="${st[0].toFixed(1)}" cy="${st[1].toFixed(1)}" r="9" fill="#e00"/>`;
    s += `<text x="${-W / 2 + 30}" y="${-W / 2 + 50}" font-size="30" font-family="sans-serif" fill="#555">${[].concat(...runs).length}針 run${runs.length}</text></g>`;
  });
  s += '</svg>'; fs.writeFileSync(outPath, s); console.log('SVG:', outPath);
  // 拡大図：80mm 角の上の真ん中 40mm 角を、縫い方ごとに大きく
  // 細い線と針の点で描く（針穴の並び＝柄が見えるように）
  const sq = [[[-400, -400], [400, -400], [400, 400], [-400, 400]]], Z = 400, per = 4;
  const rowsZ = Math.ceil(KINDS.length / per);
  let z = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${per * (Z + 20)} ${rowsZ * (Z + 50)}" width="${per * (Z + 20) * 2.4}" height="${rowsZ * (Z + 50) * 2.4}">`;
  z += `<rect width="100%" height="100%" fill="#f3efe6"/>`;
  KINDS.forEach((k, i) => {
    const cx = (i % per) * (Z + 20) + 10, cy = Math.floor(i / per) * (Z + 50) + 40, runs = k.fn(sq, k.opt, null);
    z += `<text x="${cx}" y="${cy - 10}" font-size="20" font-family="sans-serif">${k.nm}</text>`;
    const z0 = z.length;
    z += `<svg x="${cx}" y="${cy}" width="${Z}" height="${Z}" viewBox="-200 -400 ${Z} ${Z}"><rect x="-200" y="-400" width="${Z}" height="${Z}" fill="#fff"/>`;
    runs.forEach((run) => { z += `<path d="${runPath(run)}" fill="none" stroke="#1d4e89" stroke-opacity="0.45" stroke-width="1.2" stroke-linejoin="round"/>`; });
    runs.forEach((run) => run.forEach((p) => { if (p[0] > -205 && p[0] < 205 && p[1] < 5) z += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="1.4" fill="#111"/>`; }));
    z += `</svg>`;
    // 1種類ずつの拡大図（細かい所を見る用）。環境変数 F3_EACH=1 のときだけ
    if (process.env.F3_EACH) fs.writeFileSync(outPath.replace(/\.svg$/i, '') + `_zoom${i}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Z} ${Z}" width="1000" height="1000">` + z.slice(z0).replace(/^<svg x="[^"]*" y="[^"]*"/, '<svg x="0" y="0"') + '</svg>');
  });
  z += '</svg>'; const zp = outPath.replace(/\.svg$/i, '') + '_zoom.svg'; fs.writeFileSync(zp, z); console.log('SVG:', zp);
}
console.log(fail ? `失敗 ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
