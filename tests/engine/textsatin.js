// 文字のサテン（線と直角に糸を渡す）の確認：文字に似た形（太さ 1.2mm の線でできた I・H・O・L・/・十）を
// type 'satin' の文字として縫い、糸の向き・間隔・形の外に出ないか・下縫いを測る。
// 使い方: node tests/engine/textsatin.js [出力SVGのパス]
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'model', 'textsatin', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, S = ES.stitch, M = ES.model, MM = 10;

let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('  NG', msg); } };
const poly = (pts) => ({ closed: true, nodes: pts.map(([x, y]) => G.mkNode(x, y)) });
const W = 12;   // 線の太さ 1.2mm
// 文字に似た形。axes：線ごとの「線の向き」を測る所（芯の部分。分かれ目から離した長方形 [x0,y0,x1,y1] と線の向きの角度）
const SHAPES = {
  I: { paths: [G.rectPath(-6, -60, 6, 60)], axes: [{ box: [-6, -50, 6, 50], ang: 90 }] },
  H: { paths: [poly([[-40, -60], [-28, -60], [-28, -6], [28, -6], [28, -60], [40, -60], [40, 60], [28, 60], [28, 6], [-28, 6], [-28, 60], [-40, 60]])],
    axes: [{ box: [-40, -50, -28, -16], ang: 90 }, { box: [-40, 16, -28, 50], ang: 90 }, { box: [28, -50, 40, -16], ang: 90 }, { box: [28, 16, 40, 50], ang: 90 }, { box: [-18, -6, 18, 6], ang: 0 }] },
  L: { paths: [poly([[-30, -60], [-18, -60], [-18, 48], [30, 48], [30, 60], [-30, 60]])], axes: [{ box: [-30, -50, -18, 30], ang: 90 }, { box: [0, 48, 22, 60], ang: 0 }] },
  // 斜めの線（60°）。上下の切り口は水平
  slash: { paths: [poly([[-35 - 7, 60], [-35 + 7, 60], [35 + 7, -60], [35 - 7, -60]])], axes: [{ box: [-20, -35, 20, 35], ang: -60, slant: true }] },
  cross: { paths: [poly([[-6, -60], [6, -60], [6, -6], [50, -6], [50, 6], [6, 6], [6, 60], [-6, 60], [-6, 6], [-50, 6], [-50, -6], [-6, -6]])],
    axes: [{ box: [-6, -50, 6, -16], ang: 90 }, { box: [-6, 16, 6, 50], ang: 90 }, { box: [-40, -6, -16, 6], ang: 0 }, { box: [16, -6, 40, 6], ang: 0 }] },
  // 輪（外 4.6mm・内 3.4mm の円＝太さ 1.2mm）。向きは円の接線（中心からの向きと直角）
  O: { paths: [G.ellipsePath(0, 0, 46, 46), G.ellipsePath(0, 0, 34, 34)], ring: { c: [0, 0], r0: 34, r1: 46 } },
};
const mk = (paths, props) => M.makeBlock('text', { paths, density: 0.4, pull: 0.2, dirsAuto: true, dirs: [[[0, -60], [0, -20], [0, 20], [0, 60]]], ...props });

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
function edgeDist(p, rings) { let d = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(p, r[i], r[(i + 1) % r.length])); return d; }
// 斜めの線の芯：中心線（-35,60)→(35,-60) から 4 単位以内
const inSlashCore = (p) => segDist(p, [-25, 43], [25, -43]) < 4;

const svgParts = []; let oy = 0;
for (const [name, sh] of Object.entries(SHAPES)) {
  const b = mk(sh.paths), rings = S.ringsOf(b), g = S.generate(b, null, null, null), tag = `文字「${name}」`;
  const all = g.ul.concat(g.top), pts = [].concat(...all);
  check(g.count > 50 && pts.every((p) => isFinite(p[0]) && isFinite(p[1])), `${tag}: 針がある・数値が正しい（${g.count}針）`);
  // 形の外に 0.3mm を超えて出ない
  let out = 0; for (const p of pts) if (!G.inside(p, rings) && edgeDist(p, rings) > 3) out++;
  check(out === 0, `${tag}: 形の外に 0.3mm を超えて出た針 ${out}`);
  // 1針 7mm 以下
  let maxL = 0; for (const r of all) for (let i = 1; i < r.length; i++) maxL = Math.max(maxL, G.dist(r[i - 1], r[i]));
  check(maxL <= 70.01, `${tag}: 最長の針 ${(maxL / 10).toFixed(2)}mm`);
  // 下縫い（ふち）：形の中で、ふちから 0.1mm 以上内側
  let ulBad = 0; for (const r of g.ul) for (const p of r) if (!G.inside(p, rings) || edgeDist(p, rings) < 1) ulBad++;
  check(g.ul.length > 0 && ulBad === 0, `${tag}: 下縫いがふちの内側に収まる（はみ出し ${ulBad}）`);
  // 糸の向き：芯の部分の本縫いの針（0.6mm 以上）が、線と直角に近い（70〜110°）
  const ang = (a, b2) => Math.atan2(b2[1] - a[1], b2[0] - a[0]);
  const stats = [];
  for (const ax of sh.axes || []) {
    let ok = 0, n = 0; const ta = ax.ang * Math.PI / 180, tx = Math.cos(ta), ty = Math.sin(ta);
    const inCore = ax.slant ? inSlashCore : (p) => p[0] >= ax.box[0] && p[0] <= ax.box[2] && p[1] >= ax.box[1] && p[1] <= ax.box[3];
    for (const r of g.top) for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], c = r[i], L = G.dist(a, c), m = G.lerp(a, c, 0.5); if (L < 6 || !inCore(m)) continue;
      n++; const cos = Math.abs(((c[0] - a[0]) * tx + (c[1] - a[1]) * ty) / L); if (cos < 0.34) ok++;
    }
    stats.push(`${ax.ang}°:${ok}/${n}`);
    // 線に沿う針は、まだ縫っていない所の中を通る移動（あとで本縫いに隠れる）。少しだけ許す
    check(n > 10 && ok >= n * 0.85, `${tag}: 線（${ax.ang}°）と直角に近い針 ${ok}/${n}`);
  }
  if (sh.ring) {
    // 輪：糸は中心からの向き（＝輪の線と直角）
    let ok = 0, n = 0; const { c, r0, r1 } = sh.ring;
    for (const r of g.top) for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], q = r[i], L = G.dist(a, q), m = G.lerp(a, q, 0.5), d = G.dist(m, c); if (L < 6 || d < r0 + 2 || d > r1 - 2) continue;
      n++; const cos = Math.abs(((q[0] - a[0]) * (m[0] - c[0]) + (q[1] - a[1]) * (m[1] - c[1])) / L / d); if (cos > 0.94) ok++;
    }
    stats.push(`輪:${ok}/${n}`);
    check(n > 40 && ok >= n * 0.85, `${tag}: 中心からの向きに近い針 ${ok}/${n}`);
  }
  // 縦棒の密度：「I」の中心線（x=0）を横切る本縫いの針の数と、その間隔（同じ側の針の間隔＝密度 0.4mm なので、となりの糸は 0.2mm）
  if (name === 'I') {
    const ys = [];
    for (const r of g.top) for (let i = 1; i < r.length; i++) { const a = r[i - 1], c = r[i]; if ((a[0] - 0) * (c[0] - 0) < 0 && Math.abs(c[0] - a[0]) > 6) ys.push(a[1] + (c[1] - a[1]) * (0 - a[0]) / (c[0] - a[0])); }
    ys.sort((p, q) => p - q);
    const gaps = ys.slice(1).map((y, i) => y - ys[i]).filter((v) => v > 0.3).sort((p, q) => p - q), med = gaps[Math.floor(gaps.length / 2)];
    const want = 120 / (0.4 * MM / 2);
    check(ys.length >= want * 0.85 && ys.length <= want * 1.3, `「I」12mm：中心線を横切る針 ${ys.length}（目安 ${want}）`);
    check(med > 1.5 && med < 2.5, `「I」12mm：となりの糸の間隔の中央値 ${(med / 10).toFixed(3)}mm（0.2mm）`);
    check(g.count >= 70, `「I」12mm：針の数 ${g.count}（本縫い ${g.top.reduce((n, r) => n + r.length, 0)}）`);
    console.log(`  「I」12mm：中心線を横切る針 ${ys.length}・間隔の中央値 ${(med / 10).toFixed(2)}mm・全部で ${g.count}針`);
  }
  console.log(`${name}: ${g.count}針・下縫い ${g.ul.length}列・本縫い ${g.top.length}列・最長 ${(maxL / 10).toFixed(1)}mm・向き ${stats.join(' ')}`);
  // SVG 用
  const pl = (rn, col, w) => `<polyline fill="none" stroke="${col}" stroke-width="${w}" points="${rn.map((q) => (q[0] + 0).toFixed(1) + ',' + (q[1] + oy).toFixed(1)).join(' ')}"/>`;
  rings.forEach((r) => svgParts.push(pl(r.concat([r[0]]), '#f80', 0.6)));
  g.ul.forEach((r) => svgParts.push(pl(r, '#c33', 0.4)));
  g.top.forEach((r) => svgParts.push(pl(r, '#000', 0.25)));
  oy += 140;
}

// 細い線（0.7mm）でも、下縫いがねじれて外に出ない
{
  const b = mk([G.rectPath(-3.5, -50, 3.5, 50), poly([[20, -50], [27, -50], [27, 43], [60, 43], [60, 50], [20, 50]])]), rings = S.ringsOf(b), g = S.generate(b, null, null, null);
  let bad = 0; for (const r of g.ul) for (const p of r) if (!G.inside(p, rings)) bad++;
  let out = 0; for (const r of g.top) for (const p of r) if (!G.inside(p, rings) && edgeDist(p, rings) > 3) out++;
  check(bad === 0 && out === 0, `細い線：下縫いの外 ${bad}・本縫いのはみ出し ${out}`);
}

// 今までどおりの所：タタミ・走りの文字、面、向き線を自分で引いた文字は、textsatin.js が無いときと同じ針になる
{
  const H = SHAPES.H.paths, dirs = [[[-50, -50], [-20, -20], [20, 20], [50, 50]]];
  const cases = [
    ['タタミの文字', mk(H, { type: 'tatami' })],
    ['走りの文字', mk(H, { type: 'run' })],
    ['向き線を引いたサテンの文字', mk(H, { dirs, dirsAuto: false })],
    // 面のサテンは「向き線どおり」に固定（v0.23 で新しい面は「形に沿う」から始まり、文字の仕組みを使うため）
    ['サテンの面', M.makeBlock('fill', { paths: H, type: 'satin', satinFlow: 'dirs', density: 0.4, dirs, dirsAuto: true })],
    ['タタミの面', M.makeBlock('fill', { paths: H, type: 'tatami', density: 0.4, dirs, dirsAuto: true })],
    ['向き線2本の面', M.makeBlock('fill', { paths: H, type: 'satin', satinFlow: 'dirs', density: 0.4, dirs: [dirs[0], [[-50, 50], [-20, 20], [20, -20], [50, -50]]] })],
  ];
  const keep = ES.textsatin;
  for (const [nm, b] of cases) {
    S.clearCache(); const a = JSON.stringify(S.generate(b, [-100, -100], null, null));
    delete ES.textsatin; const c = JSON.stringify(S.generate(b, [-100, -100], null, null)); ES.textsatin = keep;
    check(a === c, `${nm}：結果が変わらない`);
  }
  // サテンの文字は textsatin.js があると縫い方が変わる（無ければ今までの縫い方にもどる）
  const b = mk(H); const a = S.generate(b, null, null, null); delete ES.textsatin; const c = S.generate(b, null, null, null); ES.textsatin = keep;
  check(JSON.stringify(a) !== JSON.stringify(c), 'サテンの文字は新しい縫い方になる');
}

// compile を通しても動く（文字が2つ・色替えなし）
{
  const r = S.compile([mk(SHAPES.H.paths, { id: 't1', c: '209', vis: true }), mk([G.ellipsePath(120, 0, 46, 46), G.ellipsePath(120, 0, 34, 34)], { id: 't2', c: '209', vis: true })]);
  check(r.count > 200 && r.colorChanges === 0, `compile：${r.count}針・糸切り ${r.trims}`);
}

if (process.argv[2]) {
  fs.writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-70 -80 140 ${oy + 20}" width="700" height="${(oy + 20) * 5}"><rect x="-70" y="-80" width="140" height="${oy + 20}" fill="#fff"/>${svgParts.join('')}</svg>`);
  console.log('SVG:', process.argv[2]);
}
console.log(fail ? `NG ${fail}件` : 'OK すべて合格');
process.exit(fail ? 1 : 0);
