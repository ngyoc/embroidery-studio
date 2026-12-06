// オートパンチ（js/autopunch.js）の確認
// 合成した画像（白い背景に赤い円・穴あきの青い四角・黒い細い線・緑の細い弧・ごみの点）と、tests/fixtures/bird.png で動かす
// 使い方: node tests/engine/autopunch.js [出力SVGのパス]
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'model', 'stitch', 'pes', 'threads', 'raster', 'autopunch'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const ES = globalThis.ES, G = ES.geom, MM = 10;
let fail = 0;
const check = (ok, msg) => { console.log((ok ? 'OK  ' : 'NG  ') + msg); if (!ok) fail++; };

// ---- 合成画像：4倍で描いて縮める（ふちに中間色のにじみができる） ----
function synth(W, H, shapes, noise) {
  const S = 4, px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const X = x + (sx + 0.5) / S, Y = y + (sy + 0.5) / S; let c = [255, 255, 255];
      for (const s of shapes) if (s.hit(X, Y)) c = s.c;
      r += c[0]; g += c[1]; b += c[2];
    }
    const i = (y * W + x) * 4; px[i] = r / S / S; px[i + 1] = g / S / S; px[i + 2] = b / S / S; px[i + 3] = 255;
  }
  // ごみ：ところどころに 1〜3 ピクセル角の緑の点（minArea より小さいので消えるはず）
  if (noise) { let a = 12345; const rnd = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; };
    for (let k = 0; k < 120; k++) { const x = Math.floor(rnd() * (W - 3)), y = Math.floor(rnd() * (H - 3)), n = 1 + Math.floor(rnd() * 3);
      for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) { const i = ((y + dy) * W + x + dx) * 4; px[i] = 20; px[i + 1] = 160; px[i + 2] = 40; } } }
  return { w: W, h: H, px };
}
const segDist = (X, Y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(X - a[0] - dx * t, Y - a[1] - dy * t); };
// 500x400 ピクセルを 100x80mm に置く（5 ピクセル = 1mm）
const W = 500, H = 400, u = { x: -500, y: -400, w: 1000, h: 800 }, PPM = 5;
const SH = [
  { nm: '赤い円', c: [220, 30, 40], hit: (x, y) => Math.hypot(x - 120, y - 140) < 80 && !(Math.abs(x - 150) < 1.5 && Math.abs(y - 140) < 1.5) },   // 小さい穴（3px）は埋まるはず
  { nm: '青い四角', c: [30, 60, 200], hit: (x, y) => x > 290 && x < 430 && y > 50 && y < 190 && !(x > 340 && x < 380 && y > 100 && y < 140) },   // 40px（8mm）の穴は残る
  { nm: '黒い線', c: [15, 15, 15], hit: (x, y) => segDist(x, y, [50, 300], [450, 330]) < 4 },                                            // 幅 8px＝1.6mm
  { nm: '緑の弧', c: [40, 150, 60], hit: (x, y) => { const r = Math.hypot(x - 250, y - 420); return Math.abs(r - 150) < 3.5 && y < 330 && x > 150 && x < 350; } },  // 幅 7px＝1.4mm
];
const img = synth(W, H, SH, true);
const area = (b) => { const rs = ES.stitch.ringsOf(b); return Math.abs(rs.reduce((s, r) => s + G.ringArea(r), 0)) / (MM * MM); };   // 穴は向きが逆なので差し引かれる
const evenoddArea = (b) => { const rs = ES.stitch.ringsOf(b), bb = G.bboxOfRings(rs); let n = 0; const st = 4; for (let y = bb.y0; y < bb.y1; y += st) for (let x = bb.x0; x < bb.x1; x += st) if (G.inside([x, y], rs)) n++; return n * st * st / (MM * MM); };
const lab = (rgb) => ES.threads.toLab(rgb);
const hueOf = (no) => { const L = lab(ES.threads.TH[no].rgb); return { L: L[0], a: L[1], b: L[2] }; };

console.log('== 合成画像（500x400px、100x80mm） ==');
const r1 = ES.autopunch.run(img, u, {});
console.log(`  ${r1.stats.ms}ms / 色 ${r1.stats.colors}（縫う ${r1.stats.stitched}） / ブロック ${r1.stats.blocks}（面 ${r1.stats.tatami}・サテン ${r1.stats.satin}） / にじみ色 ${r1.stats.fringe} / 混ぜた画素 ${r1.stats.mergedPx}`);
r1.palette.forEach((p) => console.log(`  色 ${p.hex} → 糸 ${p.c} ${p.nm}  ${p.area}mm²${p.bg ? '（背景）' : ''}${p.skip ? '（縫わない）' : ''}`));
r1.blocks.forEach((b) => console.log(`  ブロック ${b.nm} kind=${b.kind} type=${b.type} 糸=${b.c} パス${b.paths.length} 向き線${b.dirs ? b.dirs.length : 0} 面積 ${area(b).toFixed(0)}mm²`));
check(r1.palette.length >= 5 && r1.palette.length <= 6, `色数が 5〜6（背景・赤・青・黒・緑。にじみ色は消える）：${r1.palette.length}`);
check(r1.palette[0].bg && r1.palette[0].skip, '一番多い色は背景で、縫わない');
check(!r1.blocks.some((b) => hueOf(b.c).L > 90), '白い背景のブロックがない');
check(r1.blocks.length === 4, `ブロックは4つ（赤・青の面、黒・緑のサテン）：${r1.blocks.length}`);
check(r1.blocks.every((b) => b.kind === 'fill' && b.id && b.nm), 'すべて fill のブロックで id と名前がある');
const by = (f) => r1.blocks.find((b) => f(hueOf(b.c)));
const red = by((h) => h.a > 40 && h.b > 15), blue = by((h) => h.b < -30), black = by((h) => h.L < 25), green = by((h) => h.a < -20 && h.L > 25);
check(!!red && red.type === 'tatami', `赤い円 → 赤系の糸の面（${red && red.c}）`);
check(!!blue && blue.type === 'tatami', `青い四角 → 青系の糸の面（${blue && blue.c}）`);
check(!!black && black.type === 'satin', `黒い細い線 → 黒系の糸のサテン（${black && black.c}）`);
check(!!green && green.type === 'satin', `緑の細い弧 → 緑系の糸のサテン（${green && green.c}）`);
if (red) { const a = area(red), want = Math.PI * 16 * 16; check(Math.abs(a - want) / want < 0.05 && red.paths.length === 1, `赤い円の面積 ${a.toFixed(0)}mm²（正しくは ${want.toFixed(0)}）・小さい穴は埋まってパス1本`); }
if (blue) { const a = evenoddArea(blue), want = 28 * 28 - 8 * 8; check(Math.abs(a - want) / want < 0.05 && blue.paths.length === 2, `青い四角の面積 ${a.toFixed(0)}mm²（穴を除いて ${want}）・穴もパスに入る（${blue.paths.length}本）`); }
// 黒い線は緑の弧と交わる所で2つに分かれる。面積は色分けした画素の面積と比べる
if (black) { const a = area(black), want = r1.palette.find((p) => p.c === black.c).area; check(Math.abs(a - want) / want < 0.08 && black.paths.length === 2, `黒い線の面積 ${a.toFixed(0)}mm²（画素では ${want}）・弧で2つに分かれる`); }
if (green) { const a = area(green), want = r1.palette.find((p) => p.c === green.c).area; check(Math.abs(a - want) / want < 0.1, `緑の弧の面積 ${a.toFixed(0)}mm²（画素では ${want}）`); }
check(r1.blocks[0] === red && r1.blocks[1] === blue, '面積の大きい順（赤→青→細部）');
// 面の向き線：45° の1本
check(red && red.dirs.length === 1 && Math.abs(Math.atan2(red.dirs[0][3][1] - red.dirs[0][0][1], red.dirs[0][3][0] - red.dirs[0][0][0]) * 180 / Math.PI - 45) < 0.01 && red.dirsAuto === true, '面の向き線は 45° の1本（dirsAuto）');
// 縫い目にする
ES.stitch.clearCache();
const t1 = Date.now(), c1 = ES.stitch.compile(r1.blocks);
c1.per.forEach((p) => { const b = r1.blocks.find((x) => x.id === p.id); check(p.count > 20, `縫い目ができる：${b.nm} ${p.count}針`); });
console.log(`  縫い目 ${c1.count}針 ${Date.now() - t1}ms`);
// サテンは線を横切って縫う（針の長さ ≒ 線の幅。線に沿って縫っていたら長くなる）
for (const [b, wmm] of [[black, 1.6], [green, 1.4]]) {
  if (!b) continue;
  const g = c1.per.find((p) => p.id === b.id), L = [];
  g.top.forEach((run) => { for (let i = 1; i < run.length; i++) L.push(G.dist(run[i - 1], run[i]) / MM); });
  L.sort((a, b2) => a - b2); const med = L[Math.floor(L.length / 2)];
  check(med > wmm * 0.6 && med < wmm * 1.6, `${b.nm}：針の長さの中央値 ${med.toFixed(2)}mm（線の幅 ${wmm}mm）`);
  // 線の芯がちゃんと縫われている
  const rs = ES.stitch.ringsOf(b), pts = [].concat(...g.top.map((r) => G.resample(r, 3, false))); let ins = 0, cov = 0;
  const bb = G.bboxOfRings(rs); for (let y = bb.y0; y < bb.y1; y += 5) for (let x = bb.x0; x < bb.x1; x += 5) { if (!G.inside([x, y], rs)) continue; ins++; if (pts.some((p) => Math.abs(p[0] - x) < 6 && Math.abs(p[1] - y) < 6)) cov++; }
  check(cov / ins > 0.9, `${b.nm}：埋まり ${(cov / ins * 100).toFixed(1)}%`);
}
// 青い四角の穴には針が落ちない
if (blue) { const g = c1.per.find((p) => p.id === blue.id), hole = (p) => p[0] > -500 + 342 * 2 && p[0] < -500 + 378 * 2 && p[1] > -400 + 102 * 2 && p[1] < -400 + 138 * 2;
  const n = g.top.concat(g.ul).reduce((s, run) => s + run.filter(hole).length, 0); check(n === 0, `青い四角の穴に落ちる針 ${n}`); }

// 同じ設定なら毎回同じ結果
const r1b = ES.autopunch.run(img, u, {}), sig = (r) => JSON.stringify(r.blocks.map((b) => [b.c, b.type, b.paths]));
check(sig(r1) === sig(r1b), '同じ設定なら毎回同じ結果');
// 縁取り：面ごとに走り縫いの線。色は一番暗い色（黒）
const r2 = ES.autopunch.run(img, u, { outline: true });
const lines = r2.blocks.filter((b) => b.kind === 'line');
check(lines.length === 2 && lines.every((b) => b.type === 'run' && b.c === black.c) && r2.blocks.indexOf(lines[0]) >= r2.blocks.length - 2, `縁取り：面2つに線2本、黒、最後に縫う（${lines.map((b) => b.c).join(',')}）`);
const r2s = ES.autopunch.run(img, u, { outline: true, outlineColor: 'same' });
check(r2s.blocks.filter((b) => b.kind === 'line').every((b) => r2s.blocks.some((f) => f.kind === 'fill' && f.c === b.c)), '縁取りの色「面と同じ」');
ES.stitch.clearCache(); const c2 = ES.stitch.compile(r2.blocks); check(c2.per.every((p) => p.count > 0), '縁取りの線にも縫い目ができる');
// 使わない色・背景も縫う・サテンにしない
const r3 = ES.autopunch.run(img, u, { skip: [blue.c] });
check(!r3.blocks.some((b) => b.c === blue.c) && r3.blocks.length === 3, '使わない色（青）を除ける');
const r4 = ES.autopunch.run(img, u, { skipBg: false });
check(r4.blocks.length === 5 && r4.blocks[0].c === r4.palette[0].c, '背景も縫う設定なら、背景が最初の面になる');
const r5 = ES.autopunch.run(img, u, { satinUnder: 0 });
check(r5.blocks.every((b) => b.type === 'tatami'), 'satinUnder=0 ならサテンにしない');
// 色数を減らす：2色なら背景と、もう1色だけ
const r6 = ES.autopunch.run(img, u, { colors: 2 });
check(r6.palette.length === 2 && r6.blocks.filter((b) => b.kind === 'fill').length >= 1, `色数 2：パレット ${r6.palette.length}色`);
// ごみの点は残らない（minArea を 0 近くにすると残る）
const r7 = ES.autopunch.run(img, u, { minArea: 0.01 });
const g7 = r7.blocks.filter((b) => b.c === green.c).reduce((s, b) => s + b.paths.length, 0), g1 = r1.blocks.filter((b) => b.c === green.c).reduce((s, b) => s + b.paths.length, 0);
check(g1 === 1 && g7 > 10, `ノイズ除去：緑のパス ${g1}本（minArea 0.01mm² なら ${g7}本）`);

// ---- 長辺 1000px の時間 ----
{
  const W2 = 1000, H2 = 800, k = 2, img2 = synth(W2, H2, SH.map((s) => ({ ...s, hit: (x, y) => s.hit(x / k, y / k) })), true);
  const t = Date.now(), r = ES.autopunch.run(img2, u, {}), ms = Date.now() - t;
  check(ms < 4000 && r.blocks.length === 4, `合成画像 1000x800px：${ms}ms・ブロック ${r.blocks.length}`);
}

// ---- tests/fixtures/bird.png（平塗りの鳥） ----
function readPNG(file) {
  const buf = fs.readFileSync(file); let p = 8, w, h, ct, bd; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bd = data[8]; ct = data[9]; if (data[12]) throw new Error('インターレースの PNG は読めません'); }
    else if (type === 'IDAT') idat.push(data); else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || (ct !== 2 && ct !== 6)) throw new Error('8ビットの RGB・RGBA だけ読めます');
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = new Uint8ClampedArray(w * h * 4), prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; out[o] = cur[x * bpp]; out[o + 1] = cur[x * bpp + 1]; out[o + 2] = cur[x * bpp + 2]; out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255; }
    prev.set(cur);
  }
  return { w, h, px: out };
}
console.log('== tests/fixtures/bird.png（840px を 84mm に置く） ==');
const bird = readPNG(path.join(ROOT, 'tests', 'fixtures', 'bird.png')), ub = { x: -420, y: -420, w: 840, h: 840 };
let rb;
for (const n of [6, 10, 12]) {
  const t = Date.now(); const r = ES.autopunch.run(bird, ub, { colors: n }); const ms = Date.now() - t;
  ES.stitch.clearCache(); const t2 = Date.now(), c = ES.stitch.compile(r.blocks), ms2 = Date.now() - t2;
  console.log(`  色数 ${n}：${ms}ms / 色 ${r.stats.colors}（縫う ${r.stats.stitched}・にじみ色 ${r.stats.fringe}） / ブロック ${r.stats.blocks}（面 ${r.stats.tatami}・サテン ${r.stats.satin}） / ${c.count}針・色替え ${c.colorChanges} / 縫い目 ${ms2}ms`);
  check(ms < 3000, `鳥・色数 ${n}：${ms}ms で終わる`);
  check(c.per.every((p) => p.count > 0), `鳥・色数 ${n}：すべてのブロックに縫い目がある`);
  if (n === 12) rb = r;
}
rb.palette.forEach((p) => console.log(`  色 ${p.hex} → 糸 ${p.c} ${p.nm}  ${p.area}mm²${p.bg ? '（背景）' : ''}  ブロック ${p.blocks}`));
rb.blocks.forEach((b) => console.log(`  ブロック ${b.nm} type=${b.type} パス${b.paths.length}`));
// 鳥の色（紺のふち・橙の体・茶の羽・黄緑の葉・黒い目 など）が出ている
const has = (f) => rb.blocks.some((b) => f(hueOf(b.c)));
check(has((h) => h.L < 30), '鳥：黒い目か紺のふちがある');
check(has((h) => h.a > 15 && h.b > 40), '鳥：橙の体がある');
check(has((h) => h.a < -20), '鳥：緑の葉がある');
check(rb.palette.every((p) => !ES.threads.TH[p.c].special), '鳥：アップリケ用の特別色は選ばない');
check(rb.blocks.length >= 7, `鳥：ブロック ${rb.blocks.length}（7以上）`);

// プレビュー SVG（合成画像と鳥を横に並べる）
const outPath = process.argv[2];
if (outPath) {
  const svgOf = (blocks, ox) => { ES.stitch.clearCache(); const c = ES.stitch.compile(blocks); let s = '';
    c.design.colors.forEach((col) => { const t = ES.threads.TH[col.c]; col.runs.forEach((run) => { s += `<path d="M${run.map((p) => (p[0] + ox).toFixed(1) + ',' + p[1].toFixed(1)).join('L')}" fill="none" stroke="${t ? t.hex : '#888'}" stroke-width="1.4" stroke-linejoin="round"/>`; }); });
    return s; };
  const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-520 -520 2000 1040" width="2000" height="1040"><rect x="-520" y="-520" width="2000" height="1040" fill="#f3efe6"/>${svgOf(r2.blocks, 0)}${svgOf(rb.blocks, 960)}</svg>`;
  fs.writeFileSync(outPath, s); console.log('SVG:', outPath);
}
console.log(fail ? `NG ${fail}件` : 'すべて OK');
process.exit(fail ? 1 : 0);
