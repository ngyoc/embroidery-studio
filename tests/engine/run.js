// エンジンの確認：見本の鳥を縫い目にして、数値の検査と SVG のプレビューを出す
// 使い方: node tests/engine/run.js [出力SVGのパス]
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES;
const COL = { '843': '#EFE3B9', '323': '#B27624', '509': '#66BA49', '209': '#FE9E32', '010': '#FFFFB3', '337': '#D15C00', '214': '#E8A900', '900': '#000000', '007': '#0E1F7C' };
const blocks = ES.model.sampleBird();
const t0 = Date.now();
const r = ES.stitch.compile(blocks, { name: 'HELLO' });
const ms = Date.now() - t0;
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('NG', msg); } };
// 1. ブロックごとに針がある
r.per.forEach((p) => { const b = blocks.find((x) => x.id === p.id); check(p.count > 0, `${b.nm} の針が0`); console.log(`${b.nm.padEnd(6, '　')} ${String(p.count).padStart(6)}針  下縫い${p.ul.length}本 本縫い${p.top.length}本`); });
// 2. 同じ run の中に 7mm（70）を超える針がない
let maxSt = 0; r.design.colors.forEach((c) => c.runs.forEach((run) => { for (let i = 1; i < run.length; i++) maxSt = Math.max(maxSt, Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1])); }));
check(maxSt <= 70.01, `最長の針 ${maxSt.toFixed(1)}`);
// 3. 枠（±500）の中
let out = 0; r.seq.forEach(([x, y]) => { if (Math.abs(x) > 500 || Math.abs(y) > 500) out++; });
check(out === 0, `枠外の針 ${out}`);
// 4. 数値に NaN がない
check(r.seq.every(([x, y]) => isFinite(x) && isFinite(y)), 'NaN を含む');
console.log(`合計 ${r.count}針 / 色 ${r.design.colors.length} / 色替え ${r.colorChanges} / 糸切り ${r.trims} / 最長の針 ${(maxSt / 10).toFixed(2)}mm / ${ms}ms`);
// 下に隠れる所を縫わない：背景の針が減る
{ const B2 = ES.model.sampleBird(); const a0 = ES.stitch.compile(B2).per[0].count; B2[0].overlap = true; ES.stitch.clearCache(); const a1 = ES.stitch.compile(B2).per[0].count; ES.stitch.clearCache();
  check(a1 < a0 * 0.97, `下に隠れる所を縫わない（背景 ${a0}→${a1}）`); console.log(`下に隠れる所を縫わない：背景 ${a0}→${a1}針`); }
// サテンのとがった角：区切って延ばすので、針が角の外へ大きく飛び出さない
{ const b = ES.model.makeBlock('column', { paths: ES.model.parseD('M-200,-100 L-100,60 L0,-100'), width: 4 }); const g = ES.stitch.generate(b, null);
  const maxY = Math.max(...g.top[0].map((p) => p[1])); check(maxY < 60 + 40 * 1.8, `V字の角の飛び出し ${maxY.toFixed(0)}`); }
// 向き線を極端にくねらせても破綻しない（形の中がほぼ埋まり、重なりすぎない）
{ const B3 = ES.model.sampleBird(), b = B3.find((x) => x.nm === '体'), plain = ES.stitch.generate(b, null).count;
  b.dirs = [[[-190, -100], [200, -350], [-300, 250], [320, -110]], [[-180, 80], [300, 300], [-250, -300], [320, 0]]];
  const g = ES.stitch.generate(b, null), rings = ES.stitch.ringsOf(b), bb = ES.geom.bboxOfRings(rings), pts = [].concat(...g.top.map((r) => ES.geom.resample(r, 4, false)));
  let inside = 0, covered = 0;
  for (let y = bb.y0; y < bb.y1; y += 12) for (let x = bb.x0; x < bb.x1; x += 12) { if (!ES.geom.inside([x, y], rings)) continue; inside++; if (pts.some((p) => Math.abs(p[0] - x) < 10 && Math.abs(p[1] - y) < 10 && Math.hypot(p[0] - x, p[1] - y) < 10)) covered++; }
  const cov = covered / inside; check(cov > 0.95, `くねらせた向き線：埋まり ${(cov * 100).toFixed(1)}%`); check(g.count < plain * 2, `くねらせた向き線：針数 ${plain}→${g.count}`);
  console.log(`くねらせた向き線：埋まり ${(cov * 100).toFixed(1)}%、針数 ${plain}→${g.count}`); }
// 2回目はキャッシュで速い
const t1 = Date.now(); ES.stitch.compile(blocks); console.log(`2回目 ${Date.now() - t1}ms`);
// 新しい塗り（v0.13）：見本の「体」を5種類で縫う。針は形の中、長い針なし
{
  const body = ES.model.sampleBird().find((b) => b.nm === '体'), rings = ES.stitch.ringsOf(body);
  for (const [t, d] of [['stipple', 2], ['cross', 2.5], ['circles', 0.4], ['zigzagf', 0.4], ['hatch', 1.5]]) {
    const r = ES.stitch.generate({ ...body, type: t, density: d, dirs: null, seed: 2 }, [0, 0]);
    const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
    const edgeD = (p) => Math.min(...rings.map((rg) => Math.min(...rg.map((q, i) => segD(p, q, rg[(i + 1) % rg.length])))));
    const all = r.top.flat(), out = all.filter((p) => !ES.geom.inside(p, rings) && edgeD(p) > 3).length;
    let longest = 0; r.top.concat(r.ul).forEach((run) => { for (let i = 1; i < run.length; i++) longest = Math.max(longest, ES.geom.dist(run[i - 1], run[i])); });
    check(r.count > 50 && out === 0 && longest <= 70.5, `塗り ${t}：${r.count}針・形の外 ${out}・最長 ${(longest / 10).toFixed(1)}mm`);
    console.log(`塗り ${t}：${r.count}針・下縫い ${r.ul.length}本・最長 ${(longest / 10).toFixed(1)}mm`);
  }
}
// v0.19.10：下縫いから本縫いへの移動が形の中なら、ブロックの中で糸を切らない（幅 4mm 以上の柱・タタミの四角）
{
  const M = ES.model, G = ES.geom;
  for (const [nm, b] of [
    ['柱 幅4mm', M.makeBlock('column', { paths: [{ closed: false, nodes: [G.mkNode(0, -85), G.mkNode(0, 85)] }], width: 4 })],
    ['柱 幅6.5mm カーブ', M.makeBlock('column', { paths: [{ closed: false, nodes: [Object.assign(G.mkNode(-62, 45), { ox: -62, oy: -70 }), Object.assign(G.mkNode(62, 45), { ix: 62, iy: -70 })] }], width: 6.5 })],
    ['タタミ 18mm 角', M.makeBlock('fill', { paths: [G.rectPath(-90, -90, 90, 90)], density: 0.35 })],
  ]) {
    ES.stitch.clearCache(); const r = ES.stitch.compile([b]);
    check(r.trims === 0, `${nm}：ブロックの中の糸切り ${r.trims}`);
    let lg = 0; r.design.colors.forEach((c) => c.runs.forEach((run) => { for (let i = 1; i < run.length; i++) lg = Math.max(lg, Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1])); }));
    check(lg <= 70.01, `${nm}：最長の針 ${(lg / 10).toFixed(2)}mm`);
    console.log(`${nm}：糸切り ${r.trims}・${r.count}針`);
  }
  // 形の外を通る移動は今までどおり糸を切る（離れた2つの四角を1つのブロックに）
  ES.stitch.clearCache();
  const two = M.makeBlock('fill', { paths: [G.rectPath(-300, -90, -120, 90), G.rectPath(120, -90, 300, 90)], ul: 'tatami' });
  const r2 = ES.stitch.compile([two]); check(r2.trims >= 1, `離れた2つの形の間は糸を切る（${r2.trims}）`);
  ES.stitch.clearCache();
}
// v0.20：面のサテンはジグザグ（ふちで短く送らない）。糸と糸の間は間隔の値のまま。短い針（0.3mm 未満）と長さ 0 の針を出さない
{
  const M = ES.model, G = ES.geom;
  for (const d of [0.2, 0.3, 0.4]) {
    ES.stitch.clearCache();
    const b = M.makeBlock('fill', { type: 'satin', density: d, paths: [G.ellipsePath(0, 0, 80, 32)], dirs: [[[0, -60], [0, -20], [0, 20], [0, 60]]] });
    const r = ES.stitch.compile([b]), run = r.design.colors[0].runs[0];
    let short = 0, zero = 0, steps = 0; const L = [];
    for (let i = 1; i < run.length; i++) { const l = Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); L.push(l); if (l < 0.5) zero++; else if (l < 3) short++; }
    // 縫い目の針（下縫いのあと）で、長い針と短い針が交互に並ぶ「平行」の並びが無い
    for (let i = 2; i < L.length; i++) if (L[i - 2] > 20 && L[i - 1] <= 12 && L[i] > 20) steps++;
    check(zero === 0 && short === 0, `面のサテン 間隔${d}：長さ0の針 ${zero}・0.3mm 未満 ${short}`);
    check(steps < 3, `面のサテン 間隔${d}：ふちで短く送る所 ${steps}（ジグザグなら 0）`);
    // 本数：だ円の幅 16mm を間隔で割ったくらい（平行と同じ密度）
    const top = r.per[0].top.flat().length; check(top > 16 / d * 0.85 && top < 16 / d * 1.25, `面のサテン 間隔${d}：本縫いの針 ${top}（目安 ${Math.round(16 / d)}）`);
  }
  // 見本の鳥：長さ 0 の針が無く、0.3mm 未満の針がほとんど無い（ふちの止め縫いを除く）
  ES.stitch.clearCache();
  const bird = ES.stitch.compile(M.sampleBird(), { hideUnder: true, coverColumns: true }); let z = 0, sh = 0, all = 0;
  bird.design.colors.forEach((c) => c.runs.forEach((run) => { for (let i = 1; i < run.length; i++) { const l = Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); all++; if (l < 0.5) z++; else if (l < 3) sh++; } }));
  check(z === 0, `見本の鳥：長さ0の針 ${z}`); check(sh / all < 0.005, `見本の鳥：0.3mm 未満の針 ${(sh / all * 100).toFixed(2)}%`);
  console.log(`見本の鳥：長さ0 ${z}・0.3mm 未満 ${sh}/${all}`);
  // 前の初期値（0.1mm）のままの作業データは 0.3mm に。直した後に自分で 0.1 にしたもの（minLen03 あり）はそのまま
  const p1 = M.normalizeProject({ format: 'embroidery-studio', version: 1, blocks: [{ kind: 'fill', id: 'a', minLen: 0.1, paths: [] }, { kind: 'fill', id: 'b', minLen: 0.5, paths: [] }] });
  check(p1.blocks[0].minLen === 0.3 && p1.blocks[1].minLen === 0.5 && p1.minLen03, '前の作業データの「短い針を省く」0.1mm → 0.3mm（ほかの値はそのまま）');
  const p2 = M.normalizeProject({ format: 'embroidery-studio', version: 1, minLen03: true, blocks: [{ kind: 'fill', id: 'a', minLen: 0.1, paths: [] }] });
  check(p2.blocks[0].minLen === 0.1, '直した後の作業データで 0.1mm にしたものはそのまま');
  ES.stitch.clearCache();
}
// v0.24：段と段のつなぎの糸が、へこんだふちを弦のように横切って形の外へ出ない（前は 0.5mm まで許していて、粗い下縫いで 0.46mm 外に出ていた）
{
  const M = ES.model, G = ES.geom;
  const ring = (r0, r1) => { const pts = []; for (let a = 200; a >= -20; a -= 4) { const t = a * Math.PI / 180; pts.push([Math.cos(t) * r1, -Math.sin(t) * r1]); } for (let a = -20; a <= 200; a += 4) { const t = a * Math.PI / 180; pts.push([Math.cos(t) * r0, -Math.sin(t) * r0]); } return { closed: true, nodes: pts.map(([x, y]) => G.mkNode(x, y)) }; };
  const line = (c, deg, L = 40) => { const a = deg * Math.PI / 180, d = [Math.cos(a) * L / 2, Math.sin(a) * L / 2]; return [[c[0] - d[0], c[1] - d[1]], [c[0] - d[0] / 3, c[1] - d[1] / 3], [c[0] + d[0] / 3, c[1] + d[1] / 3], [c[0] + d[0], c[1] + d[1]]]; };
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
  const dirs = [line([-80, -20], 10), line([0, -85], 120), line([80, -20], 60)];
  for (const [nm, props] of [['C 字のタタミ（向き線3本）', { type: 'tatami', dirs }], ['C 字の面のサテン（向き線どおり）', { type: 'satin', satinFlow: 'dirs', dirs }], ['C 字の面のサテン（横木3本）', { type: 'satin', satinFlow: 'shape', dirs, dirsAuto: false }], ['C 字のタタミ（向き線なし）', { type: 'tatami', dirs: null }]]) {
    ES.stitch.clearCache(); const b = M.makeBlock('fill', { density: 0.2, paths: [ring(60, 110)], ...props }), rings = ES.stitch.ringsOf(b), r = ES.stitch.compile([b]);
    const far = (p) => { if (G.inside(p, rings)) return 0; let d = Infinity; rings.forEach((rg) => rg.forEach((q, i) => { d = Math.min(d, segD(p, q, rg[(i + 1) % rg.length])); })); return d; };
    let w = 0; r.design.colors[0].runs.forEach((run) => { for (let i = 1; i < run.length; i++) { const a = run[i - 1], c = run[i], n = Math.max(2, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 2)); for (let k = 0; k <= n; k++) w = Math.max(w, far([a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n])); } });
    check(w <= 3, `${nm}：糸が形の外へ出る ${(w / 10).toFixed(2)}mm（0.3mm 以内）`);
  }
  ES.stitch.clearCache();
}
// プレビュー SVG
const outPath = process.argv[2];
if (outPath) {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-520 -520 1040 1040" width="1040" height="1040"><rect x="-520" y="-520" width="1040" height="1040" fill="#f3efe6"/>`;
  r.design.colors.forEach((c) => c.runs.forEach((run) => { s += `<path d="M${run.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L')}" fill="none" stroke="${COL[c.c]}" stroke-width="1.6" stroke-linejoin="round"/>`; }));
  s += '</svg>'; fs.writeFileSync(outPath, s); console.log('SVG:', outPath);
}
console.log(fail ? `失敗 ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
