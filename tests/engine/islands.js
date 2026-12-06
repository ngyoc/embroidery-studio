// 島・穴・離れた形の確認：輪郭・うず巻き・放射・同心円・タタミが、穴や形の外に針を落とさず、島の間を縫ってつながないか。
// あわせて、下のレイヤーの線・柱が上の面で切れるか、アップリケで置き換えた元の形（coverOnly）が下を隠すか
// 使い方: node tests/engine/islands.js [出力SVGのパス]
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'sym', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, S = ES.stitch, M = ES.model;

let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
const MM = 10;
const rect = (x0, y0, x1, y1) => G.rectPath(x0, y0, x1, y1);
const mk = (kind, id, paths, props) => M.makeBlock(kind, { id, nm: id, paths, c: '900', density: 0.4, ...props });
const run = (blocks, opts) => { S.clearCache(); return S.compile(blocks, opts); };
const perOf = (r, id) => r.per.find((p) => p.id === id);
const svgParts = [];

// 点から輪のふちまでの距離
function edgeDist(p, rings) {
  let d = Infinity;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); d = Math.min(d, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
  }
  return d;
}
// 針の線（run の中の続いた2点）が形の外（穴の中を含む）を通る長さの合計と、一番長い区間。tol（0.1mm）まではふちの外でもよい
function outside(runs, rings, tol = 5) {
  let tot = 0, worst = 0;
  for (const r of runs) for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], L = dist(a, b), n = Math.max(1, Math.ceil(L / 5)); let seg = 0;
    for (let k = 0; k <= n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (!G.inside(p, rings) && edgeDist(p, rings) > tol) seg += L / n; }
    tot += seg; worst = Math.max(worst, seg);
  }
  return { tot, worst };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ringsOfPaths = (paths) => S.ringsOf({ kind: 'fill', paths });
const allPts = (p) => [].concat(...p.ul, ...p.top);

// ---- 1. 穴あき・島2つの形：輪郭・うず巻き・放射・同心円 ----
// 島A：60×40mm の長方形に 20×10mm の穴。島B：A から 35mm 離れた 15×30mm の長方形。島C：小さい 5×5mm
const SHAPE = () => [rect(-300, -200, 300, 200), rect(-100, -50, 100, 50), rect(650, -150, 800, 150), rect(-25, 300, 25, 350)];
const HOLE = [-100, -50, 100, 50];
const inHole = (pts, d) => pts.filter(([x, y]) => x > HOLE[0] + d && x < HOLE[2] - d && y > HOLE[1] + d && y < HOLE[3] - d);
const results = {};
for (const type of ['contour', 'spiral', 'radial', 'circles']) {
  const b = mk('fill', 'f', SHAPE(), { type, ul: 'none' }), r = run([b]), p = perOf(r, 'f'), rings = ringsOfPaths(SHAPE());
  results[type] = p;
  const pts = allPts(p), o = outside(p.top, rings);
  ok(p.count > 100, `${type}：針がある（${p.count}）`);
  ok(inHole(pts, 3).length === 0, `${type}：穴の中に針を落とさない（${inHole(pts, 3).length}）`);
  ok(o.worst < 10, `${type}：針の線が形の外（穴・島の間）を通らない（外の長さ 合計${(o.tot / MM).toFixed(1)}mm・最長${(o.worst / MM).toFixed(1)}mm）`);
  // 3つの島どれにも針がある
  const inB = pts.filter(([x, y]) => x > 650 && x < 800 && y > -150 && y < 150).length, inC = pts.filter(([x, y]) => x > -25 && x < 25 && y > 300 && y < 350).length;
  ok(inB > 20 && inC > 2, `${type}：2つ目・小さい島も縫う（島B ${inB}針・島C ${inC}針）`);
  ok(p.top.length >= 3, `${type}：島ごとに別の run（${p.top.length}本）`);
  // 穴のまわり（穴のふちから 0.5〜1.5mm）にも針がある
  const ring = pts.filter(([x, y]) => x > HOLE[0] - 15 && x < HOLE[2] + 15 && y > HOLE[1] - 15 && y < HOLE[3] + 15 && !(x > HOLE[0] - 3 && x < HOLE[2] + 3 && y > HOLE[1] - 3 && y < HOLE[3] + 3)).length;
  ok(ring > 20, `${type}：穴のまわりも縫う（${ring}針）`);
  svgParts.push({ type, p, rings });
}
// うず巻きと輪郭は違う結果
{
  const a = JSON.stringify(results.contour.top), b = JSON.stringify(results.spiral.top);
  ok(a !== b, 'うず巻きと輪郭は違う縫い目になる');
  // 輪郭：各周の始まり（run の中の、前の針から周をまたぐ点）が一直線にならない。島A の外側の周の始まりの x 座標がばらける
  // うず巻き：同じ半径の点が続かない（となりの周へ少しずつ寄る）。外側の輪から 2mm 内側までの所で、y=0 の右側を横切る点の x がそろわない
  const crossX = (runs) => { const xs = []; for (const r of runs) for (let i = 1; i < r.length; i++) { const a = r[i - 1], c = r[i]; if (a[0] > 200 && c[0] > 200 && (a[1] < 0) !== (c[1] < 0)) xs.push(a[0] + (c[0] - a[0]) * (0 - a[1]) / (c[1] - a[1])); } return xs.sort((x, y) => y - x); };
  const xs = crossX(results.spiral.top).filter((x) => x < 300 && x > 250), gaps = []; for (let i = 1; i < xs.length; i++) gaps.push(xs[i - 1] - xs[i]);
  ok(xs.length >= 8 && gaps.every((g) => g > 1 && g < 8), `うず巻き：周の間隔がそろっている（右側を横切る ${xs.length}回・間隔 ${gaps.length ? Math.min(...gaps).toFixed(1) + '〜' + Math.max(...gaps).toFixed(1) : '-'}）`);
}
// 輪郭の継ぎ目：周ごとの始まりの位置（周の長さに対する割合）がそろわない（長方形の島 B だけで調べる）
{
  const b = mk('fill', 'f', [rect(0, 0, 300, 300)], { type: 'contour', ul: 'none' }), p = perOf(run([b]), 'f');
  // 周の切り替わり：となりの針への移動のうち、ふちからの深さが 0.25mm 以上変わるもの（縫う向きは内から外）
  const depthOf = ([x, y]) => Math.min(x, 300 - x, y, 300 - y), starts = [];
  const r0 = p.top[0]; for (let i = 1; i < r0.length; i++) if (Math.abs(depthOf(r0[i]) - depthOf(r0[i - 1])) > 2.5 && depthOf(r0[i]) < 140 && depthOf(r0[i - 1]) < 140) starts.push(r0[i]);
  const keys = new Set(starts.map(([x, y]) => Math.round(x / 10) + ',' + Math.round(y / 10)));
  const ang = starts.map(([x, y]) => Math.atan2(y - 150, x - 150)), spread = ang.length ? Math.max(...ang) - Math.min(...ang) : 0;
  ok(starts.length > 10, `輪郭：周がたくさんある（${starts.length}）`);
  ok(keys.size > starts.length * 0.5, `輪郭：周の始まりが一列にならない（${starts.length}周で始まりの位置 ${keys.size}通り）`);
  const sp = mk('fill', 'f', [rect(0, 0, 300, 300)], { type: 'spiral', ul: 'none' }), q = perOf(run([sp]), 'f');
  ok(JSON.stringify(q.top) !== JSON.stringify(p.top), 'うず巻きと輪郭は違う（長方形）');
  // うず巻き：針と針の間で内側へ進む量が少しずつ（周の切り替わりで一気に sp ぶん跳ばない）
  const r1 = q.top[0]; let jumps = 0; for (let i = 1; i < r1.length; i++) if (Math.abs(depthOf(r1[i]) - depthOf(r1[i - 1])) > 3 && Math.min(depthOf(r1[i - 1]), depthOf(r1[i])) > 2 && Math.max(depthOf(r1[i]), depthOf(r1[i - 1])) < 140) jumps++;
  ok(jumps <= 2, `うず巻き：周の切り替わりで内側へ跳ばない（跳び ${jumps}）`);
}

// ---- 2. 同心円・放射：島が島を囲む形（◎）と、近い島どうしでも、島の間に糸を渡さない ----
{
  const BULL = () => [G.ellipsePath(0, 0, 60, 60), G.ellipsePath(0, 0, 200, 200), G.ellipsePath(0, 0, 140, 140)];
  const NEAR = () => [rect(-200, -100, -20, 100), rect(10, -100, 190, 100)];
  const SLOT = () => [rect(-200, -150, 200, 150), rect(-150, -10, 150, 10), rect(-10, -120, 10, -30)];
  for (const [nm, mkP] of [['◎', BULL], ['近い島', NEAR], ['細い穴', SLOT]]) for (const type of ['circles', 'radial', 'contour', 'spiral']) {
    const b = mk('fill', 'f', mkP(), { type, ul: 'none' }), p = perOf(run([b]), 'f'), o = outside(p.top, ringsOfPaths(mkP()));
    ok(p.count > 50 && o.worst < 10 && o.tot < 30, `${nm}・${type}：島の間や穴の上を縫ってつながない（${p.top.length}本・外の長さ 合計${(o.tot / MM).toFixed(1)}mm・最長${(o.worst / MM).toFixed(1)}mm）`);
  }
}

// ---- 3. 文字に似た離れた形のタタミ：形の外を通る針がない（向き線なし・2本・下縫いも） ----
{
  const shapes = {
    'I I I': () => [rect(-200, -150, -160, 150), rect(-140, -150, -100, 150), rect(-80, -150, -40, 150)],
    '三': () => [rect(-150, -100, 150, -70), rect(-120, -30, 120, 0), rect(-170, 30, 170, 60)],
    'i': () => [rect(-20, -150, 20, -110), rect(-20, -90, 20, 150)],
    '斜め': () => [rect(-200, -200, -120, -120), rect(-100, -100, -20, -20), rect(0, 0, 80, 80)],
  };
  const DIRS = [[[-300, -300], [-200, -250], [-100, -200], [0, -150]], [[-300, 300], [-200, 250], [-100, 200], [0, 150]]];
  for (const [nm, mkP] of Object.entries(shapes)) for (const type of ['tatami', 'satin']) for (const dirs of [null, DIRS]) {
    const b = mk('fill', 'f', mkP(), { type, ul: 'tatami', dirs }), p = perOf(run([b]), 'f'), rings = ringsOfPaths(mkP());
    const o = outside(p.top, rings), u = outside(p.ul, rings);
    ok(o.worst < 5 && u.worst < 5, `${nm}・${type}${dirs ? '・向き線2本' : ''}：形の外を通る針がない（本縫い 最長${(o.worst / MM).toFixed(1)}mm・下縫い 最長${(u.worst / MM).toFixed(1)}mm）`);
  }
}

// ---- 4. 下のレイヤーの線・柱が、上の面の中で切れる ----
{
  const ln = () => mk('line', 'ln', M.parseD('M-300,0 L300,0'), { type: 'triple' });
  const col = () => mk('column', 'col', M.parseD('M0,-300 L0,300'), { type: 'satin', width: 3 });
  const edge = () => mk('column', 'f~e', M.parseD('M-300,-250 L300,-250'), { type: 'satin', width: 2 });
  const top = () => mk('fill', 'top', [rect(-100, -280, 100, 100)], { c: '010' });
  const box = [-100 + 5, -280 + 5, 100 - 5, 100 - 5];   // 重ね代 0.5mm の内側
  const inBox = (pts) => pts.filter(([x, y]) => x > box[0] + 2 && x < box[2] - 2 && y > box[1] + 2 && y < box[3] - 2).length;
  const off = run([ln(), col(), edge(), top()]), on = run([ln(), col(), edge(), top()], { hideUnder: true });
  for (const id of ['ln', 'col', 'f~e']) {
    const a = perOf(off, id), b = perOf(on, id);
    ok(inBox(allPts(a)) > 10 && inBox(allPts(b)) === 0, `${id}：上の面の中で切れる（中の針 ${inBox(allPts(a))}→${inBox(allPts(b))}）`);
    // 針の線も中を通らない（切れた所は別の run）
    const mids = []; b.top.forEach((r) => { for (let i = 1; i < r.length; i++) mids.push([(r[i - 1][0] + r[i][0]) / 2, (r[i - 1][1] + r[i][1]) / 2]); });
    ok(inBox(mids) === 0 && b.top.length >= 2, `${id}：切れた断片は別の run（${b.top.length}本・中を通る針 ${inBox(mids)}）`);
  }
  // レイヤー指定：ふちは元の番号＋0.5。上の面（1）が下の面のふち（0.5）を切り、下の面より上のふちは切られない
  const lay = run([ln(), col(), edge(), top()], { hideUnder: true, layer: { ln: 0, col: 0, 'f~e': 0.5, top: 1 } });
  ok(inBox(allPts(perOf(lay, 'f~e'))) === 0 && inBox(allPts(perOf(lay, 'ln'))) === 0, 'レイヤー指定：下のふち・線は上の面で切れる');
  const lay2 = run([ln(), col(), edge(), top()], { hideUnder: true, layer: { ln: 2, col: 2, 'f~e': 1.5, top: 1 } });
  ok(JSON.stringify(perOf(lay2, 'ln').top) === JSON.stringify(perOf(off, 'ln').top) && inBox(allPts(perOf(lay2, 'f~e'))) > 0, 'レイヤー指定：上の線・ふちは切れない');
  // hideUnder なし・sewUnder・読み込んだ縫い目は切らない
  const su = run([{ ...ln(), sewUnder: true }, col(), edge(), top()], { hideUnder: true });
  ok(JSON.stringify(perOf(su, 'ln').top) === JSON.stringify(perOf(off, 'ln').top), 'sewUnder の線は切らない');
  const st = { ...mk('stitch', 'st', []), st: [[[-300, 10], [-100, 10], [0, 10], [100, 10], [300, 10]]] };
  const so = run([st, top()], { hideUnder: true });
  ok(perOf(so, 'st').count === 5, '読み込んだ縫い目は切らない');
}

// ---- 5. アップリケで置き換えた元の形（vis=false・coverOnly）が下の面を隠す ----
{
  const under = () => mk('fill', 'under', [rect(-300, -200, 300, 200)], { ul: 'none' });
  const orig = (props) => mk('fill', 'orig', [rect(-150, -100, 150, 100)], { c: '214', ...props });
  const inner = (p) => [].concat(...p.top).filter(([x, y]) => x > -140 && x < 140 && y > -90 && y < 90).length;
  const a = run([under(), orig({ vis: false })], { hideUnder: true }), b = run([under(), orig({ vis: false, coverOnly: true })], { hideUnder: true });
  ok(inner(perOf(a, 'under')) > 100, `coverOnly でない縫わないブロックは隠さない（中の針 ${inner(perOf(a, 'under'))}）`);
  ok(inner(perOf(b, 'under')) === 0, `coverOnly のブロックは下を隠す（中の針 ${inner(perOf(b, 'under'))}）`);
  ok(!perOf(b, 'orig') && b.design.colors.length === 1, 'coverOnly のブロックは縫わない');
  const l1 = run([under(), orig({ vis: false, coverOnly: true })], { hideUnder: true, layer: { under: 0, orig: 1 } });
  const l2 = run([under(), orig({ vis: false, coverOnly: true })], { hideUnder: true, layer: { under: 0 } });
  const l3 = run([under(), orig({ vis: false, coverOnly: true })], { hideUnder: true, layer: { under: 2, orig: 1 } });
  ok(inner(perOf(l1, 'under')) === 0 && inner(perOf(l2, 'under')) === 0 && inner(perOf(l3, 'under')) > 100, 'レイヤー指定でも coverOnly は上なら隠す（表に無ければ縫う順で）');
  const c = run([under(), orig({ vis: false, coverOnly: true })]);
  ok(inner(perOf(c, 'under')) > 100, 'hideUnder なしなら coverOnly でも隠さない');
}

// ---- 6. 柱を隠す側にする（opts.coverColumns）：幅 2mm 以上の柱の帯の下は、下の面を縫わない ----
{
  const under = () => mk('fill', 'under', [rect(-300, -200, 300, 200)], { ul: 'none' });
  const col = (w, closed) => mk('column', 'col', closed ? [G.ellipsePath(0, 0, 120, 120)] : M.parseD('M-250,0 L250,0'), { type: 'satin', width: w, c: '214' });
  const band = (pts, hw) => pts.filter(([x, y]) => Math.abs(y) < hw && Math.abs(x) < 230).length;
  const ringBand = (pts, hw) => pts.filter(([x, y]) => Math.abs(Math.hypot(x, y) - 120) < hw).length;
  const a = run([under(), col(4)], { hideUnder: true }), b = run([under(), col(4)], { hideUnder: true, coverColumns: true });
  ok(band(allPts(perOf(a, 'under')), 10) > 50 && band(allPts(perOf(b, 'under')), 10) === 0, `幅4mmの柱の下を抜く（帯の中の針 ${band(allPts(perOf(a, 'under')), 10)}→${band(allPts(perOf(b, 'under')), 10)}）`);
  ok(perOf(a, 'col').count === perOf(b, 'col').count, `柱そのものの針の数は変わらない（${perOf(a, 'col').count}／${perOf(b, 'col').count}）`);
  const c = run([under(), col(1.5)], { hideUnder: true }), d = run([under(), col(1.5)], { hideUnder: true, coverColumns: true });
  ok(JSON.stringify(perOf(c, 'under').top) === JSON.stringify(perOf(d, 'under').top), '幅2mm未満の柱は隠す側にしない');
  const e = run([under(), col(4, true)], { hideUnder: true, coverColumns: true });
  const pe = allPts(perOf(e, 'under'));
  ok(ringBand(pe, 10) === 0 && pe.filter(([x, y]) => Math.hypot(x, y) < 90).length > 50, `閉じた柱は輪の帯だけ抜く（帯の中 ${ringBand(pe, 10)}・内側 ${pe.filter(([x, y]) => Math.hypot(x, y) < 90).length}）`);
  const f = run([under(), col(4)], { coverColumns: true });
  ok(JSON.stringify(perOf(f, 'under').top) === JSON.stringify(perOf(run([under(), col(4)]), 'under').top), 'hideUnder なしなら coverColumns でも変わらない');
}

// ---- 7. 対象の縫い方でないときは、前の stitch.js と1針も変わらない（overlap.js の決まった形の f2 を輪郭以外にしたもの） ----
{
  const crypto = require('crypto');
  // 前の stitch.js（この修正の前）で計算したハッシュ
  // satin は v0.17.2 で分割サテンの分け目をばらつかせたので変わった
  // circles は v0.19.10 で下縫いから本縫いへの移動を糸を切らずにつなぐようにしたので変わった（前は '3068624a65b0'。ブロックごとの縫い目は同じ）
  // satin は v0.20 で面のサテンを平行（ふちで短く送る）からジグザグにしたので変わった（前は 'e032becd9c8d'）
  const OLD = { tatami: '50300b6f8ccb', satin: '0c85174ce626', circles: 'f38a84a6555c' };
  for (const t2 of Object.keys(OLD)) {
    const FIX = [
      { id: 'f1', nm: '', kind: 'fill', type: 'tatami', c: '900', vis: true, paths: [rect(-300, -200, 300, 200)], dirs: null, pins: null, density: 0.4, len: 4, pull: 0.2, ul: 'tatami', ulInset: 0.3, stagger: '1/4', maxLen: 7, minLen: 0.1, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', overlap: false },
      { id: 'f2', nm: '', kind: 'fill', type: t2, c: '214', vis: true, paths: [G.ellipsePath(0, 0, 150, 100)], dirs: null, pins: null, density: 0.5, len: 3, pull: 0.2, ul: 'edge', ulInset: 0.3, maxLen: 7, minLen: 0.1, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', overlap: false },
      { id: 'f3', nm: '', kind: 'fill', type: 'tatami', c: '007', vis: true, paths: [rect(100, -50, 250, 150)], dirs: null, pins: null, density: 0.4, len: 4, pull: 0.2, ul: 'none', stagger: '1/4', maxLen: 7, minLen: 0.1, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', overlap: true },
    ];
    const h = crypto.createHash('md5').update(JSON.stringify(run(FIX).seq.map(([x, y, c, j]) => [Math.round(x * 100), Math.round(y * 100), c, j]))).digest('hex').slice(0, 12);
    ok(h === OLD[t2], `決まった形（f2＝${t2}）は前の stitch.js と同じ（${h}）`);
  }
}

module.exports = { svgParts };
if (require.main === module) {
  if (process.argv[2]) {
    const W = 1200, H = 800, sc = 0.5, tx = (x) => (x + 450) * sc + 100, ty = (y) => (y + 300) * sc + 100;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}">`;
    svgParts.forEach((sp, k) => {
      const ox = (k % 2) * W, oy = Math.floor(k / 2) * H;
      s += `<g transform="translate(${ox},${oy})"><text x="20" y="40" font-size="30">${sp.type}</text>`;
      sp.rings.forEach((r) => { s += `<polygon points="${r.map((p) => tx(p[0]) + ',' + ty(p[1])).join(' ')}" fill="none" stroke="#ccc"/>`; });
      sp.p.top.forEach((r, i) => { s += `<polyline points="${r.map((p) => tx(p[0]) + ',' + ty(p[1])).join(' ')}" fill="none" stroke="hsl(${i * 70},70%,40%)" stroke-width="0.6"/>`; });
      s += '</g>';
    });
    fs.writeFileSync(process.argv[2], s + '</svg>');
  }
  console.log(fail ? `NG ${fail}件` : 'すべて OK');
  process.exit(fail ? 1 : 0);
}
