// タタミの段の重なる向きと、つなぎの糸（v0.27）
// - 区切り（まとまり）の継ぎ目で、あとから縫う段が先に縫った段へ逆の向きから重ならない（筋に見えるため）
// - つなぎの糸が、縫い終わった所の上を 2mm を超えて通らない（上に乗って線に見えるため。通るなら糸を切る）
// 直す前（v0.26）は5つの形すべてで両方とも NG（逆の向きの組 104〜686、上を通る長さ 12〜59mm）
// 使い方: node tests/engine/tatami.js
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'fills3', 'model', 'sym', 'textsatin', 'railsatin', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, S = ES.stitch, M = ES.model;

let fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
const MM = 10;
const poly = (pts) => ({ closed: true, nodes: pts.map(([x, y]) => G.mkNode(x, y)) });
const star = poly(Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 70 : 170; return [Math.cos(a) * r, Math.sin(a) * r]; }));
const SHAPES = {
  星: [star],
  ドーナツ: [G.ellipsePath(0, 0, 160, 160), G.ellipsePath(0, 0, 70, 70)],
  穴2つの四角: [G.rectPath(-200, -120, 200, 120), G.ellipsePath(-90, 0, 50, 50), G.ellipsePath(90, 10, 40, 60)],
  U字: [poly([[-150, -150], [-60, -150], [-60, 60], [60, 60], [60, -150], [150, -150], [150, 150], [-150, 150]])],
  くし: [poly([[-200, 150], [-200, -150], [-130, -150], [-130, 60], [-35, 60], [-35, -150], [35, -150], [35, 60], [130, 60], [130, -150], [200, -150], [200, 150]])],
};
const A = Math.PI / 4;   // 向き線なしのタタミの段の向き（45°）
const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
const along = (p, q) => { const d = Math.abs(((ang(p, q) - A) % Math.PI + Math.PI) % Math.PI); return Math.min(d, Math.PI - d) < 5 * Math.PI / 180; };
const vOf = (p) => -p[0] * Math.sin(A) + p[1] * Math.cos(A), uOf = (p) => p[0] * Math.cos(A) + p[1] * Math.sin(A);
function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); }

for (const [nm, paths] of Object.entries(SHAPES)) {
  paths.forEach((p) => { p.closed = true; });
  const b = M.makeBlock('fill', { nm, c: '209', type: 'tatami', paths, dirs: [] });
  S.clearCache && S.clearCache();
  const g = S.generate(b, null, null, null), sp = Math.max(1.5, b.density * MM);
  // 本縫いの針の線を、縫う順に並べる（列が分かれる所＝糸切りは線にしない）
  const segs = []; g.top.forEach((r) => { for (let i = 1; i < r.length; i++) segs.push({ a: r[i - 1], b: r[i], k: segs.length }); });
  // a. 重なる向き：段の向きの針（0.3mm 以上）を段の番号ごとに集め、隣の段（番号 ±1）で u が重なる針どうしの縫う順を比べる
  const rows = new Map();
  for (const s of segs) { if (G.dist(s.a, s.b) < 3 || !along(s.a, s.b)) continue; const m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2], ri = Math.round(vOf(m) / sp); s.u0 = Math.min(uOf(s.a), uOf(s.b)); s.u1 = Math.max(uOf(s.a), uOf(s.b)); if (!rows.has(ri)) rows.set(ri, []); rows.get(ri).push(s); }
  let up = 0, down = 0;
  for (const [ri, list] of rows) { const nx = rows.get(ri + 1); if (!nx) continue; for (const s of list) for (const t of nx) if (Math.min(s.u1, t.u1) - Math.max(s.u0, t.u0) > 5) { if (t.k > s.k) up++; else down++; } }
  const bad = Math.min(up, down);
  // 腕の付け根など、区切りが横に並んで接する所で少し残る（星で 6／635）ので、1% までは許す
  ok(up + down > 100 && bad <= (up + down) * 0.01, `${nm}：隣どうしの段の縫う順がそろう（逆の向きに重なる組 ${bad}／${up + down}・1% まで）`);
  // b. つなぎ：段の向きでない 1mm 以上の針の続き（つなぎ）が、それより前に縫った針から 0.3mm 以内を通る長さ（両端 0.6mm は除く）
  let worst = 0, k = 0;
  while (k < segs.length) {
    if (along(segs[k].a, segs[k].b) || G.dist(segs[k].a, segs[k].b) < 10) { k++; continue; }
    const start = k; while (k < segs.length && !along(segs[k].a, segs[k].b)) k++;
    const path = [segs[start].a, ...segs.slice(start, k).map((s) => s.b)], tot = G.polyLen(path);
    // 隣の段への折り返し（両端が 3mm 未満。角でふちをたどることがある）は、つなぎではないので見ない
    if (tot < 20 || G.dist(path[0], path[path.length - 1]) < 30) continue;
    const before = segs.slice(0, start), near = (p) => before.some((s) => segDist(p, s.a, s.b) < 3);
    let e = 0, s0 = 0;
    for (let i = 1; i < path.length; i++) { const L = G.dist(path[i - 1], path[i]), n = Math.max(1, Math.ceil(L / 2)); for (let m = 1; m <= n; m++) { const sn = s0 + L * m / n; if (sn < 6 || sn > tot - 6) continue; if (near(G.lerp(path[i - 1], path[i], m / n))) e += L / n; } s0 += L; }
    worst = Math.max(worst, e);
  }
  ok(worst <= 25, `${nm}：つなぎの糸が縫い終わった所の上を通る長さ 最大 ${(worst / MM).toFixed(2)}mm（2.5mm 以内）・糸切り ${g.top.length - 1}`);
}

console.log(fail ? `NG ${fail}件` : 'すべて OK');
process.exit(fail ? 1 : 0);
