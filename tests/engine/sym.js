// 対称（ミラー・点対称・回転・万華鏡）の確認
const path = require('path'); const ROOT = path.join(__dirname, '..', '..');
['geom', 'model', 'sym', 'stitch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom; let fail = 0; const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) fail++; };
const area = (rs) => rs.reduce((a, r) => a + Math.abs(G.ringArea(r)), 0);
// 1. 軸をまたぐ長方形（x: -100〜300）を縦の軸 x=0 でミラー → 右側を写して x:-300〜300 の1つの輪
const sV = { type: 'mirror', c: [0, 0], a: 90 };
const rect = [[-100, -50], [300, -50], [300, 50], [-100, 50]];
const m1 = ES.sym.symRings([rect], sV);
ok(m1 && m1.length === 1, `またぐ形はひとつの輪になる（${m1 && m1.length}）`);
const bb = G.bboxOf(m1[0]); ok(Math.abs(bb.x0 + 300) < 0.1 && Math.abs(bb.x1 - 300) < 0.1, `幅が左右対称（${bb.x0.toFixed(1)}〜${bb.x1.toFixed(1)}）`);
ok(Math.abs(area(m1) - 600 * 100) < 1, `面積 ${area(m1).toFixed(0)}（600×100）`);
// 2. またがない形は null（縫い目ごと写す）
ok(ES.sym.symRings([[[50, 0], [100, 0], [100, 50]]], sV) === null, 'またがない形は縫い目ごと写す');
// 3. 凹んだ形（U字）が軸をまたぐ
const U = [[-60, -100], [200, -100], [200, 100], [-60, 100], [-60, 50], [150, 50], [150, -50], [-60, -50]];
const m3 = ES.sym.symRings([U], sV), sarea = (rs) => Math.abs(rs.reduce((a, r) => a + G.ringArea(r), 0)); ok(m3 && m3.length >= 1 && Math.abs(sarea(m3) - 2 * (200 * 200 - 150 * 100)) < 5, `U字：面積 ${m3 && sarea(m3).toFixed(0)}（穴あき）（${2 * (200 * 200 - 150 * 100)}）`);
// 4. ひらいた線の端が軸の近く → つないで1本。両端なら閉じる
const line = ES.model.parseD('M5,-100 C80,-100 120,0 80,60 L3,100');
const j = ES.sym.symPaths(line, sV); ok(j.length === 1 && j[0].closed, `両端が軸の近い線はミラーしてつなぎ、閉じる（${j.length}本・closed=${j[0].closed}）`);
const n0 = j[0].nodes; ok(n0.every((n) => isFinite(n.x)) && Math.abs(n0[0].x) < 0.01, '端は軸の上にぴったり');
const line2 = ES.model.parseD('M5,-100 L100,0 L150,30');
const j2 = ES.sym.symPaths(line2, sV); ok(j2.length === 1 && !j2[0].closed && j2[0].nodes.length === 5, `片方の端だけ軸の近く：1本につながる（点 ${j2[0].nodes.length}）`);
const j3 = ES.sym.symPaths(ES.model.parseD('M100,0 L200,0'), sV); ok(j3.length === 2, '軸から遠い線は写しを足すだけ');
// 5. 回転対称 n=6、点対称 n=2、万華鏡 n=3
ok(ES.sym.transforms({ type: 'radial', c: [0, 0], a: 0, n: 6 }).length === 6, '回転対称 6');
const pt = ES.sym.transforms({ type: 'radial', c: [10, 0], a: 0, n: 2 })[1].f([20, 5]); ok(Math.abs(pt[0] - 0) < 1e-9 && Math.abs(pt[1] + 5) < 1e-9, '点対称（中心 10,0）で (20,5)→(0,-5)');
const kal = { type: 'kaleido', c: [0, 0], a: 0, n: 3 };
ok(ES.sym.transforms(kal).length === 6, '万華鏡 3 は 6 個');
const tri = [[20, -10], [120, -10], [120, 80], [20, 80]];  // 鏡（0°と60°）にまたがる
const m5 = ES.sym.symRings([tri], kal); ok(m5 && m5.length >= 1, `万華鏡：またぐ形を合わせられる（輪 ${m5 && m5.length}）`);
// 6. 縫い目の生成とつなぎ：ミラーした面・線・回転
const blocks = [
  ES.model.makeBlock('fill', { id: 'f', paths: [{ closed: true, nodes: rect.map(([x, y]) => G.mkNode(x, y)) }], sym: 'm' }),
  ES.model.makeBlock('fill', { id: 'g', paths: [{ closed: true, nodes: [[100, 100], [200, 100], [200, 180]].map(([x, y]) => G.mkNode(x, y)) }], sym: 'm' }),
  ES.model.makeBlock('line', { id: 'l', paths: line, sym: 'm' }),
  ES.model.makeBlock('fill', { id: 'r', paths: [G.ellipsePath(150, 0, 30, 20)], sym: 'r' }),
];
const syms = { m: sV, r: { type: 'radial', c: [0, 0], a: 0, n: 5 } };
const r = ES.stitch.compile(blocks, { syms });
const per = Object.fromEntries(r.per.map((p) => [p.id, p]));
const plain = ES.stitch.compile(blocks.map((b) => ({ ...b, id: b.id + 'x', sym: null })), {});
const pp = Object.fromEntries(plain.per.map((p) => [p.id, p]));
ok(per.g.count > pp.gx.count * 1.8, `またがない面：縫い目が2倍（${pp.gx.count}→${per.g.count}）`);
ok(per.r.count > pp.rx.count * 4.5, `回転対称5：縫い目が5倍（${pp.rx.count}→${per.r.count}）`);
const xs = per.g.top.flat().map((p) => p[0]); ok(Math.min(...xs) < -150 && Math.max(...xs) > 150, 'またがない面の写しは反対側にある');
ok(r.seq.every(([x, y]) => isFinite(x) && isFinite(y)), 'NaN なし');
// 7. 縫い方の扱い：ミラーは縫い目が左右対称、実体は1つの形として縫う（向きは共通）
{
  const mkRect = (mode) => ES.model.makeBlock('fill', { id: 'x' + mode, paths: [{ closed: true, nodes: rect.map(([x, y]) => G.mkNode(x, y)) }], sym: 'm', symStitch: mode, density: 0.4, dirs: [[[-300, -120], [-100, -40], [100, 40], [300, 120]]] });   // 間隔は 0.4mm に固定（v0.21 で初期値が 0.2mm になり、点が密だと近くに点がある割合が上がるため）
  const res = (mode) => { ES.stitch.clearCache(); return ES.stitch.compile([mkRect(mode)], { syms: { m: sV } }).per[0]; };
  // 縫い目の点を左右反転して、もとの点の近くにあるかで対称性を測る
  const symScore = (p) => { const pts = p.top.flat().filter((_, i) => i % 7 === 0), all = p.top.flat(); let ok2 = 0;
    for (const q of pts) { const m = [-q[0], q[1]]; if (all.some((r) => Math.abs(r[0] - m[0]) < 3 && Math.abs(r[1] - m[1]) < 3)) ok2++; } return ok2 / pts.length; };
  const pm = res('mirror'), ps = res('solid');
  const sm = symScore(pm), sso = symScore(ps);
  ok(sm > 0.9, `縫い方ミラー：縫い目が左右対称（${(sm * 100).toFixed(0)}%）`);
  ok(sso < 0.6, `縫い方実体：縫い目は対称にならない＝形全体を同じ向きで縫う（${(sso * 100).toFixed(0)}%）`);
  const xs = ps.top.flat().map((q) => q[0]); ok(Math.min(...xs) < -280 && Math.max(...xs) > 280, '縫い方実体：形は左右対称（両側まで縫う）');
  // 離れた形を実体にすると、2つを1つのブロックとして縫う（向き線は共通）
  const far = ES.model.makeBlock('fill', { id: 'far', paths: [{ closed: true, nodes: [[100, 100], [200, 100], [200, 180]].map(([x, y]) => G.mkNode(x, y)) }], sym: 'm', symStitch: 'solid' });
  ES.stitch.clearCache(); const pf = ES.stitch.compile([far], { syms: { m: sV } }).per[0], fx2 = pf.top.flat().map((q) => q[0]);
  ok(Math.min(...fx2) < -150 && Math.max(...fx2) > 150, '離れた形の実体：両側を1つの形として縫う');
}
// v0.14：軸の近くの点をつなぐ（結合）。軸から 1mm 手前で止まった半分の形 → 2mm 以内なのでつながって1つの輪
{
  const half = [[10, -50], [300, -50], [300, 50], [10, 50]];
  const w = ES.sym.symRings([half], sV), wb = w && G.bboxOf(w[0]);
  ok(w && w.length === 1 && Math.abs(wb.x0 + 300) < 0.1 && Math.abs(area(w) - 600 * 100) < 1, `軸の 1mm 手前の形も、つないで1つの輪（${w && w.length}・面積 ${w && area(w).toFixed(0)}）`);
  ok(ES.sym.symRings([half], { ...sV, merge: false }) === null, '「つなぐ」を切ると、離れた2つの形のまま（縫い目ごと写す）');
  ok(ES.sym.symRings([half], { ...sV, mergeDist: 0.5 }) === null, 'つなぐ距離 0.5mm なら 1mm 離れた形はつながない');
  const L1 = ES.model.parseD('M15,-100 C80,-100 120,0 80,60 L15,100');
  ok(ES.sym.symPaths(L1, sV).length === 1, 'ひらいた線：端が 1.5mm 手前でもつないで1本');
  ok(ES.sym.symPaths(L1, { ...sV, merge: false }).length === 2, '「つなぐ」を切ると、線は2本のまま');
  // 縫い方は対称ごとの設定が優先（ブロックの古い設定より）
  const far = ES.model.makeBlock('fill', { id: 'far2', paths: [{ closed: true, nodes: [[100, 100], [200, 100], [200, 180]].map(([x, y]) => G.mkNode(x, y)) }], sym: 'm2', symStitch: 'auto' });
  ES.stitch.clearCache(); const pf = ES.stitch.compile([far], { syms: { m2: { ...sV, stitch: 'solid' } } }).per[0];
  ok(pf.top.length >= 1, '対称の「縫い方：実体」がブロックに効く');
}
// v0.14.1：縫い目ごと写すとき、写しの下縫いが本縫いのあと（最後）に回っていた。下縫いを全部縫ってから本縫い
{
  const leaf = ES.model.makeBlock('fill', { id: 'leafM', paths: [{ closed: true, nodes: [[60, -150], [260, -150], [260, 150], [60, 150]].map(([x, y]) => G.mkNode(x, y)) }], sym: 'mm', ul: 'tatami' });
  ES.stitch.clearCache(); const R2 = ES.stitch.compile([leaf], { syms: { mm: { ...sV, stitch: 'mirror' } } }), pp = R2.per[0];
  ok(pp.ul.length >= 2 && pp.ul.some((r) => r.some((q) => q[0] < 0)) && pp.ul.some((r) => r.some((q) => q[0] > 0)), '写しの下縫いも下縫いとして扱う（元と写しの両側）');
  // 縫う順：最後の下縫いの針が、最初の本縫いの針より前
  const seq = R2.design.colors[0].runs.flat(), lastUl = pp.ul[pp.ul.length - 1], firstTop = pp.top[0][1] || pp.top[0][0];
  const iU = seq.findIndex((q) => q[0] === lastUl[lastUl.length - 1][0] && q[1] === lastUl[lastUl.length - 1][1]), iT = seq.findIndex((q) => q[0] === firstTop[0] && q[1] === firstTop[1]);
  ok(iU >= 0 && iT >= 0 && iU < iT, `写しの下縫いは本縫いより先に縫う（下縫いの最後 ${iU} < 本縫いの最初 ${iT}）`);
}
// v0.15：マニュアルパンチの帯にミラー。端が軸に触れていれば左右のふちを軸でつないで1本の帯に、触れていなければ帯ごと写す
{
  const rail = (pts) => ({ closed: false, nodes: pts.map(([x, y]) => G.mkNode(x, y)) });
  // 軸 x=0 の左側の帯（右端が軸から 1mm の所）
  const band = ES.model.makeBlock('punch', { id: 'band', paths: [rail([[-400, -50], [-200, -60], [-10, -60]]), rail([[-400, 30], [-200, 20], [-10, 20]])], sym: 'mb' });
  const j = ES.sym.symPunch(band.paths, sV);
  ok(j && j.length === 2 && j[0].nodes.length === 5 && j[1].nodes.length === 5 && !j[0].closed, `帯の端が軸に触れていると、左右のふちが軸でつながる（ふちの点 ${j && j[0].nodes.length}）`);
  ES.stitch.clearCache(); const pb = ES.stitch.compile([band], { syms: { mb: sV } }).per[0], xs = pb.top.flat().map((q) => q[0]);
  ok(Math.min(...xs) < -380 && Math.max(...xs) > 380 && pb.top.length <= 2, `1本の帯として両側まで縫う（${(Math.min(...xs) / 10).toFixed(1)}〜${(Math.max(...xs) / 10).toFixed(1)}mm・run ${pb.top.length}）`);
  const ring = ES.stitch.ringsOf({ kind: 'punch', paths: j })[0];
  ok(ring && Math.abs(G.ringArea(ring)) > 2 * 0.9 * Math.abs(G.ringArea(ES.stitch.ringsOf(band)[0])), '帯の形（左右のふちで囲んだ形）も両側に広がる');
  // 軸から離れた帯：帯ごと写す
  const far = ES.model.makeBlock('punch', { id: 'bandF', paths: [rail([[-400, -50], [-200, -60]]), rail([[-400, 30], [-200, 20]])], sym: 'mb' });
  ok(ES.sym.symPunch(far.paths, sV) === null, '軸から離れた帯はつながない');
  ES.stitch.clearCache(); const pf2 = ES.stitch.compile([far], { syms: { mb: sV } }).per[0], xf = pf2.top.flat().map((q) => q[0]);
  ok(Math.min(...xf) < -380 && Math.max(...xf) > 380 && !xf.some((x) => Math.abs(x) < 150), '軸から離れた帯は、帯ごと反対側に写して縫う');
}
console.log(fail ? `失敗 ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
