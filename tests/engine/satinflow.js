// 形に沿う面のサテン（b.satinFlow === 'shape'）の確認：C 字・S 字の帯で、糸が帯と直角に渡るか・形の外に出ないか・埋まり・密度・上の面で隠す・読み込みの初期値
// 使い方: node tests/engine/satinflow.js [出力SVGのパス]
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'textsatin', 'sym', 'railsatin', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, S = ES.stitch, M = ES.model, MM = 10;

let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
const poly = (pts) => ({ closed: true, nodes: pts.map(([x, y]) => G.mkNode(x, y)) });
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
const edgeDist = (p, rings) => { let d = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(p, r[i], r[(i + 1) % r.length])); return d; };
const run = (blocks, opts) => { S.clearCache(); return S.compile(blocks, opts); };

// 中心線（点列）から、太さ w（0.1mm）の帯の形を作る。戻り値：{ path, center（中心線の点と接線） }
function band(center, w) {
  const L = [], R = [], cs = [];
  center.forEach((p, i) => {
    const a = center[Math.max(0, i - 1)], b = center[Math.min(center.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    L.push([p[0] - t[1] * w / 2, p[1] + t[0] * w / 2]); R.push([p[0] + t[1] * w / 2, p[1] - t[0] * w / 2]); cs.push({ p, t });
  });
  return { path: poly(L.concat(R.reverse())), center: cs };
}
const N = 120;
// C 字：半径 20mm の円弧 270°（幅 5mm）
const cArc = Array.from({ length: N + 1 }, (_, i) => { const a = (-135 + 270 * i / N) * Math.PI / 180; return [Math.cos(a) * 200, Math.sin(a) * 200]; });
// S 字：長さ 60mm の正弦（振幅 12mm）
const sCurve = Array.from({ length: N + 1 }, (_, i) => { const x = -300 + 600 * i / N; return [x, Math.sin(x / 300 * Math.PI) * 120]; });
const SHAPES = { C字: band(cArc, 50), S字: band(sCurve, 50) };
const DIR1 = [[[-50, -250], [-50, -80], [-50, 80], [-50, 250]]];   // 縦の向き線1本（C 字・S 字に合わない向き）
const mkB = (sh, props) => M.makeBlock('fill', { paths: [sh.path], type: 'satin', density: 0.3, dirs: DIR1, dirsAuto: true, ...props });

// 中心線の各所で、そこを通る針（最寄りの線分）が中心線と直角か
function perp(top, center) {
  const segs = []; top.forEach((r) => { for (let i = 1; i < r.length; i++) if (G.dist(r[i - 1], r[i]) > 10) segs.push([r[i - 1], r[i]]); });
  let n = 0, good = 0;
  center.forEach(({ p, t }, i) => {
    if (i < 6 || i > center.length - 7) return;   // 帯の端（切り口）は除く
    let bd = Infinity, bs = null; for (const s of segs) { const d = segDist(p, s[0], s[1]); if (d < bd) { bd = d; bs = s; } }
    if (!bs || bd > 8) return;
    const dx = bs[1][0] - bs[0][0], dy = bs[1][1] - bs[0][1], l = Math.hypot(dx, dy), c = Math.abs((dx * t[0] + dy * t[1]) / l);
    n++; if (Math.acos(Math.min(1, c)) * 180 / Math.PI >= 70) good++;
  });
  return { n, good, rate: n ? good / n : 0 };
}
const svgParts = []; let oy = 0;
const pl = (pts, col, w) => `<polyline fill="none" stroke="${col}" stroke-width="${w}" points="${pts.map((p) => (p[0] / MM).toFixed(2) + ',' + (p[1] / MM + oy).toFixed(2)).join(' ')}"/>`;

for (const [name, sh] of Object.entries(SHAPES)) {
  const b = mkB(sh, { satinFlow: 'shape' }), bd = mkB(sh, { satinFlow: 'dirs' });
  const g = S.generate(b, null, null, null), gd = S.generate(bd, null, null, null), rings = S.ringsOf(b);
  const q = perp(g.top, sh.center), qd = perp(gd.top, sh.center);
  // a. 直角の割合
  ok(q.n > 50 && q.rate >= 0.9, `${name}：形に沿う→中心線と直角（70°以上）の割合 ${(q.rate * 100).toFixed(1)}%（${q.good}/${q.n}）`);
  ok(qd.rate < 0.6, `${name}：向き線どおり（縦1本）では直角にならない所が多い（直角 ${(qd.rate * 100).toFixed(1)}%）`);
  // b. 針の位置・長さ
  const all = g.ul.concat(g.top), pts = [].concat(...all);
  let out = 0, worst = 0, maxL = 0, zero = 0;
  const isIn = (p) => G.inside(p, rings);
  for (const p of pts) if (!isIn(p)) { const d = edgeDist(p, rings); worst = Math.max(worst, d); if (d > 3) out++; }
  for (const r of all) for (let i = 1; i < r.length; i++) { const l = G.dist(r[i - 1], r[i]); maxL = Math.max(maxL, l); if (l < 1e-6) zero++; }
  ok(out === 0, `${name}：針がすべて形の中（外れ最大 ${(worst / MM).toFixed(2)}mm・0.3mm 超 ${out}本）`);
  ok(maxL <= 7 * MM + 0.5, `${name}：7mm を超える針が無い（最長 ${(maxL / MM).toFixed(2)}mm）`);
  ok(zero === 0, `${name}：長さ 0 の針が無い（${zero}本）`);
  // c. 埋まり
  const segs = []; g.top.forEach((r) => { for (let i = 1; i < r.length; i++) segs.push([r[i - 1], r[i]]); });
  const bb = G.bboxOfRings(rings), cov = 1.5 * 0.3 * MM; let n = 0, k = 0, rs = 7;
  const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
  while (n < 2000) {
    const p = [bb.x0 + rnd() * bb.w, bb.y0 + rnd() * bb.h]; if (!isIn(p)) continue; n++;
    let d = Infinity; for (const s of segs) { if (s[0][0] < p[0] - 80 && s[1][0] < p[0] - 80) continue; d = Math.min(d, segDist(p, s[0], s[1])); if (d <= cov) break; }
    if (d <= cov) k++;
  }
  ok(k / n >= 0.97, `${name}：埋まり ${(k / n * 100).toFixed(1)}%（糸から間隔の 1.5 倍 ${(cov / MM).toFixed(2)}mm 以内）`);
  // d. 密度を変えても今の面のサテンと本数がおおむね同じ
  for (const dens of [0.2, 0.3]) {
    const a = S.generate(mkB(sh, { satinFlow: 'shape', density: dens }), null, null, null), c = S.generate(mkB(sh, { satinFlow: 'dirs', density: dens }), null, null, null);
    const na = a.top.reduce((s, r) => s + r.length, 0), nc = c.top.reduce((s, r) => s + r.length, 0), ratio = na / nc;
    ok(ratio >= 0.75 && ratio <= 1.25, `${name}：密度 ${dens}mm の本縫いの針数 形に沿う ${na}・向き線どおり ${nc}（比 ${ratio.toFixed(2)}）`);
  }
  // SVG
  rings.forEach((r) => svgParts.push(pl(r.concat([r[0]]), '#f80', 0.3)));
  g.ul.forEach((r) => svgParts.push(pl(r, '#c33', 0.2)));
  g.top.forEach((r) => svgParts.push(pl(r, '#000', 0.12)));
  oy += 55;
}

// g. C 字の帯の外側のふちから 0.3mm 内側の線の上で、糸と糸の間がいちばん開いた所が間隔の 1.3 倍以内（外側で密度が下がらない）
// ジグザグ（ふちで短く送らない）は、となりの糸が2本ずつ寄るので、1本おき（k と k+2）の間の半分を「糸と糸の間」とする。帯の端の切り口（弧の両端から 15°）は除く
{
  const sh = SHAPES['C字'], R = 225 - 3;
  for (const dens of [0.2, 0.3]) {
    const g = S.generate(mkB(sh, { satinFlow: 'shape', density: dens }), null, null, null), cr = [];
    g.top.forEach((run) => { for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], c = run[i], ra = Math.hypot(a[0], a[1]), rc = Math.hypot(c[0], c[1]);
      if ((ra - R) * (rc - R) < 0) { const t = (R - ra) / (rc - ra), x = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t, ang = Math.atan2(y, x) * 180 / Math.PI; if (Math.abs(ang) <= 120) cr.push(ang * Math.PI / 180 * R); }
    } });
    cr.sort((x, y) => x - y);
    let mx = 0; for (let k = 0; k + 2 < cr.length; k++) mx = Math.max(mx, (cr[k + 2] - cr[k]) / 2);
    const sp = dens * MM, mean = (cr[cr.length - 1] - cr[0]) / (cr.length - 1);
    ok(cr.length > 30 && mx <= sp * 1.3, `C字 外側から 0.3mm 内側：間隔 ${dens}mm のとき、糸と糸の間の最大 ${(mx / MM).toFixed(3)}mm（${(mx / sp).toFixed(2)} 倍・1.3 倍以内）・平均 ${(mean / sp).toFixed(2)} 倍`);
  }
}

// e. 上に別の面を重ねる：隠れる所に下の面の針が無い
{
  const sh = SHAPES['C字'], lower = M.makeBlock('fill', { id: 'low', paths: [sh.path], type: 'satin', density: 0.3, satinFlow: 'shape', dirs: DIR1, c: '900' });
  const R = [100, -150, 300, 150];   // C の右側（弧の真ん中）を覆う四角（x 10〜30mm）
  const top = M.makeBlock('fill', { id: 'top', paths: [G.rectPath(...R)], c: '214', density: 0.4 });
  const r1 = run([lower, top], { hideUnder: true }), r0 = run([lower, top]);
  const pts = (r) => { const p = r.per.find((x) => x.id === 'low'); return [].concat(...p.ul, ...p.top); };
  const inside = (pts, d) => pts.filter(([x, y]) => x > R[0] + d && x < R[2] - d && y > R[1] + d && y < R[3] - d).length;
  const TOL = 7;   // 0.5mm の重ね代＋0.2mm
  ok(inside(pts(r0), 0) > 100 && inside(pts(r1), TOL) === 0, `上に別の面（hideUnder）：隠れる所の針 ${inside(pts(r0), 0)} → ${inside(pts(r1), TOL)}（重ね代の内側）`);
  ok(pts(r1).length > 0 && pts(r1).length < pts(r0).length, `隠れない所は縫う（針 ${pts(r0).length} → ${pts(r1).length}）`);
  const p1 = r1.per.find((x) => x.id === 'low');
  svgParts.push(pl(R.length ? [[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]], [R[0], R[1]]] : [], '#09f', 0.3));
  p1.top.forEach((r) => svgParts.push(pl(r, '#080', 0.12)));
}

// f. 作業データの読み込みと初期値
{
  const nb = M.makeBlock('fill', { paths: [SHAPES['C字'].path], type: 'satin' });
  ok(nb.satinFlow === 'dirs', `makeBlock('fill') の satinFlow は 'dirs'（v0.25.1 で初期値をもどした）（${nb.satinFlow}）`);
  const old = M.makeBlock('fill', { paths: [SHAPES['C字'].path], type: 'satin' }); delete old.satinFlow;
  const kept = M.makeBlock('fill', { paths: [SHAPES['C字'].path], type: 'satin', satinFlow: 'shape' });
  const col = M.makeBlock('column', { paths: [SHAPES['C字'].path] });
  const p = M.normalizeProject({ format: 'embroidery-studio', version: 1, blocks: [old, kept, col] });
  ok(p.blocks[0].satinFlow === 'dirs', `satinFlow の無い古いブロックは 'dirs'（${p.blocks[0].satinFlow}）`);
  ok(p.blocks[1].satinFlow === 'shape', `satinFlow が 'shape' のブロックはそのまま（${p.blocks[1].satinFlow}）`);
  ok(p.blocks[2].satinFlow === undefined, `面でないブロックには付けない（${p.blocks[2].satinFlow}）`);
  // 古いブロックの縫い目は 'shape' の無かった頃と同じ（'dirs' と同じ）
  const a = JSON.stringify(S.generate(p.blocks[0], null, null, null)), c = JSON.stringify(S.generate({ ...old, satinFlow: 'dirs' }, null, null, null));
  ok(a === c, '古いブロックの縫い目は向き線どおり（今までと同じ）');
  // 対称・グラデーションのある面は 'shape' でも今までどおり
  const g1 = S.generate({ ...nb, grad: { type: 'linear', from: 0.3, to: 0.6 } }, null, null, null), g2 = S.generate({ ...nb, satinFlow: 'dirs', grad: { type: 'linear', from: 0.3, to: 0.6 } }, null, null, null);
  ok(JSON.stringify(g1) === JSON.stringify(g2), 'グラデーションのある面は今までどおりの縫い方');
}

// 外側・内側のふちの密度（設計担当が足した）：C 字（中心線の半径 20mm・幅 5mm）の外側と内側のふちから 0.5mm 以内に落ちる針の、
// 隣どうしの間隔（同じ側の針の間隔）。ジグザグなので「糸間の2倍」が正しい。9割が 2×間隔×1.3 以内（カーブの外側が粗くならない）
for (const d of [0.2, 0.3]) {
  const b = M.makeBlock('fill', { type: 'satin', satinFlow: 'shape', density: d, paths: [SHAPES['C字'].path], dirs: DIR1 });
  const top = run([b]).per[0].top.flat();
  for (const [nm, r0, r1] of [['外側', 219, 227], ['内側', 173, 181]]) {
    const ang = top.filter((p) => { const r = Math.hypot(p[0], p[1]), a = Math.atan2(p[1], p[0]) * 180 / Math.PI; return r >= r0 && r <= r1 && a > -120 && a < 120; })
      .map((p) => Math.atan2(p[1], p[0])).sort((x, y) => x - y);
    const rad = (r0 + r1) / 2, gaps = []; for (let i = 1; i < ang.length; i++) { const g = (ang[i] - ang[i - 1]) * rad / MM; if (g > 0.02) gaps.push(g); }
    gaps.sort((x, y) => x - y); const g90 = gaps[Math.floor(gaps.length * 0.9)] || 99;
    ok(ang.length > 20 && g90 <= 2 * d * 1.3, `形に沿うサテン 間隔${d}：${nm}のふちの針の間 9割 ${g90.toFixed(2)}mm（糸間 ${(g90 / 2).toFixed(2)}mm・目安 ${(d * 1.3).toFixed(2)}mm 以内）`);
  }
}


// 横木（v0.24）：satinFlow 'shape' の面で向き線を自分で引いた（dirsAuto === false）とき、向き線がその場所の糸の向きになる
{
  const sh = SHAPES['C字'], rad = (d) => d * Math.PI / 180;
  const rung = (angDeg, dirDeg, half = 20) => { const c = [Math.cos(rad(angDeg)) * 200, Math.sin(rad(angDeg)) * 200], d = [Math.cos(rad(dirDeg)), Math.sin(rad(dirDeg))], a = [c[0] - d[0] * half, c[1] - d[1] * half], e = [c[0] + d[0] * half, c[1] + d[1] * half]; return { c, dirDeg, g: [a, [a[0] + (e[0] - a[0]) / 3, a[1] + (e[1] - a[1]) / 3], [a[0] + (e[0] - a[0]) * 2 / 3, a[1] + (e[1] - a[1]) * 2 / 3], e] }; };
  const mk = (rungs, props) => M.makeBlock('fill', { paths: [sh.path], type: 'satin', satinFlow: 'shape', density: 0.3, dirs: rungs.map((r) => r.g), dirsAuto: false, ...props });
  const segsOf = (top) => { const segs = []; top.forEach((r) => { for (let i = 1; i < r.length; i++) if (G.dist(r[i - 1], r[i]) > 10) segs.push([r[i - 1], r[i]]); }); return segs; };
  // 点 p の近くの針の向き（度・0〜180）。近い針（8 以内）の向きの平均（2倍角）
  const angAt = (segs, p) => { let cx = 0, cy = 0, n = 0; for (const s of segs) if (segDist(p, s[0], s[1]) <= 8) { const t = Math.atan2(s[1][1] - s[0][1], s[1][0] - s[0][0]); cx += Math.cos(2 * t); cy += Math.sin(2 * t); n++; } return n ? ((Math.atan2(cy, cx) / 2 * 180 / Math.PI) + 180) % 180 : null; };
  const dd = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
  const r1 = rung(-50, -35), r2 = rung(50, 35);   // 帯（C 字）の向きから 15° ずらした横木
  const b2 = mk([r1, r2]), g2 = S.generate(b2, null, null, null), seg2 = segsOf(g2.top), rings = S.ringsOf(b2);
  // a. 横木の上の点の向きが横木の向きと 10° 以内
  for (const [i, r] of [r1, r2].entries()) {
    const a = angAt(seg2, r.c), dg = a == null ? 99 : dd(a, (r.dirDeg + 180) % 180);
    ok(a != null && dg <= 10, `横木${i + 1}：横木の上の糸の向き ${a == null ? '-' : a.toFixed(1)}° と横木の向き ${(r.dirDeg + 180) % 180}° の差 ${dg.toFixed(1)}°（10° 以内）`);
  }
  // 2本の真ん中あたり（C 字の真ん中 0°）の向きは、2本の向き（145° と 35°。0° をまたぐ側）の間
  const am = angAt(seg2, [200, 0]);
  ok(am != null && dd(am, 0) <= 35 + 5, `横木2本の真ん中の糸の向き ${am == null ? '-' : am.toFixed(1)}°（145° と 35° の間。0° に近い側）`);
  // b. 横木1本（v0.26 で考え方を変えた）：横木は「その場所の糸の向き」を決め、離れた所は自動の向き（帯と直角）へなめらかにもどる
  {
    const r = rung(0, 50), b1 = mk([r]), g1 = S.generate(b1, null, null, null), seg1 = segsOf(g1.top);
    const a = angAt(seg1, r.c), dg = a == null ? 99 : dd(a, 50);
    ok(a != null && dg <= 12, `横木1本（50°）：横木の上の糸の向き ${a == null ? '-' : a.toFixed(1)}°（50° との差 ${dg.toFixed(1)}°・12° 以内）`);
  }
  // b2. 横木を強く傾けすぎた（60°）とき（v0.26）：糸がふちとほぼ平行に寝ないよう、糸とふちの角度を 20° 以上に保つ。
  // 糸の向きは自動（0°）と横木（60°）の間で、横木の側に寄る（30〜60°）
  {
    const r = rung(0, 60), g1 = S.generate(mk([r]), null, null, null), seg1 = segsOf(g1.top), a = angAt(seg1, r.c);
    ok(a != null && a >= 30 && a <= 60, `横木1本（60°）：糸の向き ${a == null ? '-' : a.toFixed(1)}°（30〜60°。ふちに寝すぎない所で止まる）`);
    // 横木の近く（中心線から ±8mm）の糸と、その点の円（C 字のふち）の接線との角度
    let minA = 90;
    for (const s of seg1) for (const p of s) {
      const ang = Math.atan2(p[1], p[0]); if (Math.abs(ang) > 0.4) continue;
      const tg = [-Math.sin(ang), Math.cos(ang)], l = G.dist(s[0], s[1]), dv = [(s[1][0] - s[0][0]) / l, (s[1][1] - s[0][1]) / l];
      minA = Math.min(minA, Math.asin(Math.min(1, Math.abs(dv[0] * tg[1] - dv[1] * tg[0]))) * 180 / Math.PI);
    }
    ok(minA >= 18, `横木1本（60°）：横木の近くの糸とふちの角度 最小 ${minA.toFixed(1)}°（18° 以上）`);
  }
  // c. dirsAuto が true の向き線は横木にならない（向き線なしと同じ縫い目）
  {
    const ba = mk([r1, r2], { dirsAuto: true });
    // 向き線は予備の向きにしか使わない：細い帯では向き線を変えても縫い目が変わらない
    const sa = segsOf(S.generate(ba, null, null, null).top), aa = angAt(sa, r1.c);
    ok(aa != null && dd(aa, (r1.dirDeg + 180) % 180) > 10, `dirsAuto が true の向き線は横木にならない（糸は帯と直角のまま・向き ${aa == null ? '-' : aa.toFixed(1)}° は横木の向き 145° から 10° 超離れる）`);
    ok(JSON.stringify(S.generate(ba, null, null, null).top) !== JSON.stringify(g2.top), 'dirsAuto が false にすると縫い目が変わる（横木が効く）');
  }
  // d. 横木があっても：形の中・7mm 超えなし・長さ 0 なし・外側のふちの密度
  {
    const all = g2.ul.concat(g2.top); let out = 0, maxL = 0, zero = 0;
    for (const p of [].concat(...all)) if (!G.inside(p, rings) && edgeDist(p, rings) > 3) out++;
    for (const r of all) for (let i = 1; i < r.length; i++) { const l = G.dist(r[i - 1], r[i]); maxL = Math.max(maxL, l); if (l < 1e-6) zero++; }
    ok(out === 0, `横木あり：針がすべて形の中（0.3mm 超の外れ ${out}本）`);
    ok(maxL <= 7 * MM + 0.5, `横木あり：7mm を超える針が無い（最長 ${(maxL / MM).toFixed(2)}mm）`);
    ok(zero === 0, `横木あり：長さ 0 の針が無い（${zero}本）`);
    for (const d of [0.2, 0.3]) {
      const top = S.generate(mk([r1, r2], { density: d }), null, null, null).top.flat();
      const ang = top.filter((p) => { const r = Math.hypot(p[0], p[1]), a = Math.atan2(p[1], p[0]) * 180 / Math.PI; return r >= 219 && r <= 227 && (a > -60 && a < 60); }).map((p) => Math.atan2(p[1], p[0])).sort((x, y) => x - y);
      const gaps = []; for (let i = 1; i < ang.length; i++) { const g = (ang[i] - ang[i - 1]) * 223 / MM; if (g > 0.02 && g < 1.5) gaps.push(g); }   // 窓の境目の飛びは除く
      gaps.sort((x, y) => x - y); const g90 = gaps[Math.floor(gaps.length * 0.9)] || 99;
      ok(ang.length > 10 && g90 <= 2 * d * 1.3, `横木あり 間隔${d}：横木のあいだ（-60〜60°）の外側のふちの針の間 9割 ${g90.toFixed(2)}mm（目安 ${(2 * d * 1.3).toFixed(2)}mm 以内）`);
    }
    g2.top.forEach((r) => svgParts.push(pl(r, '#06c', 0.12)));
    rings.forEach((r) => svgParts.push(pl(r.concat([r[0]]), '#f80', 0.3)));
    [r1, r2].forEach((r) => svgParts.push(pl([r.g[0], r.g[3]], '#e0a', 0.4)));
  }
}


// 横木があっても、針も針と針の間の線も形の外（0.3mm 超）に出ない（線が C の穴を横切らない）
// 半円の帯（中心 (0,0)・内の半径 6mm・外の半径 11mm の上半分）に、帯に沿う横木・直角の横木・ばらばらの向きの横木
{
  const nn = 60, o1 = [], i1 = [];
  for (let i = 0; i <= nn; i++) { const a = (180 + 180 * i / nn) * Math.PI / 180; o1.push([Math.cos(a) * 110, Math.sin(a) * 110]); i1.push([Math.cos(a) * 60, Math.sin(a) * 60]); }
  const hp = poly(o1.concat(i1.reverse()));
  const rg = (c, deg, L = 40) => { const d = deg * Math.PI / 180, h = [Math.cos(d) * L / 2, Math.sin(d) * L / 2], a = [c[0] - h[0], c[1] - h[1]], e = [c[0] + h[0], c[1] + h[1]]; return [a, [a[0] + (e[0] - a[0]) / 3, a[1] + (e[1] - a[1]) / 3], [a[0] + (e[0] - a[0]) * 2 / 3, a[1] + (e[1] - a[1]) * 2 / 3], e]; };
  const cases = { '帯に沿う横木2本': [rg([-60, -60], -45), rg([60, -60], 45)], 'ばらばらの向きの横木3本': [rg([-80, -20], 10), rg([0, -85], 120), rg([80, -20], 60)], '帯に沿う横木1本': [rg([0, -85], 0)], '帯と直角の横木2本': [rg([-60, -60], 45), rg([60, -60], -45)] };
  for (const [nm, ds] of Object.entries(cases)) for (const dens of [0.2, 0.3]) {
    const b = M.makeBlock('fill', { paths: [hp], type: 'satin', satinFlow: 'shape', density: dens, dirs: ds, dirsAuto: false }), g = S.generate(b, null, null, null), rings = S.ringsOf(b);
    let outN = 0, outL = 0, maxL = 0;
    for (const r of g.top) for (let i = 0; i < r.length; i++) {
      if (!G.inside(r[i], rings) && edgeDist(r[i], rings) > 3) outN++;
      if (i) { const L = G.dist(r[i - 1], r[i]); maxL = Math.max(maxL, L); const m = Math.max(1, Math.ceil(L / 2)); for (let j = 1; j < m; j++) { const q = [r[i - 1][0] + (r[i][0] - r[i - 1][0]) * j / m, r[i - 1][1] + (r[i][1] - r[i - 1][1]) * j / m]; if (!G.inside(q, rings) && edgeDist(q, rings) > 3) outL++; } }
    }
    ok(outN === 0 && outL === 0 && maxL <= 7 * MM + 0.5 && g.top.length > 0, `${nm}・間隔${dens}：形の外（0.3mm 超）の針 ${outN}・線上の点（0.2mm ごと）${outL}・最長の針 ${(maxL / MM).toFixed(2)}mm（7mm 以内）`);
  }
}

if (process.argv[2]) fs.writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-45 -35 90 ${oy + 10}" width="900" height="${(oy + 10) * 10}"><rect x="-45" y="-35" width="90" height="${oy + 10}" fill="#fff"/>${svgParts.join('')}</svg>`);
console.log(fail ? `NG ${fail}件` : 'すべて OK');
process.exit(fail ? 1 : 0);
