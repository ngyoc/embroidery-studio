// 柱として縫う面のサテン（試作。本体には組み込まない。DOM なし）
// 帯のような形（端が2つ）の輪郭から、中心線と左右のレール（ふち）を求め、横木（左右のレールの点の組）に沿って
// 柱のサテンと同じ縫い方（左右交互・外側が sp/2 進むごと・内側は1本おきに短く）で糸を渡す。
// 座標の単位は 0.1mm。ES.railsatin.build(rings, opts) → { parts, ul, top, runs }
//   rings：輪の配列（[[x,y],...]）。偶奇で塗る（三日月のように2つの帯に分かれる形も可）
//   opts.sp：同じ側の針の間隔（既定 4＝0.4mm。糸と糸の間は sp/2）  opts.maxL：針の長さの上限（既定 70）
//   opts.shorten：内側の短縮の割合（既定 0.15）  opts.rungs：ユーザーの横木 [[[x,y],[x,y]],...]（省略＝自動）
(function (root) {
  const ES = root.ES = root.ES || {};
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // ---- 升目 ----
  function raster(rings, c) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    const W = Math.ceil((x1 - x0) / c) + 5, H = Math.ceil((y1 - y0) / c) + 5, ox = x0 - c * 2.5, oy = y0 - c * 2.5, ins = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
      const y = oy + (j + 0.5) * c, xs = [];
      for (const r of rings) for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - ox) / c - 0.5)), i1 = Math.min(W - 1, Math.floor((xs[k + 1] - ox) / c - 0.5)); for (let i = i0; i <= i1; i++) ins[j * W + i] = 1; }
    }
    return { ins, W, H, ox, oy, c };
  }
  // 外（0）までの距離の2乗（升目単位）
  function edt2(ins, W, H) {
    const INF = 1e12, f = new Float64Array(W * H), out = new Float64Array(W * H), n = Math.max(W, H), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < f.length; i++) f[i] = ins[i] ? INF : 0;
    const pass = (get, put, N) => {
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < N; q++) {
        let s; for (;;) { const p = v[k]; s = ((get(q) + q * q) - (get(p) + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
        if (s <= z[k]) { v[k] = q; z[k] = -INF; z[k + 1] = INF; } else { k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      }
      k = 0; for (let q = 0; q < N; q++) { while (z[k + 1] < q) k++; const p = v[k]; put(q, (q - p) * (q - p) + get(p)); }
    };
    for (let i = 0; i < W; i++) pass((j) => f[j * W + i], (j, d) => { out[j * W + i] = d; }, H);
    const row = new Float64Array(W);
    for (let j = 0; j < H; j++) { pass((i) => out[j * W + i], (i, d) => { row[i] = d; }, W); for (let i = 0; i < W; i++) out[j * W + i] = row[i]; }
    return out;
  }
  // 帯ごとに分ける：細い所を削って（先の細い所で離れる）つながりを数え、削った分は近い帯に戻す
  function components(R, d2) {
    const { ins, W, H } = R, lab = new Int32Array(W * H).fill(-1), N4 = [1, -1, W, -W];
    let nl = 0; const sizes = [];
    for (let s = 0; s < W * H; s++) {
      if (!ins[s] || d2[s] < 2.25 || lab[s] >= 0) continue;
      const q = [s]; lab[s] = nl; let n = 0;
      while (q.length) { const a = q.pop(); n++; for (const o of N4) { const b = a + o; if (b >= 0 && b < W * H && ins[b] && d2[b] >= 2.25 && lab[b] < 0) { lab[b] = nl; q.push(b); } } }
      sizes.push(n); nl++;
    }
    let fr = []; for (let s = 0; s < W * H; s++) if (lab[s] >= 0) fr.push(s);
    while (fr.length) { const nx = []; for (const a of fr) for (const o of N4) { const b = a + o; if (b >= 0 && b < W * H && ins[b] && lab[b] < 0) { lab[b] = lab[a]; nx.push(b); } } fr = nx; }
    return { lab, n: nl, sizes };
  }
  // ---- 最短経路 ----
  function dijkstra(R, mask, src, costAt) {
    const { W, H } = R, D = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1);
    const hc = [], hi = [];
    const push = (c, i) => { let k = hc.length; hc.push(c); hi.push(i); while (k > 0) { const p = (k - 1) >> 1; if (hc[p] <= hc[k]) break; [hc[p], hc[k]] = [hc[k], hc[p]]; [hi[p], hi[k]] = [hi[k], hi[p]]; k = p; } };
    const pop = () => { const c = hc[0], i = hi[0], lc = hc.pop(), li = hi.pop(); if (hc.length) { hc[0] = lc; hi[0] = li; let k = 0; for (;;) { let m = k; const l = 2 * k + 1, r = l + 1; if (l < hc.length && hc[l] < hc[m]) m = l; if (r < hc.length && hc[r] < hc[m]) m = r; if (m === k) break; [hc[m], hc[k]] = [hc[k], hc[m]]; [hi[m], hi[k]] = [hi[k], hi[m]]; k = m; } } return [c, i]; };
    D[src] = 0; push(0, src);
    const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
    while (hc.length) {
      const [c, a] = pop(); if (c > D[a]) continue;
      const ai = a % W, aj = (a - ai) / W;
      for (const [di, dj, l] of nb) { const bi = ai + di, bj = aj + dj; if (bi < 0 || bj < 0 || bi >= W || bj >= H) continue; const b = bj * W + bi; if (!mask[b]) continue; const nc = c + l * (costAt(a) + costAt(b)) / 2; if (nc < D[b]) { D[b] = nc; prev[b] = a; push(nc, b); } }
    }
    return { D, prev };
  }
  // ---- 折れ線の道具 ----
  function resamp(pts, step) {
    const out = [pts[0]]; let acc = 0;
    for (let i = 1; i < pts.length; i++) { let a = pts[i - 1]; const b = pts[i]; let l = dist(a, b); while (acc + l >= step) { const t = (step - acc) / l; a = lerp(a, b, t); out.push(a); l = dist(a, b); acc = 0; } acc += l; }
    if (dist(out[out.length - 1], pts[pts.length - 1]) > step * 0.3) out.push(pts[pts.length - 1]); else out[out.length - 1] = pts[pts.length - 1];
    return out;
  }
  function smooth(pts, r, iters) {
    let p = pts;
    for (let t = 0; t < iters; t++) p = p.map((q, i) => { const k = Math.min(r, i, p.length - 1 - i); if (k < 1) return q; let x = 0, y = 0; for (let j = i - k; j <= i + k; j++) { x += p[j][0]; y += p[j][1]; } return [x / (2 * k + 1), y / (2 * k + 1)]; });
    return p;
  }
  function cum(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i])); return c; }
  function at(pts, c, s) {   // 折れ線の弧長 s の点
    if (s <= 0) return pts[0]; if (s >= c[c.length - 1]) return pts[pts.length - 1];
    let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    return lerp(pts[lo], pts[hi], c[hi] > c[lo] ? (s - c[lo]) / (c[hi] - c[lo]) : 0);
  }
  function nearestS(pts, c, p) {   // 点にいちばん近い折れ線上の弧長と距離
    let best = Infinity, bs = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0, q = [a[0] + dx * t, a[1] + dy * t], d = dist(p, q);
      if (d < best) { best = d; bs = c[i - 1] + (c[i] - c[i - 1]) * t; }
    }
    return { s: bs, d: best };
  }
  // 点から向きに伸ばして、いちばん近い輪郭との交点までの距離
  function rayHit(p, dir, edges) {
    let best = Infinity;
    for (const e of edges) {
      const ex = e[2] - e[0], ey = e[3] - e[1], den = dir[0] * ey - dir[1] * ex; if (Math.abs(den) < 1e-12) continue;
      const wx = e[0] - p[0], wy = e[1] - p[1], t = (wx * ey - wy * ex) / den, u = (wx * dir[1] - wy * dir[0]) / den;
      if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
    }
    return best === Infinity ? null : best;
  }
  const tangents = (pts, k) => pts.map((_, i) => { const a = pts[Math.max(0, i - k)], b = pts[Math.min(pts.length - 1, i + k)], l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });

  // 中心線で輪郭を横切る線（弦）：左右の点と中点
  function chords(pts, edges, fallbackHw) {
    const T = tangents(pts, 5);
    return pts.map((p, i) => {
      const n = [-T[i][1], T[i][0]], hl = rayHit(p, n, edges), hr = rayHit(p, [-n[0], -n[1]], edges), a = hl == null ? fallbackHw : hl, b = hr == null ? fallbackHw : hr;
      return { L: [p[0] + n[0] * a, p[1] + n[1] * a], R: [p[0] - n[0] * b, p[1] - n[1] * b], mid: [p[0] + n[0] * (a - b) / 2, p[1] + n[1] * (a - b) / 2] };
    });
  }

  // ---- 1つの帯：中心線とレール ----
  function railsOf(R, d2, lab, id, edges) {
    const { ins, W, H, ox, oy, c } = R, mask = new Uint8Array(W * H); let first = -1, dmax = 0;
    for (let s = 0; s < W * H; s++) if (ins[s] && lab[s] === id) { mask[s] = 1; if (first < 0) first = s; dmax = Math.max(dmax, d2[s]); }
    dmax = Math.sqrt(dmax);
    const far = (D) => { let bi = first, bd = -1; for (let s = 0; s < W * H; s++) if (mask[s] && D[s] < Infinity && D[s] > bd) { bd = D[s]; bi = s; } return bi; };
    const A = far(dijkstra(R, mask, first, () => 1).D), B = far(dijkstra(R, mask, A, () => 1).D);
    const { prev } = dijkstra(R, mask, A, (s) => 1 / Math.pow(Math.sqrt(d2[s]) + 0.5, 2));
    let path = []; for (let s = B; s >= 0; s = prev[s]) { const i = s % W, j = (s - i) / W; path.push([ox + (i + 0.5) * c, oy + (j + 0.5) * c]); if (s === A) break; }
    const dAt = (p) => Math.sqrt(d2[Math.min(H - 1, Math.max(0, Math.round((p[1] - oy) / c - 0.5))) * W + Math.min(W - 1, Math.max(0, Math.round((p[0] - ox) / c - 0.5)))]) * c;
    let pts = smooth(resamp(path, 1), Math.max(3, Math.round(dmax * 0.6)), 3);
    // 端：太さが急に増える所（四角い端の角から中へ）は削り、あとで接線の向きに輪郭まで延ばす
    const trim = (arr) => {   // 四角い（丸い）端：太さの半分に早く届くなら端（cap）。中心線を太い所から始め、あとで輪郭まで延ばす
      let i = 0, len = 0; while (i < arr.length - 1 && dAt(arr[i]) < dmax * 0.7) { len += dist(arr[i], arr[i + 1]); i++; }
      return i > 0 && len < dmax * 1.6 && i < arr.length * 0.45 ? arr.slice(i) : arr;
    };
    const ext = (arr) => { const t = tangents(arr, 8)[0], h = rayHit(arr[0], [-t[0], -t[1]], edges); return h != null && h < dmax * 3 ? [[arr[0][0] - t[0] * Math.max(0, h - 0.4), arr[0][1] - t[1] * Math.max(0, h - 0.4)]].concat(arr) : arr; };
    // 弦の中点へ寄せて、ふちから等しい所へ（端を延ばす前に、太い所の中心へ落ち着かせる）
    // 歯止め（v0.26）：枝分かれの所で弦が別の枝に当たると、中心線が行ったり来たりして点が何百万にもふくらむ（Y 字で 227 万点・固まった）。
    // 形の外へ出る・形の大きさに比べて長すぎるときは、柱としては縫えない形とみなしてやめる
    const box = { x0: ox - dmax, y0: oy - dmax, x1: ox + W * c + dmax, y1: oy + H * c + dmax }, maxLen = 3 * (W + H) * c;
    const sane = (arr) => { if (!arr.length) return false; let L = 0; for (let i = 0; i < arr.length; i++) { const q = arr[i]; if (!isFinite(q[0]) || !isFinite(q[1]) || q[0] < box.x0 || q[0] > box.x1 || q[1] < box.y0 || q[1] > box.y1) return false; if (i) { L += dist(arr[i - 1], q); if (L > maxLen) return false; } } return true; };
    let bad = !sane(pts);
    const settle = (n) => { for (let it = 0; it < n && !bad; it++) { const m = smooth(chords(pts, edges, dmax).map((q) => q.mid), 3, 1); if (!sane(m)) { bad = true; return; } pts = resamp(m, 1); } };
    const D = () => {};   // 試作のときの確認用（本体では何もしない）
    D('sm'); pts = trim(trim(pts.slice().reverse()).reverse()); D('trim');
    settle(10); D('settle');
    if (bad) return { center: [], L: [], R: [], hw: dmax, bad: true };
    pts = ext(ext(pts.slice().reverse()).reverse());
    if (!sane(pts)) return { center: [], L: [], R: [], hw: dmax, bad: true };
    // 中心線の両端が、帯の両端（形の中でいちばん離れた2点 A・B）の近くにあるか。離れていたら（細長い弧で端を延ばす向きを読み違えたなど）縫えない形とみなす
    { const xy = (q) => { const i = q % W, j = (q - i) / W; return [ox + (i + 0.5) * c, oy + (j + 0.5) * c]; }, pa = xy(A), pb = xy(B), e0 = pts[0], e1 = pts[pts.length - 1], tol = Math.max(dmax * 3, 10);
      const ok = (dist(e0, pa) < tol && dist(e1, pb) < tol) || (dist(e0, pb) < tol && dist(e1, pa) < tol);
      if (!ok) return { center: [], L: [], R: [], hw: dmax, bad: true }; }
    D('ext'); pts = resamp(pts, 1);
    const ch = chords(pts, edges, dmax), T = tangents(pts, 8), M = 5, n = pts.length;
    // 端の弦：端の縁と平行に近い向きで光線を出すと不安定なので、少し内側の弦の半幅を使い、いちばん近い輪郭の点に寄せる
    const nearOut = (p) => { let best = Infinity, q = p; for (const e of edges) { const dx = e[2] - e[0], dy = e[3] - e[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((p[0] - e[0]) * dx + (p[1] - e[1]) * dy) / l2)) : 0, c = [e[0] + dx * t, e[1] + dy * t], d = dist(p, c); if (d < best) { best = d; q = c; } } return q; };
    const capFix = (e, dir) => {
      const r = e + dir * (M + 1), nv = [-T[e][1], T[e][0]], hl = dist(ch[r].L, pts[r]), hr = dist(ch[r].R, pts[r]), P = pts[e];
      const Lc = nearOut([P[0] + nv[0] * hl, P[1] + nv[1] * hl]), Rc = nearOut([P[0] - nv[0] * hr, P[1] - nv[1] * hr]);
      for (let i = 0; i <= M; i++) { const k = e + dir * i; ch[k] = { L: Lc, R: Rc, mid: ch[k].mid }; }
    };
    if (n > 2 * M + 4) { capFix(0, 1); capFix(n - 1, -1); }
    return { center: pts, L: ch.map((q) => q.L), R: ch.map((q) => q.R), hw: dmax };
  }

  // v0.26：輪郭を帯の両端で2つに切って、そのまま左右のふちにする（Ink/Stitch のサテンと同じ考え）。中心線を作らないので崩れにくい
  // 形が1つの輪で、くびれで分かれないときに使う。両端は、形の中でいちばん離れた2点に近い輪郭の点
  function railsByBoundary(R, d2, lab, id, ring) {
    const { ins, W, H, ox, oy, c } = R, mask = new Uint8Array(W * H); let first = -1, dmax = 0;
    for (let s = 0; s < W * H; s++) if (ins[s] && lab[s] === id) { mask[s] = 1; if (first < 0) first = s; dmax = Math.max(dmax, d2[s]); }
    dmax = Math.sqrt(dmax) * c;
    const far = (D) => { let bi = first, bd = -1; for (let s = 0; s < W * H; s++) if (mask[s] && D[s] < Infinity && D[s] > bd) { bd = D[s]; bi = s; } return bi; };
    const A = far(dijkstra(R, mask, first, () => 1).D), B = far(dijkstra(R, mask, A, () => 1).D);
    const xy = (s) => { const i = s % W, j = (s - i) / W; return [ox + (i + 0.5) * c, oy + (j + 0.5) * c]; };
    const near = (p) => { let bi = 0, bd = Infinity; ring.forEach((q, i) => { const d = dist(p, q); if (d < bd) { bd = d; bi = i; } }); return bi; };
    const ia = near(xy(A)), ib = near(xy(B)), n = ring.length;
    if (ia === ib) return null;
    // 帯の端は、輪郭を1点で切らず、端の角2つで切る（平らな端なら両方の角、丸い端なら丸みの始まり）。1点で切ると糸が角から扇のように広がる
    // 端の太さの半分 he：端から帯の内側へ太さ1つぶん入った所の、ふちまでの距離
    const D2 = (q) => { const i = Math.min(W - 1, Math.max(0, Math.round((q[0] - ox) / c - 0.5))), j = Math.min(H - 1, Math.max(0, Math.round((q[1] - oy) / c - 0.5))); return Math.sqrt(d2[j * W + i]) * c; };
    const halfAt = (P, Q) => { let h = 0; for (let k = 1; k <= 12; k++) { const t = k / 12, q = lerp(P, Q, t * Math.min(1, dmax * 2 / Math.max(1, dist(P, Q)))); h = Math.max(h, D2(q)); } return Math.max(c, h); };
    const ha = halfAt(xy(A), xy(B)), hb = halfAt(xy(B), xy(A));
    const walk = (i0, dir, E, h, stopAt) => { let i = i0; for (let k = 0; k < n; k++) { const j = (i + dir + n) % n; if (j === stopAt) break; i = j; if (dist(ring[i], E) >= h) break; } return i; };
    const Ea = ring[ia], Eb = ring[ib];
    const a1 = walk(ia, 1, Ea, ha, ib), a2 = walk(ia, -1, Ea, ha, ib), b1 = walk(ib, -1, Eb, hb, ia), b2 = walk(ib, 1, Eb, hb, ia);
    const fwd = [], back = [];
    for (let i = a1; ; i = (i + 1) % n) { fwd.push(ring[i]); if (i === b1 || fwd.length > n) break; }
    for (let i = a2; ; i = (i - 1 + n) % n) { back.push(ring[i]); if (i === b2 || back.length > n) break; }
    if (fwd.length > n || back.length > n) return null;
    if (fwd.length < 3 || back.length < 3) return null;
    // 自動の横木：左のふちの各点から右のふちのいちばん近い点、右からも同じに測って合わせ、逆戻りしないようにそろえる
    // （長さの割合で対応させると、S 字のように曲がる向きが入れ替わる形で途中から斜めにずれるため）
    const cf = cum(fwd), cb = cum(back), Lf = cf[cf.length - 1], Lb = cb[cb.length - 1], st = 5, pairs = [[0, 0], [Lf, Lb]];
    for (let sL = st; sL < Lf - st; sL += st) { const q = nearestS(back, cb, at(fwd, cf, sL)); pairs.push([sL, q.s]); }
    for (let sR = st; sR < Lb - st; sR += st) { const q = nearestS(fwd, cf, at(back, cb, sR)); pairs.push([q.s, sR]); }
    pairs.sort((a, b) => (a[0] / Lf + a[1] / Lb) - (b[0] / Lf + b[1] / Lb));
    const mono2 = [pairs[0]];
    for (const q of pairs) { const l = mono2[mono2.length - 1]; if (q[0] >= l[0] && q[1] >= l[1]) mono2.push(q); }
    if (mono2[mono2.length - 1][0] < Lf || mono2[mono2.length - 1][1] < Lb) mono2.push([Lf, Lb]);
    // なめらかに（となりと平均）して、点の列に
    for (let it = 0; it < 3; it++) for (let k = 1; k < mono2.length - 1; k++) mono2[k] = [(mono2[k - 1][0] + 2 * mono2[k][0] + mono2[k + 1][0]) / 4, (mono2[k - 1][1] + 2 * mono2[k][1] + mono2[k + 1][1]) / 4];
    const L = mono2.map((q) => at(fwd, cf, q[0])), Rr = mono2.map((q) => at(back, cb, q[1]));
    const center = L.map((q, k) => lerp(q, Rr[k], 0.5));
    return { center, L, R: Rr, hw: dmax };
  }

  // 単調な3次補間（Fritsch-Carlson）：横木の位置の間をなめらかにつなぐ
  function mono(ts, vs) {
    const n = ts.length, dl = [], m = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) dl.push((vs[i + 1] - vs[i]) / Math.max(1e-9, ts[i + 1] - ts[i]));
    if (n > 1) { m[0] = dl[0]; m[n - 1] = dl[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = dl[i - 1] * dl[i] <= 0 ? 0 : 2 * dl[i - 1] * dl[i] / (dl[i - 1] + dl[i]); }
    return (t) => {
      let i = 0; while (i < n - 2 && t > ts[i + 1]) i++;
      if (n === 1) return vs[0];
      const h = ts[i + 1] - ts[i], u = Math.max(0, Math.min(1, (t - ts[i]) / h)), u2 = u * u, u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * vs[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * vs[i + 1] + (u3 - u2) * h * m[i + 1];
    };
  }

  // v0.26：左右のふちの進み方の比を K 倍までに抑える。曲がり角の内側や帯の端で、片側の針が1点に止まったまま
  // もう片側だけが進むと、扇が開いて内側に糸が積み重なる（黒い折れ目）。u = sL+sR・v = sR−sL に直して、
  // v の傾きを ±c（c = (K−1)/(K+1)）に収める。両端（v=0 と v=LR−LL）は動かさない
  function limitRatio(knots, LL, LR, K) {
    const c = (K - 1) / (K + 1), U = LL + LR;
    if (Math.abs(LR - LL) > c * U * 0.98) return knots;   // 左右の長さそのものが K 倍近く違う形は手を付けない
    const n = Math.max(8, Math.ceil(U / 2)), us = [], vs = [];
    // 元の対応を u で均等に取り直す
    const ku = knots.map((k) => k[0] + k[1]), kv = knots.map((k) => k[1] - k[0]);
    for (let j = 0, i = 1; j <= n; j++) {
      const u = U * j / n; while (i < ku.length - 1 && ku[i] < u) i++;
      const t = ku[i] > ku[i - 1] ? Math.max(0, Math.min(1, (u - ku[i - 1]) / (ku[i] - ku[i - 1]))) : 1;
      us.push(u); vs.push(kv[i - 1] + (kv[i] - kv[i - 1]) * t);
    }
    vs[0] = 0; vs[n] = LR - LL;
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 1; j <= n; j++) { const du = us[j] - us[j - 1]; vs[j] = Math.max(vs[j - 1] - c * du, Math.min(vs[j - 1] + c * du, vs[j])); }
      vs[n] = LR - LL;
      for (let j = n - 1; j >= 0; j--) { const du = us[j + 1] - us[j]; vs[j] = Math.max(vs[j + 1] - c * du, Math.min(vs[j + 1] + c * du, vs[j])); }
      vs[0] = 0;
    }
    return us.map((u, j) => [Math.max(0, Math.min(LL, (u - vs[j]) / 2)), Math.max(0, Math.min(LR, (u + vs[j]) / 2))]);
  }

  // v0.26：横木を強く傾けると、曲がり角の内側で糸がふちとほぼ平行まで寝る（ふちが決まらず、糸が浮く）。
  // 糸と左右のふちの角度が MIN（20°）を下回る所は、自動の対応（帯と直角）へ半分ずつ戻す
  function keepAngle(knots, L, cl, R, cr, LL, LR) {
    const MIN = Math.sin(20 * Math.PI / 180);
    const auto = limitRatio(L.map((_, i) => [cl[i], cr[i]]), LL, LR, 3);
    const fA = (sl) => { let i = 1; while (i < auto.length - 1 && auto[i][0] < sl) i++; const a = auto[i - 1], b = auto[i], t = b[0] > a[0] ? Math.max(0, Math.min(1, (sl - a[0]) / (b[0] - a[0]))) : 1; return a[1] + (b[1] - a[1]) * t; };
    const tan = (P, c, s, LT) => { const a = at(P, c, Math.max(0, s - 3)), b = at(P, c, Math.min(LT, s + 3)), l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const sinA = (sl, sr) => {
      const p = at(L, cl, sl), q = at(R, cr, sr), l = dist(p, q); if (l < 1e-6) return 0;
      const d = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], tl = tan(L, cl, sl, LL), tr = tan(R, cr, sr, LR);
      return Math.min(Math.abs(d[0] * tl[1] - d[1] * tl[0]), Math.abs(d[0] * tr[1] - d[1] * tr[0]));
    };
    let ks = knots.map((k) => k.slice());
    for (let it = 0; it < 6; it++) {
      let bad = 0;
      // 帯の両端（2mm）は端の角どうしをつなぐので見ない
      ks.forEach((k) => { if (k[0] < 20 || k[0] > LL - 20) return; if (sinA(k[0], k[1]) < MIN) { k[1] += (fA(k[0]) - k[1]) * 0.5; bad++; } });
      if (!bad) break;
      for (let i = 1; i < ks.length; i++) ks[i][1] = Math.max(ks[i][1], ks[i - 1][1]);
      ks = limitRatio(ks, LL, LR, 3);
    }
    return ks;
  }

  // 横木 → なめらかに並べた左右の点（細かい列）
  function fineRails(rails, rungs) {
    const { L, R } = rails, cl = cum(L), cr = cum(R), LL = cl[cl.length - 1], LR = cr[cr.length - 1];
    let knots;   // [sL, sR] の列
    if (rungs && rungs.length) {
      // v0.26：横木は「自動の対応（左のふちの位置→右のふちの位置）からのずれ」として扱い、ずれの変わり方に上限を付ける。
      // 横木を傾けて引いても、片方のふちの進み方が自動のときの 3 割を下回らないので、糸が1点に集まらない（前は黒い点になった）
      const crm = cr.slice(); for (let i = 1; i < crm.length; i++) crm[i] = Math.max(crm[i], crm[i - 1]);
      const fAuto = (sl) => { let i = 1; while (i < cl.length - 1 && cl[i] < sl) i++; const t = cl[i] > cl[i - 1] ? Math.max(0, Math.min(1, (sl - cl[i - 1]) / (cl[i] - cl[i - 1]))) : 1; return crm[i - 1] + (crm[i] - crm[i - 1]) * t; };
      const pts = [[0, 0], [LL, 0]];
      // 横木の線を延ばして、左右のふちと交わる点（横木の真ん中にいちばん近い交点）を使う。交わらないときは近い点
      const hitS = (poly, cp, a, b) => {
        const dx = b[0] - a[0], dy = b[1] - a[1]; let best = null, bt = Infinity;
        for (let i = 1; i < poly.length; i++) {
          const p0 = poly[i - 1], p1 = poly[i], ex = p1[0] - p0[0], ey = p1[1] - p0[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
          const t = ((p0[0] - a[0]) * ey - (p0[1] - a[1]) * ex) / den, u = ((p0[0] - a[0]) * dy - (p0[1] - a[1]) * dx) / den;
          if (u < 0 || u > 1 || Math.abs(t - 0.5) > 2) continue;   // 横木の近く（真ん中から長さ2つぶん）の交点だけ。遠くの交点を拾うと糸が大きく折り重なる
          if (Math.abs(t - 0.5) < bt) { bt = Math.abs(t - 0.5); best = cp[i - 1] + Math.hypot(ex, ey) * u; }
        }
        return best;
      };
      for (const [p, q] of rungs) {
        let a = hitS(L, cl, p, q), b = hitS(R, cr, p, q);
        if (a == null || b == null) { const pl = nearestS(L, cl, p), pr = nearestS(R, cr, q), ql = nearestS(L, cl, q), qr = nearestS(R, cr, p); [a, b] = pl.d + pr.d <= ql.d + qr.d ? [pl.s, pr.s] : [ql.s, qr.s]; }
        if (a > 1 && a < LL - 1) pts.push([a, b - fAuto(a)]);
      }
      pts.sort((x, y) => x[0] - y[0]);
      const LO = 0.7, HI = 2.3;   // 右のふちの進み方を、自動の (1-LO)〜(1+HI) 倍に収める
      const n = pts.length;
      for (let pass = 0; pass < 4; pass++) {
        pts[0][1] = 0; pts[n - 1][1] = 0;
        for (let i = 1; i < n; i++) { const dA = fAuto(pts[i][0]) - fAuto(pts[i - 1][0]); pts[i][1] = Math.max(pts[i - 1][1] - LO * dA, Math.min(pts[i - 1][1] + HI * dA, pts[i][1])); }
        pts[n - 1][1] = 0;
        for (let i = n - 2; i >= 0; i--) { const dA = fAuto(pts[i + 1][0]) - fAuto(pts[i][0]); pts[i][1] = Math.max(pts[i + 1][1] - HI * dA, Math.min(pts[i + 1][1] + LO * dA, pts[i][1])); }
      }
      const delta = (sl) => { let i = 1; while (i < n - 1 && pts[i][0] < sl) i++; const a = pts[i - 1], b = pts[i], t = b[0] > a[0] ? Math.max(0, Math.min(1, (sl - a[0]) / (b[0] - a[0]))) : 1; return a[1] + (b[1] - a[1]) * t; };
      knots = cl.map((sl, i) => [sl, Math.max(0, Math.min(LR, crm[i] + delta(sl)))]);
      for (let i = 1; i < knots.length; i++) knots[i][1] = Math.max(knots[i][1], knots[i - 1][1]);
    } else knots = L.map((_, i) => [cl[i], cr[i]]);
    knots = limitRatio(knots, LL, LR, 3);
    if (rungs && rungs.length) knots = keepAngle(knots, L, cl, R, cr, LL, LR);
    const ts = knots.map((_, i) => i), fL = mono(ts, knots.map((k) => k[0])), fR = mono(ts, knots.map((k) => k[1])), Lf = [], Rf = [];
    for (let k = 0; k < knots.length - 1; k++) {
      const n = Math.max(2, Math.ceil(Math.max(knots[k + 1][0] - knots[k][0], knots[k + 1][1] - knots[k][1]) / 0.5));
      for (let j = k ? 1 : 0; j <= n; j++) { const t = k + j / n; Lf.push(at(L, cl, fL(t))); Rf.push(at(R, cr, fR(t))); }
    }
    return { Lf, Rf, knots };
  }

  // 柱のサテンの針の列（satinRun と同じ考え）。Lf・Rf：細かく並べた左右の点
  function needles(Lf, Rf, o) {
    const sp = o.sp, maxL = o.maxL, shorten = o.shorten;
    const U = [0]; for (let i = 1; i < Lf.length; i++) U.push(U[i - 1] + Math.max(dist(Lf[i - 1], Lf[i]), dist(Rf[i - 1], Rf[i])));
    const tot = U[U.length - 1], nSt = Math.max(1, Math.round(tot / (sp / 2))), du = tot / nSt, LP = [], RP = [];
    for (let k = 0, i = 1; k <= nSt; k++) {
      const u = Math.min(tot, k * du); while (i < Lf.length - 1 && U[i] < u) i++;
      const t = U[i] > U[i - 1] ? Math.max(0, Math.min(1, (u - U[i - 1]) / (U[i] - U[i - 1]))) : 1;
      LP.push(lerp(Lf[i - 1], Lf[i], t)); RP.push(lerp(Rf[i - 1], Rf[i], t));
    }
    const run = [], last = [null, null], sc = [0, 0];
    LP.forEach((_, k) => {
      const side = k % 2, rail = side ? RP : LP; let pt = rail[k];
      const prev = last[side];
      // 内側：同じ側の前の針と近づくほど、1本おきに少しずつ中心寄りに短くする（始まりが段差にならないよう、0 からなめらかに増やす）
      // v0.26：左右のふちの進み方の比を 3 倍までに抑えたので、短くするのは比が 2.5 倍を超える所だけ・最大 2 割に。
      // 短くした糸の端は、仕上がりでくしの歯のように見えるので、内側に針穴が密集しすぎる所に限る
      const dd = prev ? dist(prev, pt) : Infinity, frac = Math.max(0, Math.min(1, (sp * 0.4 - dd) / (sp * 0.1)));
      if (shorten > 0 && frac > 0) {
        if (sc[side]++ % 2 === 0) { const o2 = side ? LP[k] : RP[k]; pt = lerp(pt, o2, Math.min(0.2, shorten * 1.4 * frac)); }
      } else sc[side] = 0;
      last[side] = rail[k];
      if (run.length && dist(run[run.length - 1], pt) > maxL) { const q = run[run.length - 1], n = Math.ceil(dist(q, pt) / maxL), sh = (k % 3) / 3; for (let m = 1; m < n; m++) run.push(lerp(q, pt, (m - 0.5 + sh * 0.5) / n)); }
      run.push(pt);
    });
    return { run, LP, RP };
  }

  // 下縫い：左右のふちの内側を走ってから、中をジグザグ。本縫いは逆向きから
  function underlay(Lf, Rf, inset, inRings) {
    const U = [0]; for (let i = 1; i < Lf.length; i++) U.push(U[i - 1] + Math.max(dist(Lf[i - 1], Lf[i]), dist(Rf[i - 1], Rf[i])));
    const tot = U[U.length - 1], pick = (arr, u) => { let i = 1; while (i < U.length - 1 && U[i] < u) i++; return lerp(arr[i - 1], arr[i], U[i] > U[i - 1] ? Math.max(0, Math.min(1, (u - U[i - 1]) / (U[i] - U[i - 1]))) : 1); };
    const ins = (a, b) => { const w = dist(a, b); return w > inset * 2.5 ? [lerp(a, b, inset / w), lerp(b, a, inset / w)] : [lerp(a, b, 0.5), lerp(a, b, 0.5)]; };
    const nE = Math.max(1, Math.round(tot / 20)), left = [], right = [], zig = [];
    for (let k = 0; k <= nE; k++) { const u = tot * k / nE, [a, b] = ins(pick(Lf, u), pick(Rf, u)); left.push(a); right.push(b); }
    const nZ = Math.max(1, Math.round(tot / 30));
    for (let k = 0; k <= nZ; k++) { const u = tot * k / nZ, [a, b] = ins(pick(Lf, u), pick(Rf, u)); zig.push(k % 2 ? b : a); }
    // 内側のきついカーブで、ジグザグが形の外を横切らないように（外へ出る所は中心を通る）
    const fixed = [zig[0]];
    for (let k = 1; k < zig.length; k++) {
      const a = zig[k - 1], b = zig[k], mids = [0.25, 0.5, 0.75].map((t) => lerp(a, b, t));
      if (inRings && !mids.every(inRings)) { const u = tot * (k - 0.5) / nZ; fixed.push(lerp(pick(Lf, u), pick(Rf, u), 0.5)); }
      fixed.push(b);
    }
    return { loop: left.concat(right.reverse()), zig: fixed };
  }

  function build(rings, opts) {
    const o = Object.assign({ sp: 4, maxL: 70, shorten: 0.15, underlay: true, inset: 4 }, opts || {});
    rings = rings.filter((r) => r && r.length > 2);
    const R = raster(rings, 1), d2 = edt2(R.ins, R.W, R.H), cp = components(R, d2), edges = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; edges.push([a[0], a[1], b[0], b[1]]); }
    const inRings = (p) => { let n = 0; for (const e of edges) if ((e[1] <= p[1]) !== (e[3] <= p[1]) && p[0] < e[0] + (p[1] - e[1]) / (e[3] - e[1]) * (e[2] - e[0])) n++; return n % 2 === 1; };
    const parts = [], t0 = Date.now(), budget = o.budget || 500;   // 1つの形に使う時間（ms）。超えたら打ち切る（固まらないように）
    for (let id = 0; id < cp.n; id++) {
      if (Date.now() - t0 > budget) throw new Error('時間切れ');
      if (cp.sizes[id] < 60) continue;
      // 1つの輪でくびれの無い形は、輪郭を帯の両端の角で切って左右のふちにする（崩れにくい）。それ以外（三日月のくびれなど）は中心線から求める
      const rails = (rings.length === 1 && cp.n === 1 && railsByBoundary(R, d2, cp.lab, id, rings[0])) || railsOf(R, d2, cp.lab, id, edges);
      if (rails.bad) throw new Error('中心線が求められない形');
      if (rails.center.length < 3) continue;
      parts.push({ rails, id });
    }
    // 横木を、いちばん近い帯に割り当てる
    const cl = parts.map((p) => ({ L: cum(p.rails.L), R: cum(p.rails.R) }));
    parts.forEach((p) => { p.rungs = []; });
    for (const rg of (o.rungs || [])) {
      let bi = -1, bd = Infinity; parts.forEach((p, i) => { const d = [0, 1].reduce((s, e) => s + Math.min(nearestS(p.rails.L, cl[i].L, rg[e]).d, nearestS(p.rails.R, cl[i].R, rg[e]).d), 0); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0) parts[bi].rungs.push(rg);
    }
    let cur = opts && opts.from || null; const ul = [], top = [], runs = [];
    // 近い帯から
    const left = parts.slice();
    while (left.length) {
      let bi = 0; if (cur) { let bd = Infinity; left.forEach((p, i) => { const d = Math.min(dist(cur, p.rails.center[0]), dist(cur, p.rails.center[p.rails.center.length - 1])); if (d < bd) { bd = d; bi = i; } }); }
      const p = left.splice(bi, 1)[0], { Lf, Rf, knots } = fineRails(p.rails, p.rungs.length ? p.rungs : null);
      p.knots = knots;
      let a = Lf, b = Rf;
      if (cur && dist(cur, Lf[0]) + dist(cur, Rf[0]) > dist(cur, Lf[Lf.length - 1]) + dist(cur, Rf[Rf.length - 1])) { a = Lf.slice().reverse(); b = Rf.slice().reverse(); }
      let u = null, ta = a, tb = b;
      if (o.underlay) { u = underlay(a, b, o.inset, inRings); ta = a.slice().reverse(); tb = b.slice().reverse(); }
      const nd = needles(ta, tb, o);
      p.nd = nd; p.fine = { Lf: a, Rf: b };
      const run = []; if (u) { run.push(...u.loop, ...u.zig); ul.push(u.loop, u.zig); }
      run.push(...nd.run); top.push(nd.run); runs.push(run); cur = run[run.length - 1];
    }
    return { parts, ul, top, runs, opts: o };
  }
  ES.railsatin = { build, raster, edt2 };
})(typeof window !== 'undefined' ? window : globalThis);
