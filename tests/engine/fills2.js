// 新しい塗り方（js/fills2.js）の確認：4つの形 × 5種類を縫い目にして数値を検査し、SVG のプレビューを出す
// 使い方: node tests/engine/fills2.js [出力SVGのパス]
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, F = ES.fills2;

// ---- 形 ----
const ringOf = (p) => G.flatten(p, 0.3);
const rot = (r, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return r.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
const SHAPES = [
  { nm: '円', rings: [ringOf(G.ellipsePath(0, 0, 300, 300))], hole: false },
  { nm: '星', rings: [ringOf(G.starPath(0, 0, 350, 150, 5))], hole: false },
  { nm: 'ドーナツ', rings: [ringOf(G.ellipsePath(0, 0, 300, 300)), ringOf(G.ellipsePath(0, 0, 120, 120)).reverse()], hole: true },
  { nm: '細長い形', rings: [rot(ringOf(G.rectPath(-400, -40, 400, 40, 40)), 20)], hole: false },
];
// ---- 縫い方（sp は埋まり具合の判定に使う。クロスは対象外）----
const KINDS = [
  { nm: 'メアンダー', fn: F.meander, opt: { seed: 7 }, sp: 20, maxRuns: (h) => (h ? 3 : 2) },
  { nm: 'クロス', fn: F.cross, opt: {}, sp: null, maxRuns: () => 6 },
  { nm: '同心円', fn: F.concentricCircles, opt: {}, sp: 4, maxRuns: () => 4 },
  { nm: 'ジグザグ', fn: F.zigzagFill, opt: { angle: 15 }, sp: 4, maxRuns: () => 4 },
  { nm: 'あみ目', fn: F.crossHatch, opt: {}, sp: 15, maxRuns: () => 4 },
];

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('  NG', msg); } };
// 点と線分の距離
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
// 形のふちまでの距離
function edgeDist(p, rings) { let d = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(p, r[i], r[(i + 1) % r.length])); return d; }
// 線分の集まりを格子に入れて、近くの線分だけ探せるようにする
function segGrid(segs, cell) {
  const g = new Map(), key = (i, j) => i + ',' + j;
  segs.forEach((s, n) => {
    const i0 = Math.floor(Math.min(s[0][0], s[1][0]) / cell), i1 = Math.floor(Math.max(s[0][0], s[1][0]) / cell);
    const j0 = Math.floor(Math.min(s[0][1], s[1][1]) / cell), j1 = Math.floor(Math.max(s[0][1], s[1][1]) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); if (!g.has(k)) g.set(k, []); g.get(k).push(n); }
  });
  return { near: (p) => { const i = Math.floor(p[0] / cell), j = Math.floor(p[1] / cell), out = new Set(); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) (g.get(key(i + a, j + b)) || []).forEach((n) => out.add(n)); return out; }, g };
}
// 2本の線分が交わるか（端どうしが触れるだけのものは数えない）
function crosses(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b), e = 1e-9;
  return ((d1 > e && d2 < -e) || (d1 < -e && d2 > e)) && ((d3 > e && d4 < -e) || (d3 < -e && d4 > e));
}
// 線分の集まりの中で交わる組の数（next[n]＝線分 n の次の線分は端を共有するので除く）
function countCross(segs) {
  const sg = segGrid(segs, 30); let n = 0;
  for (const list of sg.g.values()) for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
    const a = list[x], b = list[y]; if (Math.abs(a - b) <= 1) continue;
    if (crosses(segs[a][0], segs[a][1], segs[b][0], segs[b][1])) n++;
  }
  return n;   // 同じ組が複数のマスで数えられることがあるので、0 かどうかだけを見る
}
const segsOf = (runs) => { const s = []; runs.forEach((r) => { for (let i = 1; i < r.length; i++) s.push([r[i - 1], r[i]]); s.push(null); }); return s.filter(Boolean); };
function areaOf(rings) { const bb = G.bboxOfRings(rings), st = 4; let n = 0; for (let y = bb.y0; y < bb.y1; y += st) for (let x = bb.x0; x < bb.x1; x += st) if (G.inside([x, y], rings)) n++; return n * st * st; }

const results = [];
for (const sh of SHAPES) {
  const area = areaOf(sh.rings), mm2 = area / 100;
  console.log(`■ ${sh.nm}（面積 ${mm2.toFixed(0)}mm²）`);
  for (const k of KINDS) {
    const t0 = Date.now(), from = [-600, -600];
    const runs = k.fn(sh.rings, k.opt, from), ms = Date.now() - t0;
    results.push({ sh, k, runs });
    const tag = `${sh.nm}／${k.nm}`, pts = [].concat(...runs), count = pts.length;
    check(runs.length >= 1 && count > 0, `${tag}: 針が無い`);
    // NaN なし
    check(pts.every((p) => isFinite(p[0]) && isFinite(p[1])), `${tag}: NaN を含む`);
    // 1針 7mm 以下
    let maxSt = 0; runs.forEach((r) => { for (let i = 1; i < r.length; i++) maxSt = Math.max(maxSt, G.dist(r[i - 1], r[i])); });
    check(maxSt <= 70.01, `${tag}: 最長の針 ${(maxSt / 10).toFixed(2)}mm`);
    // 針が形の内側（0.5mm の余裕）
    let out = 0, worst = 0; pts.forEach((p) => { if (!G.inside(p, sh.rings)) { const d = edgeDist(p, sh.rings); worst = Math.max(worst, d); if (d > 5) out++; } });
    check(out === 0, `${tag}: 形の外の針 ${out}本（最大 ${(worst / 10).toFixed(2)}mm）`);
    // run の数（糸切りの目安）
    const maxRuns = k.maxRuns(sh.hole);
    check(runs.length <= maxRuns, `${tag}: run が ${runs.length} 本（上限 ${maxRuns}）`);
    // 針の数が面積に対して常識的（1mm² あたり 2 針まで。0.4mm 間隔・2.5mm 針目の走り縫いで約 1 針）
    const dens = count / mm2;
    check(dens < 2 && dens > 0.05, `${tag}: 針の密度 ${dens.toFixed(2)}/mm²`);
    // メアンダーの線が自分と交差しない
    let nx = '-';
    if (k.nm === 'メアンダー') { nx = countCross(segsOf(runs)); check(nx === 0, `${tag}: 線が自分と交差している（${nx}か所）`); }
    // 埋まり具合：形の中の格子点の 90% 以上が縫い目の線から sp×0.75 以内
    let cov = '-';
    if (k.sp) {
      const segs = segsOf(runs), T = k.sp * 0.75, sg = segGrid(segs, Math.max(T, 10)), bb = G.bboxOfRings(sh.rings);
      let n = 0, ok = 0;
      for (let y = bb.y0 + 3; y < bb.y1; y += 6) for (let x = bb.x0 + 3; x < bb.x1; x += 6) {
        if (!G.inside([x, y], sh.rings)) continue; n++;
        for (const s of sg.near([x, y])) if (segDist([x, y], segs[s][0], segs[s][1]) <= T) { ok++; break; }
      }
      cov = ok / n; check(cov >= 0.9, `${tag}: 埋まり ${(cov * 100).toFixed(1)}%`);
      cov = (cov * 100).toFixed(1) + '%';
    }
    // 始まりが from に近い側か。段で縫うものは段のまとまりの端からしか入れないので、形の大きさの 1/4 までの差は許す
    const bbs = G.bboxOfRings(sh.rings), tol = Math.max(60, Math.hypot(bbs.w, bbs.h) / 4);
    const near = Math.min(...pts.map((p) => G.dist(p, from))), d0 = G.dist(runs[0][0], from);
    check(d0 <= near + tol, `${tag}: 縫い始めが from から遠い（${(d0 / 10).toFixed(1)}mm、最寄り ${(near / 10).toFixed(1)}mm）`);
    console.log(`  ${k.nm.padEnd(5, '　')} ${String(count).padStart(5)}針 (${dens.toFixed(2)}/mm²) run ${runs.length} 最長 ${(maxSt / 10).toFixed(2)}mm 外 ${(worst / 10).toFixed(2)}mm 埋まり ${cov} 交差 ${nx} ${ms}ms`);
  }
}
// ジグザグの段どうしが重ならない（段の線分どうしが交わらない）
for (const sh of SHAPES) {
  const rows = F.zigzagRows(sh.rings, { angle: 15 }), segs = [];
  rows.forEach((pcs, r) => pcs.forEach((pc) => { for (let i = 1; i < pc.length; i++) segs.push({ a: pc[i - 1], b: pc[i], r }); }));
  const sg = segGrid(segs.map((s) => [s.a, s.b]), 20); let bad = 0;
  for (const list of sg.g.values()) for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
    const s = segs[list[x]], t = segs[list[y]]; if (s.r !== t.r && crosses(s.a, s.b, t.a, t.b)) bad++;
  }
  check(bad === 0, `${sh.nm}／ジグザグ: 段どうしが交差（${bad}か所）`);
}
// 速い内外判定が G.inside と一致する
for (const sh of SHAPES) {
  const f = F.fastInside(sh.rings), bb = G.bboxOfRings(sh.rings); let bad = 0;
  for (let k = 0; k < 20000; k++) { const p = [bb.x0 - 20 + Math.random() * (bb.w + 40), bb.y0 - 20 + Math.random() * (bb.h + 40)]; if (f(p) !== G.inside(p, sh.rings)) bad++; }
  check(bad === 0, `${sh.nm}: 速い内外判定が ${bad} 点で食い違う`);
}
// クロス：格子にそろった長方形（5×3マス）で、どのマスも＼と／を1本ずつ縫い、往復（同じ対角線を2回）していない
{
  const sz = 25, rect = [[[0, 0], [5 * sz, 0], [5 * sz, 3 * sz], [0, 3 * sz]]], runs = F.cross(rect, { size: sz }, null), cnt = new Map();
  const k = (p) => Math.round(p[0]) + ',' + Math.round(p[1]);
  runs.forEach((r) => { for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i]; if (Math.abs(Math.abs(a[0] - b[0]) - sz) < 0.5 && Math.abs(Math.abs(a[1] - b[1]) - sz) < 0.5) { const key = [k(a), k(b)].sort().join('|'); cnt.set(key, (cnt.get(key) || 0) + 1); } } });
  let ok = true;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) {
    const x = i * sz, y = j * sz, d1 = [k([x, y]), k([x + sz, y + sz])].sort().join('|'), d2 = [k([x + sz, y]), k([x, y + sz])].sort().join('|');
    if (cnt.get(d1) !== 1 || cnt.get(d2) !== 1) ok = false;
  }
  check(ok && runs.length === 1, `クロスの縫い方（対角線 ${[...cnt.values()].join(',')}、run ${runs.length}）`);
}
// 同じ seed なら同じ、違う seed なら違うメアンダー
{
  const r = SHAPES[0].rings, a = JSON.stringify(F.meander(r, { seed: 3 }, null)), b = JSON.stringify(F.meander(r, { seed: 3 }, null)), c = JSON.stringify(F.meander(r, { seed: 4 }, null));
  check(a === b && a !== c, 'メアンダーの seed');
}
// 空の形・小さすぎる形でも落ちない
for (const k of KINDS) {
  check(Array.isArray(k.fn([], k.opt, null)), `${k.nm}: 空の形`);
  const tiny = [ringOf(G.ellipsePath(0, 0, 6, 6))], r = k.fn(tiny, k.opt, null);
  check(Array.isArray(r) && [].concat(...r).every((p) => isFinite(p[0]) && isFinite(p[1])), `${k.nm}: 小さすぎる形`);
}

// ---- プレビュー SVG（列＝縫い方、行＝形）----
const outPath = process.argv[2];
if (outPath) {
  const W = 860, pad = 30, cols = KINDS.length, rowsN = SHAPES.length, COLS = ['#1d4e89', '#b5361d', '#2f7d32', '#7b3fa0', '#a86b00'];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols * W} ${rowsN * W + 60}" width="${cols * 300}" height="${Math.round((rowsN * W + 60) * 300 / W)}">`;
  s += `<rect width="100%" height="100%" fill="#f3efe6"/>`;
  KINDS.forEach((k, c) => { s += `<text x="${c * W + W / 2}" y="44" font-size="40" text-anchor="middle" font-family="sans-serif">${k.nm}</text>`; });
  results.forEach(({ sh, k, runs }) => {
    const c = KINDS.indexOf(k), r = SHAPES.indexOf(sh), ox = c * W + W / 2, oy = 60 + r * W + W / 2;
    s += `<g transform="translate(${ox},${oy})">`;
    sh.rings.forEach((ring) => { s += `<path d="M${ring.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}Z" fill="#fff" fill-opacity="0.6" stroke="#bbb" stroke-width="2"/>`; });
    runs.forEach((run, i) => { s += `<path d="M${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}" fill="none" stroke="${COLS[i % COLS.length]}" stroke-width="1.4" stroke-linejoin="round"/>`; });
    const st = runs[0] && runs[0][0]; if (st) s += `<circle cx="${st[0].toFixed(1)}" cy="${st[1].toFixed(1)}" r="8" fill="#e00"/>`;
    s += `<text x="${-W / 2 + pad}" y="${-W / 2 + pad + 20}" font-size="28" font-family="sans-serif" fill="#555">${sh.nm} ${[].concat(...runs).length}針 run${runs.length}</text></g>`;
  });
  s += '</svg>'; fs.writeFileSync(outPath, s); console.log('SVG:', outPath);
}
console.log(fail ? `失敗 ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
