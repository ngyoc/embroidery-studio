// 密度のグラデーション（b.grad）の確認：円・四角に radial と linear をかけて縫い目にし、段（円）の間隔を測る
// 使い方: node tests/engine/gradient.js [出力SVGのパス]
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, S = ES.stitch, M = ES.model;

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('  NG', msg); } };
const CIRCLE = () => [G.ellipsePath(0, 0, 300, 300)];          // 直径 60mm の円
const SQUARE = () => [G.rectPath(-300, -300, 300, 300)];        // 60mm 角の四角
const HLINE = [[[-300, 0], [-100, 0], [100, 0], [300, 0]]];      // 横向きの向き線（段は横に並ぶ）
const mk = (paths, props) => M.makeBlock('fill', { paths, density: 0.4, ul: 'none', pull: 0.2, ...props });

// 点と線分の距離・形のふちまでの距離
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
function edgeDist(p, rings) { let d = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(p, r[i], r[(i + 1) % r.length])); return d; }

// 段の間隔を測る：原点 o・段の向き ang（ラジアン）の座標で、u＝probeU の線を横切る「段らしい」針（段の向きに近い針）の s を集める。
// ふちから 1.5mm 以内は、段の端の折り返しやふち沿いの移動が混じるので数えない
function rowPositions(runs, o, ang, probeU, rings) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, ss = [];
  const us = (p) => [(p[0] - o[0]) * dx + (p[1] - o[1]) * dy, (p[0] - o[0]) * nx + (p[1] - o[1]) * ny];
  for (const run of runs) for (let i = 1; i < run.length; i++) {
    const [ua, sa] = us(run[i - 1]), [ub, sb] = us(run[i]);
    if (Math.abs(sb - sa) > Math.abs(ub - ua) * 0.35) continue;
    if ((ua - probeU) * (ub - probeU) >= 0) continue;
    const s = sa + (sb - sa) * (probeU - ua) / (ub - ua), p = [o[0] + dx * probeU + nx * s, o[1] + dy * probeU + ny * s];
    if (rings && (!G.inside(p, rings) || edgeDist(p, rings) < 15)) continue;
    ss.push(s);
  }
  ss.sort((a, b) => a - b);
  const out = []; for (const s of ss) if (!out.length || s - out[out.length - 1] > 0.6) out.push(s);
  return out;
}
// 並んだ位置から、間隔とその真ん中の位置の組を作る
const gapsOf = (pos) => pos.slice(1).map((s, i) => ({ m: (s + pos[i]) / 2, g: s - pos[i] }));
// 同心円の半径：針の点の中心からの距離を集め、3点以上が乗っている半径を円とみなす（ふちから 1mm 以内の点は、ふち沿いの移動が混じるので除く）
function circleRadii(runs, c, rings) {
  const cnt = new Map();
  for (const run of runs) for (const p of run) { if (edgeDist(p, rings) < 10) continue; const k = Math.round(G.dist(p, c) * 4); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const rs = [...cnt.entries()].filter(([, n]) => n >= 3).map(([k]) => k / 4).sort((a, b) => a - b);
  const out = []; for (const r of rs) if (!out.length || r - out[out.length - 1] > 0.6) out.push(r);
  return out;
}
// 縫い目の線の長さ÷面積（≒ 1／間隔）を、円板（中心から rIn まで）と輪（rA〜rB）で比べる
function lineDensity(runs, rings, c, r0, r1) {
  let L = 0, A = 0;
  for (const run of runs) for (let i = 1; i < run.length; i++) { const m = G.lerp(run[i - 1], run[i], 0.5), d = G.dist(m, c); if (d >= r0 && d < r1) L += G.dist(run[i - 1], run[i]); }
  for (let y = c[1] - r1; y <= c[1] + r1; y += 4) for (let x = c[0] - r1; x <= c[0] + r1; x += 4) { const d = Math.hypot(x - c[0], y - c[1]); if (d >= r0 && d < r1 && G.inside([x, y], rings)) A += 16; }
  return A ? L / A : 0;
}
// 共通の検査：針がある・NaN なし・形の外に出ない（ふちから 0.3mm まで許す）・1針 7mm 以下
function common(tag, g, rings) {
  const runs = g.ul.concat(g.top), pts = [].concat(...runs);
  check(g.count > 50, `${tag}: 針が少ない（${g.count}）`);
  check(pts.every((p) => isFinite(p[0]) && isFinite(p[1])), `${tag}: NaN を含む`);
  let out = 0, worst = 0; pts.forEach((p) => { if (!G.inside(p, rings)) { const d = edgeDist(p, rings); worst = Math.max(worst, d); if (d > 3) out++; } });
  check(out === 0, `${tag}: 形の外の針 ${out}本（最大 ${(worst / 10).toFixed(2)}mm）`);
  let longest = 0; runs.forEach((r) => { for (let i = 1; i < r.length; i++) longest = Math.max(longest, G.dist(r[i - 1], r[i])); });
  check(longest <= 70.01, `${tag}: 最長の針 ${(longest / 10).toFixed(2)}mm`);
  return { longest, worst };
}
// 間隔の列を検査：各間隔がその場所の狙い（gr.at）に近い・決めた向きに単調に変わる
function checkGaps(tag, gaps, expectAt, mono) {
  let bad = 0, worst = 0;
  for (const { m, g } of gaps) { const e = expectAt(m), err = Math.abs(g - e); if (err > e * 0.12 + 0.3) { bad++; worst = Math.max(worst, err); } }
  check(bad === 0, `${tag}: 狙いから外れた間隔 ${bad}か所（最大 ${(worst / 10).toFixed(3)}mm）`);
  // mono：間隔が増えていくはずの順に並べた列。0.03mm までの揺れは許す
  let back = 0; for (let i = 1; i < mono.length; i++) if (mono[i] < mono[i - 1] - 0.3) back++;
  check(back === 0, `${tag}: 間隔が単調でない所 ${back}か所`);
}
const f2 = (v) => (v / 10).toFixed(2);
const shown = [];

// ---- 1〜4：まっすぐな段（タタミ・サテン） ----
const ROWCASES = [
  { nm: '円・タタミ・radial', paths: CIRCLE(), props: { type: 'tatami', dirs: HLINE, grad: { type: 'radial', from: 0.4, to: 1.5 } } },
  { nm: '円・サテン・radial（ease）', paths: CIRCLE(), props: { type: 'satin', dirs: HLINE, grad: { type: 'radial', from: 0.4, to: 1.2, curve: 'ease' } } },
  { nm: '四角・タタミ・radial（中心ずらし・45°）', paths: SQUARE(), props: { type: 'tatami', dirs: null, grad: { type: 'radial', c: [100, -50], r: 25, from: 0.4, to: 1.5 } } },
  { nm: '四角・タタミ・linear（下へ）', paths: SQUARE(), props: { type: 'tatami', dirs: HLINE, grad: { type: 'linear', a: 90, from: 0.4, to: 1.5 } } },
];
// 段そのもの（S.makeRowsGrad の線）を測る。段の向きにならしているので、基準の線から遠い段は狙いより少し広くなる（2割まで許す）
const rowCuts = (rows, o, ang, probeU, rings) => {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, out = [];
  rows.forEach((segs) => segs.forEach((pl) => { for (let i = 1; i < pl.length; i++) {
    const ua = (pl[i - 1][0] - o[0]) * dx + (pl[i - 1][1] - o[1]) * dy, ub = (pl[i][0] - o[0]) * dx + (pl[i][1] - o[1]) * dy;
    if ((ua - probeU) * (ub - probeU) > 0 || ua === ub) continue;
    const t = (probeU - ua) / (ub - ua), p = G.lerp(pl[i - 1], pl[i], t), s = (p[0] - o[0]) * nx + (p[1] - o[1]) * ny;
    if (!rings || (G.inside(p, rings) && edgeDist(p, rings) >= 15)) out.push(s);
    break;
  } }));
  return out;
};
for (const cs of ROWCASES) {
  const b = mk(cs.paths, cs.props), rings = S.ringsOf(b), t0 = Date.now(), g = S.generate(b, [-400, -400]), ms = Date.now() - t0;
  const gr = S.gradOf(b.grad, rings, b.density), info = common(cs.nm, g, rings);
  const ang = b.dirs ? 0 : Math.PI / 4, o = gr.anchor, dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const rows = S.makeRowsGrad(rings, b.dirs, gr, b.dirs ? null : ang);
  // 段どうしが交わらない：いくつかの縦の線で、段の並び順に位置が増えていく
  let cross = 0;
  for (let u = -280; u <= 280; u += 35) { const ss = rowCuts(rows, o, ang, u + 0.37, null); for (let i = 1; i < ss.length; i++) if (ss[i] <= ss[i - 1]) cross++; }
  check(cross === 0, `${cs.nm}: 段どうしが交わる所 ${cross}か所`);
  // 中心（基準の線）を通る縦の線で、段の間隔を測る
  const pos = rowCuts(rows, o, ang, 0.37, rings), gaps = gapsOf(pos), at = (m) => gr.at([o[0] + nx * m, o[1] + ny * m]);
  let bad = 0, worst = 0;
  for (const { m, g: gp } of gaps) { const e = at(m), err = Math.abs(gp - e); if (err > e * 0.2 + 0.3) { bad++; worst = Math.max(worst, err); } }
  check(bad === 0, `${cs.nm}: 狙いから外れた段の間隔 ${bad}か所（最大 ${f2(worst)}mm）`);
  // 中心から外へ（radial は両側それぞれ）、linear は始点から終点へ、間隔が単調に変わる（0.03mm までの揺れは許す）
  // radial は r の内側だけ（r より外は狙いが一定で、ならしの揺れ（2割まで）は上の検査で見ている）
  const inR = (x) => gr.type !== 'radial' || Math.abs(x.m) <= gr.r;
  const seqs = gr.type === 'radial' ? [gaps.filter((x) => x.m > 0 && inR(x)), gaps.filter((x) => x.m < 0 && inR(x)).reverse()] : [gaps];
  for (const sq of seqs) { let back = 0; for (let i = 1; i < sq.length; i++) if ((gr.to >= gr.from ? 1 : -1) * (sq[i].g - sq[i - 1].g) < -0.3) back++; check(back === 0, `${cs.nm}: 間隔が単調でない所 ${back}か所`); }
  const inner = gaps.reduce((a, x) => (Math.abs(x.m) < Math.abs(a.m) ? x : a), gaps[0]), first = gaps[0], last = gaps[gaps.length - 1];
  let lo, hi;
  if (gr.type === 'radial') {
    lo = inner.g; const far = gaps.reduce((a, x) => (Math.abs(x.m) > Math.abs(a.m) ? x : a), gaps[0]); hi = far.g;
    check(Math.abs(lo - gr.from) <= gr.from * 0.12 + 0.3, `${cs.nm}: 中心の間隔 ${f2(lo)}mm（狙い ${f2(gr.from)}mm）`);
    // 中心から一番遠い段の間隔：その場所の狙い（r より外なら to）に近い
    const eFar = at(far.m); check(Math.abs(hi - eFar) <= eFar * 0.2, `${cs.nm}: 外側の段の間隔 ${f2(hi)}mm（狙い ${f2(eFar)}mm、to ${f2(gr.to)}mm）`);
  } else {
    lo = first.g; hi = last.g;
    check(Math.abs(lo - gr.from) <= gr.from * 0.15 + 0.3, `${cs.nm}: 始点側の間隔 ${f2(lo)}mm（狙い ${f2(gr.from)}mm）`);
    check(Math.abs(hi - gr.to) <= gr.to * 0.12, `${cs.nm}: 終点側の間隔 ${f2(hi)}mm（狙い ${f2(gr.to)}mm）`);
  }
  // 縫い目でも、密な所の糸の線は粗い所より多い
  const c = gr.type === 'radial' ? gr.c : null;
  if (c) { const din = lineDensity(g.top, rings, c, 0, 40), dout = lineDensity(g.top, rings, c, Math.min(gr.r, 260) - 40, Math.min(gr.r, 260)); check(din / dout > 1.5, `${cs.nm}: 縫い目の線の密度の比 ${(din / dout).toFixed(2)}`); }
  console.log(`${cs.nm}：${g.count}針・段 ${pos.length}本・中心側 ${f2(lo)}mm → 外側 ${f2(hi)}mm・最長 ${f2(info.longest)}mm・${ms}ms`);
  shown.push({ nm: cs.nm, rings, g });
}

// ---- 5：linear を段に沿う向きにかける（段が扇形に開く）。線の密度で確かめる ----
{
  const nm = '円・タタミ・linear（段に沿う）', b = mk(CIRCLE(), { type: 'tatami', dirs: HLINE, grad: { type: 'linear', a: 0, from: 0.4, to: 1.5 } });
  const rings = S.ringsOf(b), g = S.generate(b, null); common(nm, g, rings);
  const dl = lineDensity(g.top, rings, [-220, 0], 0, 60), dr = lineDensity(g.top, rings, [220, 0], 0, 60);
  check(dl / dr > 2, `${nm}: 左右の線の密度の比 ${(dl / dr).toFixed(2)}`);
  console.log(`${nm}：${g.count}針・線の密度 左 ${(dl * 10).toFixed(2)} 右 ${(dr * 10).toFixed(2)}（/mm）`);
  shown.push({ nm, rings, g });
}

// ---- 6〜7：同心円 ----
const CIRCASES = [
  { nm: '四角・同心円・radial', paths: SQUARE(), props: { type: 'circles', grad: { type: 'radial', c: [0, 0], from: 0.4, to: 1.5 } }, c: [0, 0] },
  { nm: '円・同心円・radial（中心ずらし・ease）', paths: CIRCLE(), props: { type: 'circles', grad: { type: 'radial', c: [80, 60], r: 20, from: 0.4, to: 1.5, curve: 'ease' } }, c: [80, 60] },
];
for (const cs of CIRCASES) {
  const b = mk(cs.paths, cs.props), rings = S.ringsOf(b), t0 = Date.now(), g = S.generate(b, [-400, -400]), ms = Date.now() - t0;
  const gr = S.gradOf(b.grad, rings, b.density), info = common(cs.nm, g, rings);
  let Rmax = 0; for (const r of rings) for (const p of r) Rmax = Math.max(Rmax, G.dist(p, cs.c));
  const rs = circleRadii(g.top, cs.c, rings), gaps = gapsOf(rs), at = (m) => gr.byDist(m, Rmax);
  checkGaps(cs.nm, gaps, at, gaps.map((x) => x.g));
  check(Math.abs(gaps[0].g - gr.from) <= gr.from * 0.15 + 0.3, `${cs.nm}: 中心の間隔 ${f2(gaps[0].g)}mm（狙い ${f2(gr.from)}mm）`);
  const last = gaps[gaps.length - 1];
  check(Math.abs(last.g - gr.to) <= gr.to * 0.12, `${cs.nm}: 外側の間隔 ${f2(last.g)}mm（狙い ${f2(gr.to)}mm）`);
  console.log(`${cs.nm}：${g.count}針・円 ${rs.length}本・中心 ${f2(gaps[0].g)}mm → 外側 ${f2(last.g)}mm・最長 ${f2(info.longest)}mm・${ms}ms`);
  shown.push({ nm: cs.nm, rings, g });
}

// ---- 8：向き線2本（流線）にも効く。線の密度で確かめる ----
{
  const nm = '四角・タタミ・向き線2本・radial', b = mk(SQUARE(), { type: 'tatami', dirs: [[[-300, -150], [-100, -250], [100, -50], [300, -150]], [[-300, 150], [-100, 50], [100, 250], [300, 150]]], grad: { type: 'radial', from: 0.4, to: 1.5 } });
  const rings = S.ringsOf(b), t0 = Date.now(), g = S.generate(b, null), ms = Date.now() - t0; common(nm, g, rings);
  const din = lineDensity(g.top, rings, [0, 0], 0, 60), dout = lineDensity(g.top, rings, [0, 0], 250, 290);
  check(din / dout > 2, `${nm}: 中心と外の線の密度の比 ${(din / dout).toFixed(2)}`);
  console.log(`${nm}：${g.count}針・線の密度 中心 ${(din * 10).toFixed(2)} 外 ${(dout * 10).toFixed(2)}（/mm）・${ms}ms`);
  shown.push({ nm, rings, g });
}

// ---- 9：間隔は 0.2mm 未満にならない ----
{
  const b = mk(CIRCLE(), { type: 'tatami', dirs: HLINE, grad: { type: 'radial', from: 0.05, to: 0.1 } }), g = S.generate(b, null);
  const gaps = gapsOf(rowPositions(g.top, [0, 0], 0, 0.37, S.ringsOf(b))), mn = Math.min(...gaps.map((x) => x.g));
  check(mn >= 1.95, `0.2mm 未満の段の間隔 ${f2(mn)}mm`);
  const cb = mk(SQUARE(), { type: 'circles', grad: { type: 'radial', c: [0, 0], from: 0.05, to: 0.1 } }), c = S.generate(cb, null);
  const cg = gapsOf(circleRadii(c.top, [0, 0], S.ringsOf(cb))), cmn = Math.min(...cg.map((x) => x.g));
  check(cmn >= 1.95, `0.2mm 未満の円の間隔 ${f2(cmn)}mm`);
  console.log(`最小の間隔：段 ${f2(mn)}mm・円 ${f2(cmn)}mm`);
}

// ---- 10：grad が無い・空・知らない種類なら、今までと1針も変わらない ----
{
  let same = 0, n = 0;
  for (const paths of [CIRCLE, SQUARE]) for (const type of ['tatami', 'satin', 'circles']) for (const dirs of [null, HLINE]) {
    const base = JSON.stringify(S.generate(mk(paths(), { type, dirs }), [-400, -400]));
    for (const grad of [undefined, null, {}, { type: 'none' }]) { n++; S.clearCache(); if (JSON.stringify(S.generate(mk(paths(), { type, dirs, grad }), [-400, -400])) === base) same++; }
  }
  check(same === n, `grad なしの結果が変わった（${n - same}/${n}）`);
  // 見本の鳥：grad を足していない作品は、針の数も位置も同じ（compile 2回で一致）
  const a = JSON.stringify(S.compile(M.sampleBird()).seq); S.clearCache(); const b2 = JSON.stringify(S.compile(M.sampleBird()).seq);
  check(a === b2, '見本の鳥の結果が一定でない');
  console.log(`grad なし：${same}/${n} が同じ`);
}

// ---- プレビュー SVG ----
const outPath = process.argv[2];
if (outPath) {
  const W = 700, cols = 3, rowsN = Math.ceil(shown.length / cols);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols * W} ${rowsN * W}" width="${cols * 420}" height="${rowsN * 420}"><rect width="100%" height="100%" fill="#f3efe6"/>`;
  shown.forEach(({ nm, rings, g }, i) => {
    const ox = (i % cols) * W + W / 2, oy = Math.floor(i / cols) * W + W / 2 + 20;
    s += `<g transform="translate(${ox},${oy})">`;
    rings.forEach((ring) => { s += `<path d="M${ring.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}Z" fill="#fff" stroke="#bbb" stroke-width="2"/>`; });
    g.top.forEach((run) => { s += `<path d="M${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}" fill="none" stroke="#1d4e89" stroke-width="1" stroke-linejoin="round"/>`; });
    s += `<text x="${-W / 2 + 20}" y="${-W / 2 + 10}" font-size="26" font-family="sans-serif" fill="#333">${nm}（${g.count}針）</text></g>`;
  });
  s += '</svg>'; fs.writeFileSync(outPath, s); console.log('SVG:', outPath);
}
console.log(fail ? `失敗 ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
