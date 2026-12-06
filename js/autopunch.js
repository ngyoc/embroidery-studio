// オートパンチ：下絵の画像をまるごと色分けして、刺繍のブロックを自動で作る（刺しゅうPRO のオートパンチにあたる）
// DOM に触らない計算だけ。Node でも動く。使うもの：ES.geom、ES.raster（traceMask・loopsToPaths・fromPx）、ES.threads、ES.model
//
// 流れ
//   1. 色分け：画素を 32 段階×3 の箱にまとめ、Lab 色空間で k-means（k-means++ の初期化。乱数は種つきで毎回同じ）
//   2. ふちのにじみ色（2色の中間で、ほぼ境目にしかない色）を消して、近い色へ振り直す
//   3. ノイズ除去：1ピクセル幅のすじを均し、minArea より小さいかけら（小さい穴も）をまわりの色に混ぜる
//   4. 背景（画像のふちに一番多く触れている色）と「使わない色」を除く
//   5. 色ごとに、つながった島を「太い（タタミ）」と「細い（サテン）」に分け、輪郭をたどってパスにする
//   6. 面積の大きい色から順にブロックにする。outline なら各面のふちに走り縫いの線も作る
'use strict';
(function (root) {
  const ES = root.ES = root.ES || {};
  const MM = 10;

  // 既定の設定（画面のダイアログの初期値にも使う）
  const DEFAULTS = {
    colors: 6,            // 最大の色数（背景も1色に数える。2〜16）
    minArea: 4,           // これより小さいかけら（mm²）は捨てて、まわりの色に混ぜる。小さい穴も同じ扱いで埋まる
    skipBg: true,         // 背景（画像のふちに一番多く触れている色）は縫わない
    skip: [],             // 使わない色（糸番号の配列。palette[].c と同じもの）
    outline: false,       // 各面のふちに走り縫いの線ブロックも作る
    outlineColor: 'dark', // 'dark'（いちばん暗い色。暗い色が無ければ 900 クロ）／'same'（面と同じ色）／糸番号
    detail: 1.0,          // 輪郭をなめらかにする度合い（mm）。大きいほど角が丸く、点が少ない
    satinUnder: 3,        // 幅がこの mm 未満の細い面はサテンにする（0 ならサテンにしない）
    seed: 1,              // 乱数の種（同じ種なら毎回同じ結果）
    autoSatinW: 0,        // 太い面でも、いちばん太い所の幅がこの mm 以下ならサテン（形に沿う）にする（0 なら使わない）
    blockProps: null,     // 面のブロックに足す設定（例：布に合わせた { density, pull }）
  };

  // ---- 色の変換（sRGB → Lab） ----
  const linOf = (v) => { const c = v / 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  function labOf(r, g, b) {
    const R = linOf(r), Gg = linOf(g), B = linOf(b);
    let x = (R * 0.4124 + Gg * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + Gg * 0.7152 + B * 0.0722, z = (R * 0.0193 + Gg * 0.1192 + B * 0.9505) / 1.08883;
    const t = (v) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116; x = t(x); y = t(y); z = t(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  // 種つきの乱数（mulberry32）
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---- 1. 色の箱（RGB 各 5 ビット）にまとめる ----
  // 戻り値：binOf（画素→箱の番号）、箱ごとの重み・平均色・Lab
  function binColors(img) {
    const { w, h, px } = img, N = w * h, binOf = new Uint16Array(N);
    const cnt = new Uint32Array(32768), sr = new Float64Array(32768), sg = new Float64Array(32768), sb = new Float64Array(32768);
    for (let i = 0; i < N; i++) {
      let r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; const a = px[i * 4 + 3];
      if (a < 255) { const k = a / 255; r = r * k + 255 * (1 - k); g = g * k + 255 * (1 - k); b = b * k + 255 * (1 - k); } // 透明は白の上に置いた色
      const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      binOf[i] = k; cnt[k]++; sr[k] += r; sg[k] += g; sb[k] += b;
    }
    const bins = [];   // { k, w, rgb, lab }
    const idx = new Int32Array(32768).fill(-1);
    for (let k = 0; k < 32768; k++) {
      if (!cnt[k]) continue;
      const rgb = [sr[k] / cnt[k], sg[k] / cnt[k], sb[k] / cnt[k]];
      idx[k] = bins.length; bins.push({ k, w: cnt[k], rgb, lab: labOf(rgb[0], rgb[1], rgb[2]) });
    }
    for (let i = 0; i < N; i++) binOf[i] = idx[binOf[i]];
    return { binOf, bins };
  }

  // ---- 重みつき k-means（Lab）。初期化は貪欲な k-means++（候補をいくつか引いて一番良いものを選ぶ） ----
  function kmeans(bins, k, seed) {
    const n = bins.length, rand = rng(seed);
    k = Math.max(1, Math.min(k, n));
    const cen = [], D = new Float64Array(n).fill(Infinity);
    // 最初の中心：一番多い色（箱）
    let first = 0; for (let i = 1; i < n; i++) if (bins[i].w > bins[first].w) first = i;
    const addCenter = (lab) => { cen.push(lab.slice()); for (let i = 0; i < n; i++) { const d = d2(bins[i].lab, lab); if (d < D[i]) D[i] = d; } };
    addCenter(bins[first].lab);
    const trials = 2 + Math.floor(Math.log(k));
    while (cen.length < k) {
      let tot = 0; for (let i = 0; i < n; i++) tot += bins[i].w * D[i];
      if (tot <= 0) break;   // 色がもう無い
      let best = -1, bestCost = Infinity;
      for (let t = 0; t < trials; t++) {
        let r = rand() * tot, c = 0;
        for (; c < n - 1; c++) { r -= bins[c].w * D[c]; if (r <= 0) break; }
        let cost = 0; const L = bins[c].lab;
        for (let i = 0; i < n; i++) cost += bins[i].w * Math.min(D[i], d2(bins[i].lab, L));
        if (cost < bestCost) { bestCost = cost; best = c; }
      }
      addCenter(bins[best].lab);
    }
    // ロイドの反復
    const asg = new Int32Array(n).fill(-1);
    for (let it = 0; it < 60; it++) {
      let moved = 0;
      for (let i = 0; i < n; i++) {
        let bj = 0, bd = Infinity; for (let j = 0; j < cen.length; j++) { const d = d2(bins[i].lab, cen[j]); if (d < bd) { bd = d; bj = j; } }
        if (asg[i] !== bj) { asg[i] = bj; moved++; }
      }
      const s = cen.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < n; i++) { const b = bins[i], a = s[asg[i]]; a[0] += b.lab[0] * b.w; a[1] += b.lab[1] * b.w; a[2] += b.lab[2] * b.w; a[3] += b.w; }
      s.forEach((a, j) => { if (a[3]) cen[j] = [a[0] / a[3], a[1] / a[3], a[2] / a[3]]; });
      if (!moved) break;
    }
    return cen;
  }
  // 箱ごとに一番近い中心（使える中心だけ）
  function assignBins(bins, cen, alive) {
    const out = new Int32Array(bins.length);
    for (let i = 0; i < bins.length; i++) {
      let bj = -1, bd = Infinity; for (let j = 0; j < cen.length; j++) { if (!alive[j]) continue; const d = d2(bins[i].lab, cen[j]); if (d < bd) { bd = d; bj = j; } }
      out[i] = bj;
    }
    return out;
  }

  // ---- 画素ごとのラベル（色の番号）を作る ----
  function labelPixels(binOf, binLab, N) { const lab = new Uint8Array(N); for (let i = 0; i < N; i++) lab[i] = binLab[binOf[i]]; return lab; }

  // ---- 2. ふちのにじみ色：ほかの2色の中間にあり、ほとんどの画素が境目にあり、量が少ない色 ----
  function fringeClusters(lab, w, h, cen, alive) {
    const K = cen.length, cnt = new Float64Array(K), edge = new Float64Array(K);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, l = lab[i]; cnt[l]++;
      if ((x > 0 && lab[i - 1] !== l) || (x < w - 1 && lab[i + 1] !== l) || (y > 0 && lab[i - w] !== l) || (y < h - 1 && lab[i + w] !== l)) edge[l]++;
    }
    const out = [];
    for (let c = 0; c < K; c++) {
      if (!alive[c] || !cnt[c]) continue;
      // にじみは形のふちに沿った細い帯なので、画素の多くが境目にあり、全体に占める量は少ない
      if (edge[c] / cnt[c] < 0.6 || cnt[c] > w * h * 0.03) continue;
      // c が、ほかの2色 a・b を結ぶ線分のそばにあるか
      let between = false;
      for (let a = 0; a < K && !between; a++) for (let b = a + 1; b < K && !between; b++) {
        if (a === c || b === c || !alive[a] || !alive[b] || !cnt[a] || !cnt[b]) continue;
        const A = cen[a], B = cen[b], C = cen[c], ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
        if (L2 < 1) continue;
        const t = ((C[0] - A[0]) * ab[0] + (C[1] - A[1]) * ab[1] + (C[2] - A[2]) * ab[2]) / L2;
        if (t < 0.05 || t > 0.95) continue;
        const P = [A[0] + ab[0] * t, A[1] + ab[1] * t, A[2] + ab[2] * t], dd = Math.sqrt(d2(P, C));
        if (dd < Math.max(6, Math.sqrt(L2) * 0.2)) between = true;
      }
      if (between) out.push(c);
    }
    return out;
  }

  // ---- 3. ノイズ除去 ----
  // 1ピクセル幅のすじ：自分の色が 3x3 で3つ以下、ほかの1色が5つ以上なら、その色にする（角は残る）
  function despeckle(lab, w, h, K) {
    const out = lab.slice(), c = new Int32Array(K);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, l = lab[i];
      let own = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = lab[i + dy * w + dx]; if (v === l) own++; }
      if (own > 3) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c[lab[i + dy * w + dx]]++;
      let bv = l, bc = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = lab[i + dy * w + dx]; if (c[v] > bc) { bc = c[v]; bv = v; } }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c[lab[i + dy * w + dx]] = 0;
      if (bv !== l && bc >= 5) out[i] = bv;
    }
    return out;
  }
  // 同じ色で4方向につながった島に番号を振る。pix は島ごとに画素がまとまった並び（start[id]〜start[id+1]）
  function components(lab, w, h) {
    const N = w * h, cid = new Int32Array(N).fill(-1), st = new Int32Array(N), size = [], lbl = [];
    let n = 0;
    for (let i0 = 0; i0 < N; i0++) {
      if (cid[i0] >= 0) continue;
      const l = lab[i0]; let sp = 0, cnt = 0; st[sp++] = i0; cid[i0] = n;
      while (sp) {
        const i = st[--sp]; cnt++; const x = i % w;
        if (x > 0 && cid[i - 1] < 0 && lab[i - 1] === l) { cid[i - 1] = n; st[sp++] = i - 1; }
        if (x < w - 1 && cid[i + 1] < 0 && lab[i + 1] === l) { cid[i + 1] = n; st[sp++] = i + 1; }
        if (i >= w && cid[i - w] < 0 && lab[i - w] === l) { cid[i - w] = n; st[sp++] = i - w; }
        if (i + w < N && cid[i + w] < 0 && lab[i + w] === l) { cid[i + w] = n; st[sp++] = i + w; }
      }
      size.push(cnt); lbl.push(l); n++;
    }
    // 島ごとの画素の並び（数え上げの並べ替え）
    const start = new Int32Array(n + 1); for (let i = 0; i < N; i++) start[cid[i] + 1]++;
    for (let j = 0; j < n; j++) start[j + 1] += start[j];
    const pos = start.slice(0, n), pix = new Int32Array(N); for (let i = 0; i < N; i++) pix[pos[cid[i]]++] = i;
    return { cid, size, lbl, start, pix, n };
  }
  // minPx より小さい島を、境目を一番長く接している色にする（小さい穴もここで埋まる）
  function removeSmall(lab, w, h, minPx, K) {
    let merged = 0;
    for (let pass = 0; pass < 6; pass++) {
      const C = components(lab, w, h), order = [];
      for (let j = 0; j < C.n; j++) if (C.size[j] < minPx) order.push(j);
      if (!order.length || order.length === C.n) break;
      order.sort((a, b) => C.size[a] - C.size[b]);
      const cnt = new Int32Array(K);
      for (const j of order) {
        const l0 = lab[C.pix[C.start[j]]];
        for (let q = C.start[j]; q < C.start[j + 1]; q++) {
          const i = C.pix[q], x = i % w;
          if (x > 0 && lab[i - 1] !== l0) cnt[lab[i - 1]]++;
          if (x < w - 1 && lab[i + 1] !== l0) cnt[lab[i + 1]]++;
          if (i >= w && lab[i - w] !== l0) cnt[lab[i - w]]++;
          if (i + w < w * h && lab[i + w] !== l0) cnt[lab[i + w]]++;
        }
        let bv = -1, bc = 0; for (let c = 0; c < K; c++) { if (cnt[c] > bc) { bc = cnt[c]; bv = c; } cnt[c] = 0; }
        if (bv < 0) continue;
        for (let q = C.start[j]; q < C.start[j + 1]; q++) lab[C.pix[q]] = bv;
        merged += C.size[j];
      }
    }
    return merged;
  }

  // ---- 5. 島の太さ（距離変換：外の画素までの距離。ふちの画素が 1） ----
  function distanceMap(m, w, h) {
    const d = new Float32Array(w * h), S2 = Math.SQRT2;
    for (let i = 0; i < d.length; i++) d[i] = m[i] ? 1e9 : 0;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : d[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + S2, at(x + 1, y - 1) + S2);
    }
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x; if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + S2, at(x - 1, y + 1) + S2);
    }
    return d;
  }
  // 島1つを切り出した小さな画像（まわりに1ピクセルの余白）
  function cropComp(C, j, w) {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let q = C.start[j]; q < C.start[j + 1]; q++) { const i = C.pix[q], x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const ox = x0 - 1, oy = y0 - 1, cw = x1 - x0 + 3, ch = y1 - y0 + 3, m = new Uint8Array(cw * ch);
    for (let q = C.start[j]; q < C.start[j + 1]; q++) { const i = C.pix[q], x = i % w, y = (i - x) / w; m[(y - oy) * cw + (x - ox)] = 1; }
    return { m, ox, oy, cw, ch };
  }

  // 細い島のサテンの向き線：島の芯（距離の尾根）に沿って一定の間隔で、芯に直角な短い線を置く
  // 戻り値はピクセル座標の [中心, 向き(単位ベクトル), 半分の長さ] の並び
  // 島の芯（距離の尾根：まわり8つより距離が小さくない画素）。[x, y, 距離] の並び
  function ridgeOf(cr, dist) {
    const { cw, ch } = cr, ridge = [];
    for (let y = 1; y < ch - 1; y++) for (let x = 1; x < cw - 1; x++) {
      const i = y * cw + x, v = dist[i]; if (!v) continue;
      let top = true;
      for (let dy = -1; dy <= 1 && top; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && dist[i + dy * cw + dx] > v + 1e-6) { top = false; break; }
      if (top) ridge.push([x + 0.5, y + 0.5, v]);
    }
    return ridge;
  }
  // 島の幅（ピクセル）。typ：芯に沿った太さの 75% 点（端の丸みや交差のこぶに左右されにくい）、max：一番太い所
  function widthOf(ridge) {
    if (!ridge.length) return { typ: 0, max: 0 };
    const v = ridge.map((r) => r[2]).sort((a, b) => a - b);
    return { typ: 2 * v[Math.min(v.length - 1, Math.floor(v.length * 0.75))] - 1, max: 2 * v[v.length - 1] - 1 };
  }
  function satinGuides(cr, ridge, widthPx, pxPerMM) {
    const { cw } = cr;
    if (!ridge.length) return [];
    const pca = (pts) => {
      let mx = 0, my = 0; pts.forEach((p) => { mx += p[0]; my += p[1]; }); mx /= pts.length; my /= pts.length;
      let sxx = 0, syy = 0, sxy = 0; pts.forEach((p) => { const a = p[0] - mx, b = p[1] - my; sxx += a * a; syy += b * b; sxy += a * b; });
      const t = 0.5 * Math.atan2(2 * sxy, sxx - syy); return [Math.cos(t), Math.sin(t)];
    };
    const gap = Math.max(3, 2.5 * pxPerMM), R = Math.max(2 * widthPx, 1.5 * pxPerMM, 3), hl = Math.max(2, widthPx * 0.6), picks = [];
    // 近くの点を探すための升目（升の大きさ cs）
    const grid = (pts, cs) => { const g = new Map(); pts.forEach((p) => { const k = Math.floor(p[0] / cs) + ',' + Math.floor(p[1] / cs); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }); return g; };
    const around = (g, cs, p, r) => { const out = [], x0 = Math.floor((p[0] - r) / cs), x1 = Math.floor((p[0] + r) / cs), y0 = Math.floor((p[1] - r) / cs), y1 = Math.floor((p[1] + r) / cs);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const l = g.get(x + ',' + y); if (l) for (const q of l) if ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 <= r * r) out.push(q); }
      return out; };
    const pg = new Map();
    for (const p of ridge) {
      if (around(pg, gap, p, gap).length) continue;
      picks.push(p); const k = Math.floor(p[0] / gap) + ',' + Math.floor(p[1] / gap); if (!pg.has(k)) pg.set(k, []); pg.get(k).push(p);
    }
    const rg = grid(ridge, R);
    // 島が小さい（芯の点が少ない）ときは、島全体の向きで1本だけ
    if (picks.length === 1 || ridge.length < 4) {
      const all = []; for (let i = 0; i < cr.m.length; i++) if (cr.m[i]) all.push([i % cw + 0.5, Math.floor(i / cw) + 0.5]);
      let mx = 0, my = 0; all.forEach((p) => { mx += p[0]; my += p[1]; });
      const a = pca(all); return [[[mx / all.length, my / all.length], [-a[1], a[0]], hl]];
    }
    return picks.map((p) => {
      const near = around(rg, R, p, R);
      const a = near.length >= 3 ? pca(near) : pca(ridge);
      return [p, [-a[1], a[0]], hl];
    });
  }

  // 作品の座標の直線を、向き線の形（[p0, p1, p2, p3]）に
  function dirLine(p0, p3) { const G = ES.geom; return [p0, G.lerp(p0, p3, 1 / 3), G.lerp(p0, p3, 2 / 3), p3]; }
  // app.js の autoDir と同じ：形の外枠の中心を通る 45° の1本
  function autoDir(paths, deg = 45) {
    const G = ES.geom, rings = paths.filter((p) => p.closed).map((p) => G.flatten(p, 0.5)).filter((r) => r.length > 2);
    if (!rings.length) return null;
    const bb = G.bboxOfRings(rings), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, L = Math.hypot(bb.w, bb.h) / 2;
    const a = deg * Math.PI / 180;
    return [dirLine([cx - Math.cos(a) * L, cy - Math.sin(a) * L], [cx + Math.cos(a) * L, cy + Math.sin(a) * L])];
  }
  // 一番近い糸（threads.js と同じ CIEDE2000。アップリケ用の特別色は除く）
  const nearestThread = (rgb) => ES.threads.nearest(rgb);
  const copyPath = (p) => ({ closed: p.closed, nodes: p.nodes.map((n) => ({ ...n })) });

  // 輪郭（ピクセルの角の座標）を作品のパスに。raster.loopsToPaths とほぼ同じだが、
  // とがった角（曲がりが大きい点）はハンドルを付けずに角のまま残す（四角の角がふくらまないように）
  function loopsToPaths(loops, map, tolPx, minAreaPx) {
    const G = ES.geom, paths = [], CORNER = 50 * Math.PI / 180;
    for (const lp of loops) {
      if (Math.abs(G.ringArea(lp)) < minAreaPx) continue;
      const N = lp.length, avg = lp.map((p, i) => { const a = lp[(i - 1 + N) % N], b = lp[(i + 1) % N]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
      let pts = G.simplifyRing(avg, tolPx);
      if (pts.length < 3) continue;
      pts = pts.map(map);
      const n = pts.length, nodes = pts.map(([x, y]) => G.mkNode(x, y));
      for (let i = 0; i < n; i++) {
        const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
        const a1 = Math.atan2(c[1] - p[1], c[0] - p[0]), a2 = Math.atan2(q[1] - c[1], q[0] - c[0]);
        let turn = Math.abs(a2 - a1); if (turn > Math.PI) turn = 2 * Math.PI - turn;
        if (turn > CORNER) continue;   // 角
        // ハンドルは前後の辺の短い方に合わせる（長い辺の隣でふくらまないように）
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, k = Math.min(G.dist(p, c), G.dist(c, q)) / 3 * 0.85;
        const tx = (q[0] - p[0]) / L * k, ty = (q[1] - p[1]) / L * k, nd = nodes[i];
        nd.ix = c[0] - tx; nd.iy = c[1] - ty; nd.ox = c[0] + tx; nd.oy = c[1] + ty; nd.smooth = true;
      }
      paths.push({ closed: true, nodes });
    }
    return paths;
  }

  // ---- 本体 ----
  // img = { w, h, px }（raster.underlayPixels の戻り値）、u = 下絵（x, y, w, h は作品の座標、0.1mm）
  function run(img, u, opt = {}) {
    const t0 = Date.now(), G = ES.geom, R = ES.raster, TH = ES.threads;
    const o = { ...DEFAULTS, ...opt };
    o.colors = Math.max(2, Math.min(16, Math.round(o.colors || DEFAULTS.colors)));
    const { w, h } = img, N = w * h;
    const pxPerMM = Math.sqrt((w / (u.w / MM)) * (h / (u.h / MM)));   // 1mm あたりの画素数
    const mm2PerPx = (u.w / MM / w) * (u.h / MM / h);
    const minPx = Math.max(1, Math.round((o.minArea || 0) / mm2PerPx));
    const map = R.fromPx(u, img);

    // 1. 色分け
    const { binOf, bins } = binColors(img);
    const cen = kmeans(bins, o.colors, o.seed), K = cen.length, alive = cen.map(() => true);
    let binLab = assignBins(bins, cen, alive), lab = labelPixels(binOf, binLab, N);
    // 2. ふちのにじみ色を消す
    let fr = fringeClusters(lab, w, h, cen, alive);
    if (fr.length >= K - 1) fr = [];   // ほとんどが「にじみ」に見える画像（色の帯が細かい）では消さない
    if (fr.length) { fr.forEach((c) => { alive[c] = false; }); binLab = assignBins(bins, cen, alive); lab = labelPixels(binOf, binLab, N); }
    // 3. ノイズ除去
    lab = despeckle(lab, w, h, K);
    const merged = removeSmall(lab, w, h, minPx, K);

    // 色ごとの平均色（元の画素の色）と面積
    const sum = cen.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < N; i++) { const s = sum[lab[i]], b = bins[binOf[i]]; s[0] += b.rgb[0]; s[1] += b.rgb[1]; s[2] += b.rgb[2]; s[3]++; }
    // 4. 背景：画像のふちの画素に一番多い色
    const border = new Float64Array(K);
    for (let x = 0; x < w; x++) { border[lab[x]]++; border[lab[(h - 1) * w + x]]++; }
    for (let y = 1; y < h - 1; y++) { border[lab[y * w]]++; border[lab[y * w + w - 1]]++; }
    let bg = 0; for (let c = 1; c < K; c++) if (border[c] > border[bg]) bg = c;
    const skipSet = new Set((o.skip || []).map(String));
    const pal = [];
    for (let c = 0; c < K; c++) {
      const s = sum[c]; if (!s[3]) continue;
      const rgb = [Math.round(s[0] / s[3]), Math.round(s[1] / s[3]), Math.round(s[2] / s[3])], t = nearestThread(rgb);
      pal.push({ id: c, rgb, hex: TH.hex(rgb), c: t.no, nm: t.nm, area: +(s[3] * mm2PerPx).toFixed(1), px: s[3], bg: c === bg, skip: (o.skipBg && c === bg) || skipSet.has(t.no), L: labOf(rgb[0], rgb[1], rgb[2])[0], blocks: 0 });
    }
    pal.sort((a, b) => b.px - a.px);

    // 5. 島を太い・細いに分け、色ごとにまとめて輪郭をたどる
    const C = components(lab, w, h);
    const tolPx = Math.max(0.8, 0.3 * (o.detail || 1) * pxPerMM), minLoopPx = Math.max(4, minPx * 0.5);
    const satinW = (o.satinUnder || 0) * pxPerMM;
    // 島の集まりを1つのマスクにして輪郭をたどる（集まりの外枠だけ切り出す）
    const traceGroup = (ids) => {
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (const j of ids) for (let q = C.start[j]; q < C.start[j + 1]; q++) { const i = C.pix[q], x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const ox = x0 - 1, oy = y0 - 1, cw = x1 - x0 + 3, ch = y1 - y0 + 3, m = new Uint8Array(cw * ch);
      for (const j of ids) for (let q = C.start[j]; q < C.start[j + 1]; q++) { const i = C.pix[q], x = i % w, y = (i - x) / w; m[(y - oy) * cw + (x - ox)] = 1; }
      const loops = R.traceMask(m, cw, ch);
      return loopsToPaths(loops, (p) => map([p[0] + ox, p[1] + oy]), tolPx, minLoopPx);
    };
    const blocks = [], outlines = [];
    const darkest = pal.filter((p) => !p.skip).sort((a, b) => a.L - b.L)[0];
    const lineColor = (face) => o.outlineColor === 'same' ? face.c
      : o.outlineColor && o.outlineColor !== 'dark' ? String(o.outlineColor)
        : darkest && darkest.L < 35 ? darkest.c : '900';
    let nSatin = 0, nTatami = 0;
    for (const p of pal) {
      if (p.skip) continue;
      const thick = [], thin = [], guides = [];
      for (let j = 0; j < C.n; j++) {
        if (C.lbl[j] !== p.id) continue;
        if (C.size[j] < minPx) continue;   // 混ぜきれなかった小さなかけら（画像全体が1色など）は飛ばす
        if (satinW > 0) {
          const cr = cropComp(C, j, w), dist = distanceMap(cr.m, cr.cw, cr.ch);
          const ridge = ridgeOf(cr, dist), wd = widthOf(ridge);
          // サテンにするのは、ふつうの所の幅が satinUnder 未満で、一番太い所もサテンの限度（7mm）未満の島
          if (ridge.length && wd.typ < satinW && wd.max < 7 * pxPerMM) {
            thin.push(j);
            satinGuides(cr, ridge, wd.typ, pxPerMM).forEach(([c0, d, hl]) => {
              const a = [c0[0] + cr.ox - d[0] * hl, c0[1] + cr.oy - d[1] * hl], b = [c0[0] + cr.ox + d[0] * hl, c0[1] + cr.oy + d[1] * hl];
              guides.push(dirLine(map(a), map(b)));
            });
            continue;
          }
        }
        thick.push(j);
      }
      if (thick.length) {
        const paths = traceGroup(thick);
        if (paths.length) {
          const b = ES.model.makeBlock('fill', { nm: `${p.nm}（面）`, c: p.c, ap: pal.indexOf(p), paths, ...(o.blockProps || {}) });
          b.dirs = autoDir(paths); b.dirsAuto = true;
          const as = o.autoSatinW > 0 ? ES.stitch.autoSatinProps(b, o.autoSatinW) : null; if (as) Object.assign(b, as);   // 細い面はサテン（形に沿う）
          blocks.push(b); p.blocks++; if (as) nSatin++; else nTatami++;
          if (o.outline) {
            const lb = ES.model.makeBlock('line', { nm: `${p.nm}のふち`, type: 'run', ap: pal.indexOf(p), apLine: true, c: lineColor(p), paths: paths.map(copyPath) });
            outlines.push(lb);
          }
        }
      }
      if (thin.length) {
        const paths = traceGroup(thin);
        if (paths.length) {
          // 向き線：島ごとに芯に直角な短い線。2本以上なら、縫い目は近い線の向きに沿って流れる（stitch.js の流線）
          const b = ES.model.makeBlock('fill', { nm: `${p.nm}（サテン）`, type: 'satin', c: p.c, ap: pal.indexOf(p), paths, ...(o.blockProps || {}) });
          b.dirs = guides.length ? guides : autoDir(paths); b.dirsAuto = !guides.length;
          if (o.autoSatinW > 0) { b.satinFlow = 'shape'; b.dirs = autoDir(paths); b.dirsAuto = true; }   // 形に沿う（向き線は横木になるので使わない）
          blocks.push(b); p.blocks++; nSatin++;
        }
      }
    }
    // 線は面をすべて縫ったあと。同じ色の線は続けて縫う（色替えを減らす）
    outlines.sort((a, b) => (a.c < b.c ? -1 : a.c > b.c ? 1 : 0));
    blocks.push(...outlines);
    const palette = pal.map(({ id, L, px, ...rest }) => rest);
    return { blocks, palette, stats: { ms: Date.now() - t0, w, h, pxPerMM: +pxPerMM.toFixed(2), clusters: K, fringe: fr.length, mergedPx: merged, colors: palette.length, stitched: palette.filter((q) => !q.skip).length, blocks: blocks.length, tatami: nTatami, satin: nSatin, outline: outlines.length } };
  }

  ES.autopunch = { run, DEFAULTS };
})(typeof window !== 'undefined' ? window : globalThis);
