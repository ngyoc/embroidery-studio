// 見えている形のとおりに縫う（opts.hideUnder）の確認：あとから縫う面の下に隠れる所を、下の面が縫わないか
// 使い方: node tests/engine/overlap.js [出力SVGのパス]
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'sym', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, S = ES.stitch, M = ES.model;

let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
const MM = 10;
const rect = (x0, y0, x1, y1) => G.rectPath(x0, y0, x1, y1);
// 黒（下・60×40mm）と、その内側に重なる黄色（上・30×20mm）
const BLACK = () => [rect(-300, -200, 300, 200)];
const YEL = [-150, -100, 150, 100];
const mk = (kind, id, paths, props) => M.makeBlock(kind, { id, nm: id, paths, c: id === 'black' ? '900' : '214', density: 0.4, ...props });
const run = (blocks, opts) => { S.clearCache(); return S.compile(blocks, opts); };
const perOf = (r, id) => r.per.find((p) => p.id === id);
const needles = (p) => [].concat(...p.ul, ...p.top);
// 長方形 [x0,y0,x1,y1] をふちから d（0.1mm）だけ内側に縮めた範囲に入っている針
const inRect = (pts, R, d) => pts.filter(([x, y]) => x > R[0] + d && x < R[2] - d && y > R[1] + d && y < R[3] - d);
// 針が長方形のふちから内側へ、いちばん深く入っている量（0.1mm）。長方形の外の針は数えない
const depth = (pts, R) => pts.reduce((m, [x, y]) => (x > R[0] && x < R[2] && y > R[1] && y < R[3] ? Math.max(m, Math.min(x - R[0], R[2] - x, y - R[1], R[3] - y)) : m), 0);
// 点と針の線の距離のいちばん近いもの
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
const nearest = (p, runs) => { let d = Infinity; for (const r of runs) for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(p, r[i - 1], r[i])); return d; };
const TOL = 2;   // 0.2mm（引き補正で段の端が少し延びるぶん）
// 下の「決まった形」の縫い目を、この機能を入れる前の stitch.js で計算したハッシュ（座標は 0.01 単位に丸め）
// 2026-10-13：輪郭（contour）を島・穴ごとに縫い、周の継ぎ目をずらす修正で f2（輪郭）の縫い目が変わったので更新（前は 'aa6d14f2ec30'）。
//   f2 を輪郭以外にした形のハッシュが前の stitch.js と同じことは tests/engine/islands.js で確かめている
// 2026-11-12（v0.19.10）：下縫いから本縫いへの移動が形の中なら糸を切らずにつなぐようにしたので更新（前は 'd705dddb3f6b'）。ブロックごとの縫い目（per）は前と同じことを確かめた
const FIX_HASH = '57be5add2bbd';

// ---- 1. 長方形どうし：隠す・重ね代・針が減る ----
const base = () => [mk('fill', 'black', BLACK(), { ul: 'tatami' }), mk('fill', 'yellow', [rect(...YEL)])];
const off = run(base()), on = run(base(), { hideUnder: true });
const b0 = perOf(off, 'black'), b1 = perOf(on, 'black');
const inner = [YEL[0] + 5, YEL[1] + 5, YEL[2] - 5, YEL[3] - 5];   // 黄色の 0.5mm 内側
ok(inRect(needles(b0), inner, 0).length > 100, `隠さないときは黄色の下にも黒の針がある（${inRect(needles(b0), inner, 0).length}）`);
ok(inRect([].concat(...b1.top), inner, TOL).length === 0, `本縫いの針は黄色の 0.5mm 内側より中に落ちない（${inRect([].concat(...b1.top), inner, TOL).length}）`);
ok(b1.ul.length > 0 && inRect([].concat(...b1.ul), inner, TOL).length === 0, `下縫いの針も落ちない（下縫い ${b1.ul.length}本・中の針 ${inRect([].concat(...b1.ul), inner, TOL).length}）`);
ok(b1.count < b0.count - inRect(needles(b0), inner, 0).length * 0.4, `黒の針が減る（${b0.count}→${b1.count}。隠れる所にあった針 ${inRect(needles(b0), inner, 0).length}）`);
ok(perOf(on, 'yellow').count === perOf(off, 'yellow').count, '上の黄色は変わらない');
// 重ね代：黄色のふちから 0.5mm の帯（左右上下の真ん中あたり）は、黒の段が埋めている
{
  const probes = []; for (let t = -80; t <= 80; t += 4) probes.push([YEL[0] + 2.5, t], [YEL[2] - 2.5, t]); for (let t = -130; t <= 130; t += 4) probes.push([t, YEL[1] + 2.5], [t, YEL[3] - 2.5]);
  const far = probes.filter((p) => nearest(p, b1.top) > 0.4 * MM * 0.75).length;
  ok(far === 0, `重ね代（黄色のふちの 0.5mm 幅）に黒が残る（すき間 ${far}/${probes.length}）`);
}
// 黒だけの所はちゃんと縫われている（隠す所の外は変わらず埋まる）
{
  const probes = []; for (let x = -280; x <= 280; x += 20) for (let y = -180; y <= 180; y += 20) if (!(x > YEL[0] - 10 && x < YEL[2] + 10 && y > YEL[1] - 10 && y < YEL[3] + 10)) probes.push([x, y]);
  const far = probes.filter((p) => nearest(p, b1.top) > 0.4 * MM * 0.75).length;
  ok(far === 0, `黄色の外の黒は埋まっている（すき間 ${far}/${probes.length}）`);
}

// ---- 2. 重ね代の幅 underMargin ----
{
  const ds = [0, 0.5, 1.5].map((m) => depth(needles(perOf(run(base(), { hideUnder: true, underMargin: m }), 'black')), YEL));
  ok(ds[0] <= TOL, `underMargin 0：黒は黄色のふちまで（入り込み ${(ds[0] / MM).toFixed(2)}mm）`);
  ok(Math.abs(ds[1] - 5) <= TOL, `underMargin 0.5：0.5mm 重ねる（${(ds[1] / MM).toFixed(2)}mm）`);
  ok(Math.abs(ds[2] - 15) <= TOL, `underMargin 1.5：1.5mm 重ねる（${(ds[2] / MM).toFixed(2)}mm）`);
  const c0 = perOf(run(base(), { hideUnder: true, underMargin: 0 }), 'black').count, c2 = perOf(run(base(), { hideUnder: true, underMargin: 1.5 }), 'black').count;
  ok(c0 < c2, `重ね代が広いほど黒の針が多い（${c0} < ${c2}）`);
  // キャッシュ：同じブロックのまま幅だけ変えても縫い直される
  const bl = base(); S.clearCache();
  const k1 = depth(needles(perOf(S.compile(bl, { hideUnder: true, underMargin: 0 }), 'black')), YEL);
  const k2 = depth(needles(perOf(S.compile(bl, { hideUnder: true, underMargin: 1.5 }), 'black')), YEL);
  const k3 = perOf(S.compile(bl, {}), 'black').count;
  ok(k1 < k2 && k3 === b0.count, `設定を変えると縫い直される（キャッシュ）（${(k1 / MM).toFixed(2)}→${(k2 / MM).toFixed(2)}mm、オフで ${k3}）`);
  // 上の形を動かしても縫い直される
  bl[1].paths = [rect(0, -100, 280, 100)];
  const moved = needles(perOf(S.compile(bl, { hideUnder: true }), 'black'));
  ok(inRect(moved, [5, -95, 275, 95], TOL).length === 0 && inRect(moved, inner, TOL).length > 0, '上の形を動かすと、抜く所も動く');
}

// ---- 3. 隠す側にしないもの：線・柱 ----
for (const [kind, props] of [['line', { type: 'run' }], ['column', { width: 3 }]]) {
  const bl = [mk('fill', 'black', BLACK()), mk(kind, 'yellow', [rect(...YEL)], props)];
  const a = perOf(run(bl), 'black'), b = perOf(run(bl, { hideUnder: true }), 'black');
  ok(JSON.stringify(a.top) === JSON.stringify(b.top) && a.count === b.count, `上が ${kind} のときは抜かない（${a.count}／${b.count}）`);
}
// 走り縫いの文字も線なので隠す側にしない。塗りの文字は隠す側
{
  const tr = [mk('fill', 'black', BLACK()), mk('text', 'yellow', [rect(...YEL)], { type: 'run' })];
  ok(perOf(run(tr, { hideUnder: true }), 'black').count === perOf(run(tr), 'black').count, '走り縫いの文字は隠す側にしない');
  const tf = [mk('fill', 'black', BLACK()), mk('text', 'yellow', [rect(...YEL)], { type: 'tatami' })];
  ok(inRect(needles(perOf(run(tf, { hideUnder: true }), 'black')), inner, TOL).length === 0, '塗りの文字は隠す側になる');
}
// マニュアルパンチ：隠す側にも、隠される側にもなる
{
  const rails = (y0, y1) => [{ closed: false, nodes: [G.mkNode(-300, y0), G.mkNode(300, y0)] }, { closed: false, nodes: [G.mkNode(-300, y1), G.mkNode(300, y1)] }];
  const pu = [mk('punch', 'black', rails(-200, 200), { ul: 'center' }), mk('fill', 'yellow', [rect(...YEL)])];
  const a = perOf(run(pu), 'black'), b = perOf(run(pu, { hideUnder: true }), 'black');
  ok(inRect(needles(a), inner, 0).length > 0 && inRect(needles(b), inner, TOL).length === 0 && b.count < a.count, `下がマニュアルパンチでも抜ける（${a.count}→${b.count}）`);
  const pt = [mk('fill', 'black', BLACK()), mk('punch', 'yellow', rails(-100, 100))];
  const c = perOf(run(pt, { hideUnder: true }), 'black');
  ok(inRect(needles(c), [-295, -95, 295, 95], TOL).length === 0, '上がマニュアルパンチでも抜ける');
}

// ---- 4. 例外（sewUnder）と、オフのときに今までと1針も変わらないこと ----
{
  const bl = base(); bl[0].sewUnder = true;
  ok(JSON.stringify(run(bl, { hideUnder: true }).seq) === JSON.stringify(off.seq), 'b.sewUnder のブロックは下も全部縫う（オフと同じ）');
  ok(JSON.stringify(run(base(), { hideUnder: false }).seq) === JSON.stringify(off.seq), 'hideUnder: false はオフと同じ');
  // 今までの「下に隠れる所を縫わない」（b.overlap）は、hideUnder なしでも効く
  const ov = base(); ov[0].overlap = true;
  ok(inRect(needles(perOf(run(ov), 'black')), inner, TOL).length === 0, 'b.overlap のブロックは hideUnder なしでも抜く');
  // 鳥の見本：hideUnder なしと、全部 sewUnder の hideUnder は同じ
  const bird = run(M.sampleBird()), birdSU = run(M.sampleBird().map((b) => ({ ...b, sewUnder: true })), { hideUnder: true });
  ok(JSON.stringify(bird.seq) === JSON.stringify(birdSU.seq), '鳥の見本：全部 sewUnder なら hideUnder でも同じ');
  const birdOn = run(M.sampleBird(), { hideUnder: true });
  ok(birdOn.count < bird.count && birdOn.seq.every(([x, y]) => isFinite(x) && isFinite(y)), `鳥の見本：hideUnder で針が減る（${bird.count}→${birdOn.count}）`);
  // 決まった形（このテストの中だけで定義）の縫い目が、この機能を入れる前と同じ（ハッシュは入れる前の stitch.js で計算した値）
  const FIX = [
    { id: 'f1', nm: '', kind: 'fill', type: 'tatami', c: '900', vis: true, paths: [rect(-300, -200, 300, 200)], dirs: null, pins: null, density: 0.4, len: 4, pull: 0.2, ul: 'tatami', ulInset: 0.3, stagger: '1/4', maxLen: 7, minLen: 0.1, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', overlap: false },
    { id: 'f2', nm: '', kind: 'fill', type: 'contour', c: '214', vis: true, paths: [G.ellipsePath(0, 0, 150, 100)], dirs: null, pins: null, density: 0.5, len: 3, pull: 0.2, ul: 'edge', ulInset: 0.3, maxLen: 7, minLen: 0.1, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', overlap: false },
    { id: 'f3', nm: '', kind: 'fill', type: 'tatami', c: '007', vis: true, paths: [rect(100, -50, 250, 150)], dirs: null, pins: null, density: 0.4, len: 4, pull: 0.2, ul: 'none', stagger: '1/4', maxLen: 7, minLen: 0.1, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', overlap: true },
  ];
  const h = crypto.createHash('md5').update(JSON.stringify(run(FIX).seq.map(([x, y, c, j]) => [Math.round(x * 100), Math.round(y * 100), c, j]))).digest('hex').slice(0, 12);
  ok(h === FIX_HASH, `hideUnder なしは、この機能を入れる前と1針も変わらない（${h}）`);
}

// ---- 5. 段でない縫い方でも抜ける ----
for (const t of ['contour', 'spiral', 'radial', 'circles', 'stipple', 'cross', 'zigzagf', 'hatch', 'motif']) {
  const bl = () => [mk('fill', 'black', BLACK(), { type: t, ul: t === 'contour' ? 'edge' : 'auto' }), mk('fill', 'yellow', [rect(...YEL)])];
  const a = perOf(run(bl()), 'black'), b = perOf(run(bl(), { hideUnder: true }), 'black');
  const bad = inRect(needles(b), inner, TOL).length;
  ok(bad === 0 && b.count < a.count && b.count > 0, `${t.padEnd(8)}：抜ける（${a.count}→${b.count}針・中の針 ${bad}・本縫い ${b.top.length}本）`);
}
// 向き線2本以上（流線）でも抜ける
{
  const dirs = [[[-300, -150], [-100, -100], [100, -100], [300, -150]], [[-300, 150], [-100, 100], [100, 100], [300, 150]]];
  const bl = () => [mk('fill', 'black', BLACK(), { dirs }), mk('fill', 'yellow', [rect(...YEL)])];
  const a = perOf(run(bl()), 'black'), b = perOf(run(bl(), { hideUnder: true }), 'black');
  ok(inRect(needles(b), inner, TOL).length === 0 && b.count < a.count, `流線：抜ける（${a.count}→${b.count}）`);
}

// ---- 6. 対称 ----
const sV = { type: 'mirror', c: [0, 0], a: 90 };
{
  // 上の黄色（右側だけ）に縦ミラー：左の写しの下も抜ける
  const Y2 = [100, -80, 250, 80], Y2m = [-250, -80, -100, 80];
  const bl = [mk('fill', 'black', BLACK()), mk('fill', 'yellow', [rect(...Y2)], { sym: 'm' })];
  const r = run(bl, { hideUnder: true, syms: { m: sV } }), p = needles(perOf(r, 'black'));
  const sh = (R) => [R[0] + 5, R[1] + 5, R[2] - 5, R[3] - 5];
  ok(inRect(p, sh(Y2), TOL).length === 0 && inRect(p, sh(Y2m), TOL).length === 0, `上に対称：元の下も写しの下も抜ける（${inRect(p, sh(Y2), TOL).length}・${inRect(p, sh(Y2m), TOL).length}）`);
  // ES.sym が無い環境では元の形だけ（エラーにしない）
  const symSave = ES.sym; ES.sym = undefined;
  let r2 = null, err = null; try { r2 = run(bl, { hideUnder: true, syms: { m: sV } }); } catch (e) { err = e; } ES.sym = symSave;
  ok(!err && r2 && inRect(needles(perOf(r2, 'black')), sh(Y2), TOL).length === 0, 'ES.sym が無くても元の形の下は抜ける');
  // 下の黒（右側だけ）に縦ミラー、上の黄色は左（写しの側）だけ：写した縫い目も抜ける
  const bl3 = [mk('fill', 'black', [rect(50, -200, 300, 200)], { sym: 'm' }), mk('fill', 'yellow', [rect(...Y2m)])];
  const p3 = needles(perOf(run(bl3, { hideUnder: true, syms: { m: sV } }), 'black')), p3off = needles(perOf(run(bl3, { syms: { m: sV } }), 'black'));
  ok(inRect(p3off, sh(Y2m), 0).length > 0 && inRect(p3, sh(Y2m), TOL).length === 0, `下に対称：写した縫い目も抜ける（${inRect(p3off, sh(Y2m), 0).length}→${inRect(p3, sh(Y2m), TOL).length}）`);
}

// ---- 7. まるごと隠れる下の面 ----
{
  const bl = [mk('fill', 'black', [rect(-100, -60, 100, 60)], { ul: 'tatami' }), mk('fill', 'yellow', [rect(-200, -150, 200, 150)]), mk('fill', 'blue', [rect(250, -50, 300, 50)], { c: '007' })];
  let r = null, err = null; try { r = run(bl, { hideUnder: true }); } catch (e) { err = e; }
  ok(!err && r && perOf(r, 'black').count === 0 && perOf(r, 'yellow').count > 0 && perOf(r, 'blue').count > 0, `まるごと隠れる面はエラーにならず針 0（${err ? err.message : perOf(r, 'black').count}）`);
  ok(r && r.design.colors.length === 2, `空の面は色のまとまりを作らない（色 ${r && r.design.colors.length}）`);
  // 細い上の形を広い重ね代で縮めすぎても壊れない
  const thin = [mk('fill', 'black', BLACK()), mk('fill', 'yellow', [rect(-150, -5, 150, 5)])];
  let r3 = null; try { r3 = run(thin, { hideUnder: true, underMargin: 1.5 }); } catch (e) { err = e; }
  ok(!err && r3 && r3.seq.every(([x, y]) => isFinite(x) && isFinite(y)), '縮めると無くなる細い上の形でも壊れない');
}

// ---- 8. 見えている所の輪（下の形から隠す形を引いた形）が、点を打って数えた形と合う ----
{
  const R = (x0, y0, x1, y1) => S.ringsOf({ kind: 'fill', paths: [rect(x0, y0, x1, y1)] });
  const E = (cx, cy, rx, ry) => S.ringsOf({ kind: 'fill', paths: [G.ellipsePath(cx, cy, rx, ry)] });
  const cases = [
    ['中に四角', R(-300, -200, 300, 200), [R(-150, -100, 150, 100)]],
    ['はみ出す四角', R(-300, -200, 300, 200), [R(100, -100, 400, 100)]],
    ['辺がぴったり重なる', R(-300, -200, 300, 200), [R(-300, -100, 0, 100)]],
    ['外で接する', R(-300, -200, 300, 200), [R(300, -200, 500, 200)]],
    ['穴あきの上（ドーナツ）', R(-300, -200, 300, 200), [E(0, 0, 180, 180).concat(E(0, 0, 80, 80).map((r) => r.slice().reverse()))]],
    ['重なる2つ', R(-300, -200, 300, 200), [E(-50, 0, 120, 120), E(50, 0, 120, 120)]],
    ['穴あきの下', R(-300, -200, 300, 200).concat(E(0, 0, 100, 100)), [R(-50, -150, 250, 150)]],
    ['細い角の星', E(0, 0, 300, 300), [S.ringsOf({ kind: 'fill', paths: [G.starPath(0, 0, 280, 60, 7)] })]],
    ['縮めると裏返る角の星', E(0, 0, 300, 300), S.coverShapes({ id: 's', kind: 'fill', paths: [G.starPath(0, 0, 280, 40, 9)] }, null, 15).shapes],
    ['角で接するひし形', R(-300, -200, 300, 200), [[[[0, -200], [200, 0], [0, 200], [-200, 0]]]]],
  ];
  for (const [name, A, covers] of cases) {
    const vr = S.visibleOf(A, covers), bb = G.bboxOfRings(A), st = Math.max(bb.w, bb.h) / 120; let n = 0, mis = 0;
    for (let y = bb.y0 + st / 2; y < bb.y1; y += st) for (let x = bb.x0 + st / 2; x < bb.x1; x += st) {
      const p = [x, y], t = G.inside(p, A) && !covers.some((c) => G.inside(p, c)), v = vr.length ? G.inside(p, vr) : false; if (t) n++; if (t !== v) mis++;
    }
    ok(mis <= n * 0.001, `見えている所の輪：${name}（輪 ${vr.length}・ずれ ${mis}/${n}）`);
  }
}

// ---- 9. 円の上に、円に沿って並べた文字（輪がたくさんある隠す形）----
// 文字の形は Node では作れないので、文字に似た輪で代用：縦棒（I）と、穴のある楕円（O）を円の上の弧に交互に並べる
{
  const toPath = (pts) => ({ closed: true, nodes: pts.map(([x, y]) => G.mkNode(x, y)) });
  const ell = (rx, ry, n = 48) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * 2 * Math.PI) * rx, Math.sin(i / n * 2 * Math.PI) * ry]);
  // w＝線の太さ（0.1mm）、h＝文字の高さ。弧の半径 R0 の上に n 文字
  const letters = (w, h, R0, n) => {
    const paths = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.22,   // 文字どうしは重ならない間隔
      c = [Math.cos(a) * R0, Math.sin(a) * R0], rot = a + Math.PI / 2, cs = Math.cos(rot), sn = Math.sin(rot);
      const place = (pts) => pts.map(([x, y]) => [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs]);
      if (i % 2) paths.push(toPath(place([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]])));
      else { const rx = h * 0.35, ry = h / 2; paths.push(toPath(place(ell(rx, ry))), toPath(place(ell(rx - w, ry - w).reverse()))); }
    }
    return paths;
  };
  const circle = () => mk('fill', 'black', [G.ellipsePath(0, 0, 400, 400)]);
  const text = (w, h) => mk('text', 'yellow', letters(w, h, 330, 9), { type: 'satin' });
  // 4層以上の広さ（mm²）：画面の書き出しチェック（craft.js の denseArea）と同じ数え方
  const denseArea = (R, cell = 5) => {
    const bb = G.bboxOf(R.seq), x0 = bb.x0 - cell * 2, y0 = bb.y0 - cell * 2, W = Math.ceil((bb.w + cell * 4) / cell), H = Math.ceil((bb.h + cell * 4) / cell), g = new Float32Array(W * H);
    for (const c of R.design.colors) for (const r of c.runs) for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i], L = G.dist(a, b); if (!L) continue; const n = Math.max(1, Math.ceil(L / (cell / 2)));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = Math.floor((a[0] + (b[0] - a[0]) * t - x0) / cell), y = Math.floor((a[1] + (b[1] - a[1]) * t - y0) / cell); if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] += L / n; }
    }
    let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) { t += g[Y * W + X]; m++; } } if (t / m * 0.4 * MM / (cell * cell) >= 3.4) n++; }
    return n * (cell / MM) ** 2;
  };
  const len = (p) => p.ul.concat(p.top).reduce((s, r) => { for (let i = 1; i < r.length; i++) s += G.dist(r[i - 1], r[i]); return s; }, 0);
  // 細い文字（線の太さ 1mm・高さ 6mm）：0.5mm ずつ重ねると隠れる所は残らない。円はオフと同じに縫う（針も層も増えない）
  {
    const bl = [circle(), text(10, 60)], a = run(bl), b = run(bl, { hideUnder: true, underMargin: 0.5 });
    ok(perOf(b, 'black').count === perOf(a, 'black').count && JSON.stringify(b.seq) === JSON.stringify(a.seq), `細い文字：円の針はオフと同じ（${perOf(a, 'black').count}→${perOf(b, 'black').count}）`);
    ok(denseArea(b) <= denseArea(a), `細い文字：4層以上の所が増えない（${denseArea(a).toFixed(1)}→${denseArea(b).toFixed(1)}mm²）`);
    // 重ね代 0 でも、幅 1mm の細い所は切らない（切ると段が細切れになって針が増えるだけ）
    const c = run(bl, { hideUnder: true, underMargin: 0 });
    ok(perOf(c, 'black').count === perOf(a, 'black').count, `細い文字・重ね代 0：細い所は切らない（${perOf(c, 'black').count}）`);
    // 縮めた形がねじれていない（隠す形の輪どうし・自分自身と交差しない）
    const sh = S.coverShapes({ id: 't', kind: 'text', paths: letters(25, 80, 330, 9) }, null, 5).shapes, rs = [].concat(...sh);
    let x = 0; const E = G.edgesOf(rs);
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const e = E[i], f = E[j]; if (e.b === f.a || f.b === e.a || e.a === f.a || e.b === f.b) continue;
      const den = (e.b[0] - e.a[0]) * (f.b[1] - f.a[1]) - (e.b[1] - e.a[1]) * (f.b[0] - f.a[0]); if (Math.abs(den) < 1e-12) continue;
      const u = ((f.a[0] - e.a[0]) * (f.b[1] - f.a[1]) - (f.a[1] - e.a[1]) * (f.b[0] - f.a[0])) / den, v = ((f.a[0] - e.a[0]) * (e.b[1] - e.a[1]) - (f.a[1] - e.a[1]) * (e.b[0] - e.a[0])) / den;
      if (u > 1e-6 && u < 1 - 1e-6 && v > 1e-6 && v < 1 - 1e-6) x++; }
    ok(sh.length === 1 && rs.length >= 9 && x === 0, `線の太さ 2.5mm の文字を 0.5mm 縮めた形：ねじれなし（輪 ${rs.length}・交差 ${x}）`);
  }
  // すき間を空ける（underMargin が負）：細い文字のまわりも同じ幅で空ける（細い所を外す扱いは重ねるときだけ）
  {
    const lt = letters(10, 60, 330, 9), bl = [circle(), mk('text', 'yellow', lt, { type: 'satin' })], b = run(bl, { hideUnder: true, underMargin: -1 });
    const rs = S.ringsOf({ kind: 'fill', paths: lt }), E = G.edgesOf(rs);
    const dTo = (p) => (G.inside(p, rs) ? 0 : Math.min(...E.map((e) => segDist(p, e.a, e.b))));
    const near = needles(perOf(b, 'black')).filter((p) => dTo(p) < 10 - TOL).length;
    ok(near === 0 && perOf(b, 'black').count > 1000, `細い文字・すき間 1mm：文字のまわり 1mm に円の針がない（${near}・円 ${perOf(b, 'black').count}針）`);
  }
  // 太い文字（線の太さ 2.5mm・高さ 8mm）：文字の下を抜く。針は増えすぎず、糸の長さは減り、移動の縫い目もふえすぎない
  {
    const bl = [circle(), text(25, 80)], a = run(bl), b = run(bl, { hideUnder: true, underMargin: 0.5 });
    const pa = perOf(a, 'black'), pb = perOf(b, 'black');
    // 文字の 0.5mm 内側に落ちた円の針（引き補正のぶん TOL だけ許す。文字の形を 0.5mm＋TOL 縮めた形の中）
    const deep = S.coverShapes({ id: 't2', kind: 'text', paths: letters(25, 80, 330, 9) }, null, 5 + TOL).shapes, bad = needles(pb).filter((p) => deep.some((c) => G.inside(p, c))).length;
    ok(deep.length && bad === 0, `太い文字：文字の下に円の針がない（${bad}）`);
    ok(pb.count <= pa.count * 1.08 && len(pb) < len(pa), `太い文字：針は増えすぎず（${pa.count}→${pb.count}）、糸は減る（${(len(pa) / MM).toFixed(0)}→${(len(pb) / MM).toFixed(0)}mm）`);
    // v0.27：縫い終わった所の上を 2mm を超えて通るつなぎは糸を切る（上に糸が乗って線に見えるため。ユーザーの決定 2026-11-18「見た目を取る」）。
    // 区切りを同じ向きに縫う並べ方も合わせて、文字の穴が多いこの面では糸切りが 22→30 に増えた。上限を +9 から +14 に
    ok(b.trims <= a.trims + 14, `太い文字：糸切りが増えすぎない（${a.trims}→${b.trims}）`);
    ok(denseArea(b) <= denseArea(a), `太い文字：4層以上の所が増えない（${denseArea(a).toFixed(1)}→${denseArea(b).toFixed(1)}mm²）`);
  }
}

// ---- 10. すき間を空ける（underMargin が負）：上の形を広げた所は縫わない ----
{
  // 長方形（黄色）のふちからの距離（中は 0）
  const dRect = (p, R) => { const dx = Math.max(R[0] - p[0], 0, p[0] - R[2]), dy = Math.max(R[1] - p[1], 0, p[1] - R[3]); return Math.hypot(dx, dy); };
  // 針の線の上の点（0.2mm ごと）
  const along = (runs) => { const out = []; for (const r of runs) for (let i = 1; i < r.length; i++) { const n = Math.max(1, Math.ceil(G.dist(r[i - 1], r[i]) / 2)); for (let k = 0; k <= n; k++) out.push(G.lerp(r[i - 1], r[i], k / n)); } return out; };
  const CHORD = 5;   // 0.5mm
  for (const m of [-0.5, -1, -3]) {
    const g = -m * MM, p = perOf(run(base(), { hideUnder: true, underMargin: m }), 'black'), runs = p.ul.concat(p.top);
    const minD = Math.min(...needles(p).map((q) => dRect(q, YEL))), minL = Math.min(...along(runs).map((q) => dRect(q, YEL)));
    // 糸（針と針の間の線）は、段の折り返しが丸い角を弦で結ぶぶん（CHORD）だけ近づいてよい
    ok(minD >= g - TOL && minL >= g - CHORD, `すき間 ${-m}mm：黄色のまわり ${-m}mm に黒の針も糸もない（いちばん近い針 ${(minD / MM).toFixed(2)}mm・糸 ${(minL / MM).toFixed(2)}mm）`);
    // 均一：黄色のふちの上の点から、いちばん近い黒の縫い目までが、どこでもほぼ同じ（すき間の幅＋段の間隔ほど）
    const probes = []; for (let t = -90; t <= 90; t += 6) probes.push([YEL[0], t], [YEL[2], t]); for (let t = -140; t <= 140; t += 6) probes.push([t, YEL[1]], [t, YEL[3]]);
    probes.push([YEL[0], YEL[1]], [YEL[2], YEL[1]], [YEL[0], YEL[3]], [YEL[2], YEL[3]]);   // 角も
    const ds = probes.map((q) => nearest(q, p.top)), lo = Math.min(...ds), hi = Math.max(...ds);
    ok(lo >= g - CHORD && hi <= g + 0.4 * MM * 1.5, `すき間 ${-m}mm：すき間の幅が均一（${(lo / MM).toFixed(2)}〜${(hi / MM).toFixed(2)}mm）`);
    // 黄色から離れた所は今までどおり埋まっている
    const fp = []; for (let x = -280; x <= 280; x += 20) for (let y = -180; y <= 180; y += 20) if (dRect([x, y], YEL) > g + 10) fp.push([x, y]);
    ok(fp.filter((q) => nearest(q, p.top) > 0.4 * MM * 0.75).length === 0, `すき間 ${-m}mm：すき間の外の黒は埋まっている`);
  }
  // 広げた形どうしが重なる（近い2つの四角）：つながって1つの形になり、間の細い所も空く
  {
    const two = mk('fill', 'yellow', [rect(-150, -100, -10, 100), rect(10, -100, 150, 100)]);
    const sh = S.coverShapes(two, null, -15).shapes;
    const p = perOf(run([mk('fill', 'black', BLACK()), two], { hideUnder: true, underMargin: -1.5 }), 'black');
    const bad = needles(p).filter((q) => Math.min(dRect(q, [-150, -100, -10, 100]), dRect(q, [10, -100, 150, 100])) < 15 - TOL).length;
    ok(sh.length === 1 && sh[0].length === 1 && bad === 0, `広げて重なる2つの形：1つの輪になり（${sh[0] && sh[0].length}）、まわり 1.5mm に針がない（${bad}）`);
  }
  // へこんだ形（コの字）を広げても、ねじれない（輪どうし・自分と交差しない）
  {
    const U = { id: 'u', kind: 'fill', paths: [{ closed: true, nodes: [[-150, -100], [150, -100], [150, 100], [-150, 100], [-150, 60], [100, 60], [100, -60], [-150, -60]].map(([x, y]) => G.mkNode(x, y)) }] };
    const rs = [].concat(...S.coverShapes(U, null, -25).shapes), E = G.edgesOf(rs); let x = 0;
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const e = E[i], f = E[j]; if (e.b === f.a || f.b === e.a || e.a === f.a || e.b === f.b) continue;
      const den = (e.b[0] - e.a[0]) * (f.b[1] - f.a[1]) - (e.b[1] - e.a[1]) * (f.b[0] - f.a[0]); if (Math.abs(den) < 1e-12) continue;
      const u = ((f.a[0] - e.a[0]) * (f.b[1] - f.a[1]) - (f.a[1] - e.a[1]) * (f.b[0] - f.a[0])) / den, v = ((f.a[0] - e.a[0]) * (e.b[1] - e.a[1]) - (f.a[1] - e.a[1]) * (e.b[0] - e.a[0])) / den;
      if (u > 1e-6 && u < 1 - 1e-6 && v > 1e-6 && v < 1 - 1e-6) x++; }
    // コの字のすき間（幅 12mm）は 2.5mm ずつ広げても残る。外の大きさは 2.5mm ずつ大きい
    const bb = G.bboxOfRings(rs), A = rs.reduce((a, r) => a + Math.abs(G.ringArea(r)), 0);
    ok(x === 0 && rs.length === 1 && Math.abs(bb.x0 + 175) < 1 && Math.abs(bb.y1 - 125) < 1, `へこんだ形を広げてもねじれない（輪 ${rs.length}・交差 ${x}・左 ${(bb.x0 / MM).toFixed(1)}mm）`);
  }
  // 下の面がまるごと消えるほど広げても、エラーにならない
  {
    const bl = [mk('fill', 'black', [rect(160, -50, 200, 50)], { ul: 'tatami' }), mk('fill', 'yellow', [rect(-150, -100, 150, 100)])];
    let r = null, err = null; try { r = run(bl, { hideUnder: true, underMargin: -6 }); } catch (e) { err = e; }
    ok(!err && r && perOf(r, 'black').count === 0 && perOf(r, 'yellow').count > 0, `広げた形にまるごと入る下の面は針 0（${err ? err.message : perOf(r, 'black').count}）`);
  }
  // 負の値でもキャッシュは幅ごとに分かれる
  { const bl = base(); S.clearCache(); const a = perOf(S.compile(bl, { hideUnder: true, underMargin: -1 }), 'black').count, b = perOf(S.compile(bl, { hideUnder: true, underMargin: -3 }), 'black').count, c = perOf(S.compile(bl, { hideUnder: true, underMargin: 0.5 }), 'black').count;
    ok(b < a && a < c, `すき間が広いほど黒の針が少ない（-3mm ${b} < -1mm ${a} < +0.5mm ${c}）`); }
}

// 共通：最長の針・NaN
{
  const r = run(base(), { hideUnder: true }); let maxSt = 0;
  r.design.colors.forEach((c) => c.runs.forEach((rn) => { for (let i = 1; i < rn.length; i++) maxSt = Math.max(maxSt, G.dist(rn[i - 1], rn[i])); }));
  ok(maxSt <= 70.01 && r.seq.every(([x, y]) => isFinite(x) && isFinite(y)), `最長の針 ${(maxSt / MM).toFixed(2)}mm・NaN なし`);
  console.log(`長方形：黒 ${b0.count}→${b1.count}針・糸切り ${off.trims}→${r.trims}`);
}

// SVG のプレビュー（黒の縫い目と黄色の形）
const out = process.argv[2];
if (out) {
  const r = run(base(), { hideUnder: true }), p = perOf(r, 'black');
  const pl = (rn, col, w) => `<polyline fill="none" stroke="${col}" stroke-width="${w}" points="${rn.map((q) => q.join(',')).join(' ')}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-320 -220 640 440" width="1280" height="880"><rect x="-320" y="-220" width="640" height="440" fill="#fff"/>`
    + `<rect x="${YEL[0]}" y="${YEL[1]}" width="${YEL[2] - YEL[0]}" height="${YEL[3] - YEL[1]}" fill="#ffe680"/>`
    + p.ul.map((rn) => pl(rn, '#c33', 0.6)).join('') + p.top.map((rn) => pl(rn, '#000', 0.4)).join('') + '</svg>';
  fs.writeFileSync(out, svg); console.log('SVG:', out);
}
// 親の追加：上がまばらな塗り（模様・蛇行・クロス・あみ目）のときは、下を抜かない（穴から布が見えないように）
{
  const lo = ES.model.makeBlock('fill', { id: 'loS', paths: [{ closed: true, nodes: [[-300, -300], [300, -300], [300, 300], [-300, 300]].map(([x, y]) => G.mkNode(x, y)) }] });
  for (const t of ['motif', 'stipple', 'cross', 'hatch']) {
    const hi = ES.model.makeBlock('fill', { id: 'hiS', type: t, density: 2, paths: [{ closed: true, nodes: [[-100, -100], [100, -100], [100, 100], [-100, 100]].map(([x, y]) => G.mkNode(x, y)) }] });
    ES.stitch.clearCache(); const a = ES.stitch.compile([lo, hi], {}).per[0].count; ES.stitch.clearCache(); const b2 = ES.stitch.compile([lo, hi], { hideUnder: true }).per[0].count;
    ok(a === b2, `上が「${t}」なら下は抜かない（${a} = ${b2}）`);
  }
}
console.log(fail ? `NG ${fail}件` : 'すべて OK');
process.exit(fail ? 1 : 0);
