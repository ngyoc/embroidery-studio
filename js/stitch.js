// 縫い目の生成エンジン：ブロック（形と縫いの設定）から針の位置を計算する
// 単位は 0.1mm。設定値の mm は 10 倍して使う。DOM には触らない（Node でもテストできる）。
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;
  const { dist, lerp } = G;
  const MM = 10;

  // ---- 共通の小道具 ----
  const angOfLine = (g) => Math.atan2(g[3][1] - g[0][1], g[3][0] - g[0][0]);
  function cubicPts(g, tol = 0.5) { const out = [g[0]]; G.flattenCubic(g, tol, out); return out; }
  // 折れ線上の、始点から s の位置の点
  function pointsAt(pts, positions) {
    const out = []; let i = 1, acc = 0;
    for (const s of positions) {
      while (i < pts.length && acc + dist(pts[i - 1], pts[i]) < s) { acc += dist(pts[i - 1], pts[i]); i++; }
      if (i >= pts.length) { out.push(pts[pts.length - 1]); continue; }
      const L = dist(pts[i - 1], pts[i]) || 1e-9; out.push(lerp(pts[i - 1], pts[i], (s - acc) / L));
    }
    return out;
  }
  // 折れ線の両端を、端の向きに d だけ伸ばす（引き補正）
  function extendEnds(pts, d) {
    if (d <= 0 || pts.length < 2) return pts;
    const a = pts[0], b = pts[1], y = pts[pts.length - 1], z = pts[pts.length - 2];
    const la = dist(a, b) || 1, lz = dist(y, z) || 1;
    const out = pts.slice();
    out[0] = [a[0] + (a[0] - b[0]) / la * d, a[1] + (a[1] - b[1]) / la * d];
    out[out.length - 1] = [y[0] + (y[0] - z[0]) / lz * d, y[1] + (y[1] - z[1]) / lz * d];
    return out;
  }
  // 同じブロックの中の移動 a→c が、ブロックの形（柱は帯）の中だけを通るか。通るなら本縫いの下に隠れる
  // 対称の写しや文字は形が別にあるので調べない（今までどおり糸を切る）
  function hiddenJoin(b, a, c) {
    const L = dist(a, c); if (L > 20 * MM || b.sym) return false;
    const n = Math.max(2, Math.ceil(L / (MM / 2))), pts = []; for (let k = 1; k < n; k++) pts.push(lerp(a, c, k / n));
    if (b.kind === 'column') {
      const ls = linesOf(b); if (!ls.length) return false;
      const line = ls[0].pts, hw = (b.width || 3) * MM / 2 + MM / 2;
      const dSeg = (p, s, e) => { const dx = e[0] - s[0], dy = e[1] - s[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / l)); return Math.hypot(p[0] - s[0] - dx * t, p[1] - s[1] - dy * t); };
      return pts.every((p) => { for (let i = 1; i < line.length; i++) if (dSeg(p, line[i - 1], line[i]) <= hw) return true; return false; });
    }
    if (b.kind === 'fill' || b.kind === 'punch') { const rs = ringsOf(b); return rs.length > 0 && pts.every((p) => G.inside(p, rs)); }
    return false;
  }
  // 移動 a→c が、両端の近く（0.6mm）を除いて、隠す形（shapes：輪の配列の配列）のどれかの中だけを通るか
  function underCovers(shapes, a, c) {
    const L = dist(a, c); if (L > 20 * MM || L < 1) return false;
    const n = Math.max(2, Math.ceil(L / (MM / 2)));
    for (let k = 1; k < n; k++) {
      const t = k / n; if (t * L < 6 || (1 - t) * L < 6) continue;
      const p = lerp(a, c, t); if (!shapes.some((sh) => G.inside(p, sh))) return false;
    }
    return true;
  }
  // 長すぎる針を分ける
  function splitLong(run, maxL) {
    const out = [run[0]];
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1], b = run[i], L = dist(a, b);
      if (L > maxL) { const n = Math.ceil(L / maxL); for (let k = 1; k < n; k++) out.push(lerp(a, b, k / n)); }
      out.push(b);
    }
    return out;
  }
  // 短すぎる針を省く（両端は残す）
  function dropShort(run, minL) {
    if (run.length < 3 || minL <= 0) return run;
    const out = [run[0]];
    for (let i = 1; i < run.length - 1; i++) if (dist(out[out.length - 1], run[i]) >= minL) out.push(run[i]);
    const last = run[run.length - 1];
    if (out.length > 1 && dist(out[out.length - 1], last) < minL) out[out.length - 1] = last; else out.push(last);
    return out;
  }
  // 折れ線の各点の法線（左向き）
  function normals(pts, closed) {
    const N = pts.length, out = [];
    for (let i = 0; i < N; i++) {
      const p = pts[closed ? (i - 1 + N) % N : Math.max(0, i - 1)], q = pts[closed ? (i + 1) % N : Math.min(N - 1, i + 1)];
      const tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1;
      out.push([-ty / l, tx / l]);
    }
    return out;
  }
  // 少し離れた前後の点から向きを取った法線（角で向きが急に変わらないようにする）。win は前後に見る点の数
  function smoothNormals(pts, win, closed) {
    const N = pts.length, out = [];
    for (let i = 0; i < N; i++) {
      const ia = closed ? (i - win + N * 4) % N : Math.max(0, i - win), ib = closed ? (i + win) % N : Math.min(N - 1, i + win);
      const tx = pts[ib][0] - pts[ia][0], ty = pts[ib][1] - pts[ia][1], l = Math.hypot(tx, ty) || 1;
      out.push([-ty / l, tx / l]);
    }
    return out;
  }
  function rotateClosest(pts, from) {
    if (!from) return pts;
    let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = dist(p, from); if (d < bd) { bd = d; bi = i; } });
    return pts.slice(bi).concat(pts.slice(0, bi));
  }

  // ---- 形の取り出し ----
  // マニュアルパンチの帯：左のふち（paths[0]）と右のふち（paths[1]）。同じ番号の点どうしが縫い方向線
  function punchRails(b) {
    const [L, R] = b.paths || []; if (!L || !R) return null;
    const n = Math.min(L.nodes.length, R.nodes.length); if (n < 2) return null;
    const segs = [];
    for (let i = 0; i < n - 1; i++) {
      const sl = [[L.nodes[i].x, L.nodes[i].y]], sr = [[R.nodes[i].x, R.nodes[i].y]];
      G.flattenCubic(G.segPts(L, i), 0.3, sl); G.flattenCubic(G.segPts(R, i), 0.3, sr); segs.push([sl, sr]);
    }
    return segs;
  }
  function punchRing(b) {
    const segs = punchRails(b); if (!segs) return null;
    const l = [segs[0][0][0]], r = [segs[0][1][0]];
    segs.forEach(([sl, sr]) => { l.push(...sl.slice(1)); r.push(...sr.slice(1)); });
    return l.concat(r.reverse());
  }
  function ringsOf(b) {
    if (b.kind === 'punch') { const r = punchRing(b); return r && Math.abs(G.ringArea(r)) > 4 ? [r] : []; }
    return (b.paths || []).filter((p) => p.closed && p.nodes.length >= 2).map((p) => G.flatten(p, 0.3)).filter((r) => r.length > 2 && Math.abs(G.ringArea(r)) > 4);
  }
  function linesOf(b) {
    return (b.paths || []).filter((p) => p.nodes.length > 1).map((p) => {
      const pts = G.flatten(p, 0.3); if (p.closed) pts.push(pts[0]); return { pts, closed: p.closed };
    });
  }
  // 偶奇の入れ子の深さで、穴（奇数の内側）かどうか
  function holeFlags(rings) {
    return rings.map((r, i) => rings.reduce((n, o, j) => n + (j !== i && G.inside(r[0], [o]) ? 1 : 0), 0) % 2 === 1);
  }
  function insetRings(rings, d) {
    if (d <= 0) return rings;
    const holes = holeFlags(rings);
    return rings.map((r, i) => G.offsetRing(r, holes[i] ? -d : d));
  }

  // ---- 面：段（行）を作る ----
  // 向き線が1本（または角度の指定）のときの、まっすぐな段。戻り値：段の配列（各段は折れ線の配列）。段は並び順に隣り合う
  function makeRows(rings, dirs, sp, angleOverride) {
    const bb = G.bboxOfRings(rings), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, R = Math.hypot(bb.w, bb.h) / 2 + 10;
    const rows = [], a = angleOverride != null ? angleOverride : (dirs && dirs[0] ? angOfLine(dirs[0]) : 0);
    const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    for (let s = -R; s <= R; s += sp) {
      const ox = cx + nx * s, oy = cy + ny * s;
      rows.push([[[ox - dx * R, oy - dy * R], [ox + dx * R, oy + dy * R]]]);
    }
    return rows;
  }

  // ---- 密度のグラデーション（b.grad） ----
  // b.grad = { type: 'radial'|'linear', c:[x,y], a:度, from:mm, to:mm, r:mm, len:mm, curve:'linear'|'ease' }
  // 場所ごとの段の間隔（0.1mm）を返す道具を作る。b.grad が無い・形が変なときは null（今までどおりの縫い方）
  const GRAD_MIN = 2;   // 間隔は 0.2mm 未満にしない（針折れ防止）
  function gradOf(g, rings, dens) {
    if (!g || (g.type !== 'radial' && g.type !== 'linear') || !rings.length) return null;
    const num = (v) => (v != null && v !== '' && isFinite(v) ? +v : null);
    // 既定：始まりはブロックの密度、終わりはその3倍
    const f0 = num(g.from) != null ? num(g.from) : (dens > 0 ? dens : 0.4), t0 = num(g.to) != null ? num(g.to) : f0 * 3;
    const from = Math.max(GRAD_MIN, f0 * MM), to = Math.max(GRAD_MIN, t0 * MM), ease = g.curve === 'ease';
    // t（0＝始まり、1＝終わり）での間隔。ease は両端がなめらか（smoothstep）
    const spT = (t) => { t = t <= 0 ? 0 : t >= 1 ? 1 : t; if (ease) t = t * t * (3 - 2 * t); return Math.max(GRAD_MIN, from + (to - from) * t); };
    const pts = [].concat(...rings), bb = G.bboxOfRings(rings), mid = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2];
    const out = { type: g.type, from, to, min: Math.min(from, to), max: Math.max(from, to), spT };
    if (g.type === 'radial') {
      const c = Array.isArray(g.c) && isFinite(g.c[0]) && isFinite(g.c[1]) ? [+g.c[0], +g.c[1]] : mid;
      const rGiven = num(g.r) > 0 ? num(g.r) * MM : 0;
      let r = rGiven; if (!r) for (const p of pts) r = Math.max(r, dist(p, c));
      r = Math.max(r, 1);
      out.c = c; out.anchor = c; out.r = r;
      out.at = (p) => spT(Math.hypot(p[0] - c[0], p[1] - c[1]) / r);
      // 同心円用：円の中心からの距離 d での間隔。r を省略したときは、円の中心から一番遠い点までの距離 rDef を使う
      out.byDist = (d, rDef) => spT(d / (rGiven || Math.max(rDef || r, 1)));
    } else {
      const a = (num(g.a) || 0) * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
      let lo = Infinity, hi = -Infinity; for (const p of pts) { const v = p[0] * ux + p[1] * uy; if (v < lo) lo = v; if (v > hi) hi = v; }
      const len = Math.max(1, num(g.len) > 0 ? num(g.len) * MM : hi - lo);
      out.anchor = mid; out.len = len;
      out.at = (p) => spT((p[0] * ux + p[1] * uy - lo) / len);
    }
    return out;
  }
  // グラデーションつきの、向き線1本（または角度の指定）の段。makeRows と同じ形で返す。
  // 0 番の段（基準の線）は、グラデーションの中心（radial）または形の中心（linear）を通る、向き線と同じ向きのまっすぐな線。
  // 段と直角の向き（s）に、場所ごとの間隔で段を置く：基準の線からの段の番号 φ(u,s)＝∫ds/間隔 が整数になる所を結ぶ。
  // 段の進む向き（u）に沿って 0.5mm ごとに求める。間隔が段の途中で変わる所（radial や、段に沿う linear）では段がゆるく曲がる（段どうしは交わらない）
  function makeRowsGrad(rings, dirs, gr, angleOverride) {
    const bb = G.bboxOfRings(rings), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, R = Math.hypot(bb.w, bb.h) / 2 + 10;
    const a = angleOverride != null ? angleOverride : (dirs && dirs[0] ? angOfLine(dirs[0]) : 0);
    const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
    const sc = (gr.anchor[0] - cx) * nx + (gr.anchor[1] - cy) * ny;
    // 形の外まで余裕をもって求める（届かない段を外へ延ばしたとき、形の中を通らないように）
    const lo = Math.min(-R, sc) - gr.max * 2, hi = Math.max(R, sc) + gr.max * 2, ds = Math.max(0.5, gr.min / 4);
    const du = 5, nu = Math.max(2, Math.ceil(2 * R / du)), cols = [];
    let kp = 0, kn = 0;
    for (let j = 0; j <= nu; j++) {
      const u = -R + 2 * R * j / nu, bx = cx + dx * u, by = cy + dy * u;
      // sgn の向きへ lim まで進みながら、φ が 1, 2, 3… になる位置を拾う（区間の真ん中で間隔を測る）
      const walk = (sgn, lim) => {
        const ss = []; let s = sc, phi = 0, k = 1;
        while ((lim - s) * sgn > 1e-9) {
          const st = Math.min(ds, Math.abs(lim - s)), sm = s + sgn * st / 2, d = st / gr.at([bx + nx * sm, by + ny * sm]);
          while (phi + d >= k) { ss.push(s + sgn * st * (k - phi) / d); k++; }
          phi += d; s += sgn * st;
        }
        return { ss, phi, sp: gr.at([bx + nx * s, by + ny * s]), lim };
      };
      const P = walk(1, hi), N = walk(-1, lo); cols.push({ bx, by, P, N });
      kp = Math.max(kp, P.ss.length); kn = Math.max(kn, N.ss.length);
    }
    // k 番の段の、ある列での位置。その列で届かない段は、端の間隔のまま形の外へ延ばす（切り抜きで消える）
    const posOf = (side, sgn, k) => (k <= side.ss.length ? side.ss[k - 1] : side.lim + sgn * (k - side.phi) * side.sp);
    // 段の向きに沿ってならす（radial の中心の真上などで段がとがらないように）。ならす幅は、基準の線から遠い段ほど広く（その段と基準の線の距離の半分、1〜15mm）。
    // 基準の線の近くの密な段はほぼそのまま、遠くの段はなめらかになる。端は折り返して延ばすので、まっすぐな段はまっすぐのまま
    const NC = cols.length, SMW = 0.5;
    const smooth = (ss) => {
      let dmin = Infinity; for (const v of ss) dmin = Math.min(dmin, Math.abs(v - sc));
      // 三角形の重み（幅 W は段ごとに連続して変わるよう、列の数に丸めない）
      const W = Math.max(10, Math.min(150, dmin * SMW)), wh = Math.ceil(W / du);
      const val = (m) => { if (m >= 0 && m < NC) return ss[m]; if (m < 0) return 2 * ss[0] - ss[Math.min(NC - 1, -m)]; return 2 * ss[NC - 1] - ss[Math.max(0, 2 * (NC - 1) - m)]; };
      return ss.map((_, i) => { let t = 0, w = 0; for (let q = -wh; q <= wh; q++) { const wq = Math.max(0, 1 - Math.abs(q) * du / (W + du)); t += val(i + q) * wq; w += wq; } return t / w; });
    };
    const sideRows = (sgn, kmax) => {
      const out = []; let prev = cols.map(() => sc);
      for (let k = 1; k <= kmax; k++) {
        const sm = smooth(cols.map((c) => posOf(sgn > 0 ? c.P : c.N, sgn, k)));
        // 念のため：内側の段と近づきすぎない（間隔の最小値の半分は空ける）。段の順が入れ替わらないことを保証する
        for (let i = 0; i < NC; i++) if ((sm[i] - prev[i]) * sgn < gr.min * 0.5) sm[i] = prev[i] + sgn * gr.min * 0.5;
        out.push(sm); prev = sm;
      }
      return out;
    };
    const toLine = (ss) => G.simplify(cols.map((c, i) => [c.bx + nx * ss[i], c.by + ny * ss[i]]), 0.3);
    const rows = [];
    sideRows(-1, kn).reverse().forEach((ss) => rows.push([toLine(ss)]));
    rows.push([toLine(cols.map(() => sc))]);
    sideRows(1, kp).forEach((ss) => rows.push([toLine(ss)]));
    return rows;
  }
  // ---- 向き線が2本以上：流れに沿う線を、間隔をそろえて重ならないように敷く ----
  // 各点の糸の向きは、近い向き線の接線ほど強く効く平均（向きは180°同じとみなす）。
  // 場所ごとに向きが1つに決まるので、向き線をどれだけ曲げても段どうしは交差しない（Jobard-Lefer の流線配置）
  function flowField(dirs, sp) {
    const guides = dirs.map((g) => { const pts = cubicPts(g, 0.5), sm = G.resample(pts, 6, false); return sm.map((p, i) => { const a = sm[Math.max(0, i - 1)], b = sm[Math.min(sm.length - 1, i + 1)]; const t = Math.atan2(b[1] - a[1], b[0] - a[0]); return [p[0], p[1], Math.cos(2 * t), Math.sin(2 * t)]; }); });
    const soft = (sp * 3) ** 2, cache = new Map();
    return (p) => {
      const k = Math.round(p[0] / 3) + ',' + Math.round(p[1] / 3); const c = cache.get(k); if (c) return c;
      let cx = 0, cy = 0;
      for (const g of guides) { let bd = Infinity, bt = null; for (const q of g) { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; bt = q; } }
        const w = 1 / (bd + soft); cx += w * bt[2]; cy += w * bt[3]; }
      const t = Math.atan2(cy, cx) / 2, v = [Math.cos(t), Math.sin(t)]; cache.set(k, v); return v;
    };
  }
  // ---- 向き線が2本以上の面の段（v0.19.7）：等高線で作る ----
  // 流線を1本ずつ置いていくと、線どうしが近づくと止め・離れると間に新しい線を始めるので、線の端とすき間があちこちにできる。
  // ここでは形全体で「糸の向きに直角な方向の距離」φ を計算し（∇φ が糸の向きの法線にいちばん近くなるよう、最小二乗＝ポアソン方程式を解く）、
  // φ の等高線を段にする。段は形の端から端まで1本につながり、間隔は滑らかに変わる。
  // 流れが広がって間隔が開く所（1.18 倍より広い）には、隣どうしのちょうど真ん中に途中からの段を足す（業務用ソフトの「部分的な段」と同じ）。
  // 狭まる所（0.45 倍より狭い）は、1本おきに段を止める。
  // 戻り値 { full, part }：full は端から端までの段、part は途中からの段（先に縫ってつなぎの糸を full の下に隠す）
  function isoRows(rings, dirs, sp) {
    const field = flowField(dirs, sp), bb = G.bboxOfRings(rings), isIn = (p) => G.inside(p, rings);
    const span = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0), c = Math.max(4, Math.min(sp * 1.6, span / 140));
    const x0 = bb.x0 - 2 * c, y0 = bb.y0 - 2 * c, nx = Math.ceil((bb.x1 - x0) / c) + 3, ny = Math.ceil((bb.y1 - y0) / c) + 3, N = nx * ny;
    const P = (i, j) => [x0 + i * c, y0 + j * c], id = (i, j) => j * nx + i;
    // 使う格子点：形の中か、形のふちから2目以内（等高線がふちまで届くように）
    const inside = new Uint8Array(N), act = new Uint8Array(N);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (isIn(P(i, j))) inside[id(i, j)] = 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let a = 0; for (let dj = -2; dj <= 2 && !a; dj++) for (let di = -2; di <= 2 && !a; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < nx && jj < ny && inside[id(ii, jj)]) a = 1; } act[id(i, j)] = a; }
    // 法線の場（糸の向きを 90° 回したもの）。向きの場は向きの符号が決まらないので、つながった所どうしで向きをそろえる
    const nX = new Float64Array(N), nY = new Float64Array(N), done = new Uint8Array(N);
    for (let k = 0; k < N; k++) if (act[k]) { const i = k % nx, j = (k - i) / nx, v = field(P(i, j)); nX[k] = -v[1]; nY[k] = v[0]; }
    for (let s = 0; s < N; s++) {
      if (!act[s] || done[s]) continue; done[s] = 1; const q = [s];
      while (q.length) { const k = q.pop(), i = k % nx, j = (k - i) / nx;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue; const m = id(ii, jj); if (!act[m] || done[m]) continue;
          if (nX[m] * nX[k] + nY[m] * nY[k] < 0) { nX[m] = -nX[m]; nY[m] = -nY[m]; } done[m] = 1; q.push(m); } }
    }
    // ポアソン方程式：Σ(φi − φj) = Σ n_ij·(xi − xj)。共役勾配法で解く（使う格子点だけ）
    const b = new Float64Array(N), nb = (k, f) => { const i = k % nx, j = (k - i) / nx; if (i + 1 < nx && act[k + 1]) f(k + 1, 1, 0); if (i > 0 && act[k - 1]) f(k - 1, -1, 0); if (j + 1 < ny && act[k + nx]) f(k + nx, 0, 1); if (j > 0 && act[k - nx]) f(k - nx, 0, -1); };
    for (let k = 0; k < N; k++) if (act[k]) nb(k, (m, di, dj) => { const ax = (nX[k] + nX[m]) / 2, ay = (nY[k] + nY[m]) / 2; b[k] -= (ax * di + ay * dj) * c; });
    const A = (x, out) => { for (let k = 0; k < N; k++) { if (!act[k]) { out[k] = 0; continue; } let s = 1e-6 * x[k]; nb(k, (m) => { s += x[k] - x[m]; }); out[k] = s; } };
    const phi = new Float64Array(N), r = Float64Array.from(b), p = Float64Array.from(r), Ap = new Float64Array(N);
    let rr = 0; for (let k = 0; k < N; k++) rr += r[k] * r[k];
    const rr0 = rr || 1;
    for (let it = 0; it < 3000 && rr > rr0 * 1e-12; it++) {
      A(p, Ap); let pAp = 0; for (let k = 0; k < N; k++) pAp += p[k] * Ap[k]; if (!pAp) break;
      const al = rr / pAp; let rn = 0; for (let k = 0; k < N; k++) { phi[k] += al * p[k]; r[k] -= al * Ap[k]; rn += r[k] * r[k]; }
      const be = rn / rr; rr = rn; for (let k = 0; k < N; k++) p[k] = r[k] + be * p[k];
    }
    // 間隔の倍率 g＝|∇φ|（1 なら段の間隔がちょうど sp。0.5 なら間隔が2倍に開いている）
    const g = new Float64Array(N);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = id(i, j); if (!act[k]) continue;
      const fx = (i + 1 < nx && act[k + 1] ? phi[k + 1] : phi[k]) - (i > 0 && act[k - 1] ? phi[k - 1] : phi[k]), gx = fx / (((i + 1 < nx && act[k + 1]) ? 1 : 0) + ((i > 0 && act[k - 1]) ? 1 : 0) || 1) / c;
      const fy = (j + 1 < ny && act[k + nx] ? phi[k + nx] : phi[k]) - (j > 0 && act[k - nx] ? phi[k - nx] : phi[k]), gy = fy / (((j + 1 < ny && act[k + nx]) ? 1 : 0) + ((j > 0 && act[k - nx]) ? 1 : 0) || 1) / c;
      g[k] = Math.hypot(gx, gy); }
    // φ の倍率をそろえる：面を埋めるのを優先して、行がいちばん開く所（下から 3% の g）でちょうど sp になるように。
    // 狭まる所は少し密になる（2.2 倍より密な所は1本おきに止める）。間隔がさらに開く所は、上の「途中からの段」で埋める
    const gs = []; for (let k = 0; k < N; k++) if (inside[k] && g[k] > 0) gs.push(g[k]); gs.sort((a, z) => a - z);
    const gm = gs.length ? gs[Math.floor(gs.length * 0.03)] : 1; for (let k = 0; k < N; k++) { phi[k] /= gm; g[k] /= gm; }
    const gAt = (pt) => { const fi = (pt[0] - x0) / c, fj = (pt[1] - y0) / c, i = Math.max(0, Math.min(nx - 2, Math.floor(fi))), j = Math.max(0, Math.min(ny - 2, Math.floor(fj))), u = fi - i, v = fj - j;
      return g[id(i, j)] * (1 - u) * (1 - v) + g[id(i + 1, j)] * u * (1 - v) + g[id(i, j + 1)] * (1 - u) * v + g[id(i + 1, j + 1)] * u * v; };
    // 等高線（マーチングスクエア）。レベル v ごとに、四隅とも使う格子点のマスで線分を作ってつなぐ
    let lo = Infinity, hi = -Infinity; for (let k = 0; k < N; k++) if (inside[k]) { lo = Math.min(lo, phi[k]); hi = Math.max(hi, phi[k]); }
    const contour = (v) => {
      const segs = [];
      const ep = (k1, k2) => { const t = (v - phi[k1]) / ((phi[k2] - phi[k1]) || 1e-12), a = [k1 % nx, (k1 - k1 % nx) / nx], z = [k2 % nx, (k2 - k2 % nx) / nx]; return { key: Math.min(k1, k2) + '_' + Math.max(k1, k2), p: [x0 + (a[0] + (z[0] - a[0]) * t) * c, y0 + (a[1] + (z[1] - a[1]) * t) * c] }; };
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const k = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]; if (!act[k[0]] || !act[k[1]] || !act[k[2]] || !act[k[3]]) continue;
        const s = k.map((q) => phi[q] > v), cs = (s[0] ? 1 : 0) | (s[1] ? 2 : 0) | (s[2] ? 4 : 0) | (s[3] ? 8 : 0); if (cs === 0 || cs === 15) continue;
        const E = [[k[0], k[1]], [k[1], k[2]], [k[2], k[3]], [k[3], k[0]]], cut = []; for (let e = 0; e < 4; e++) if (s[e] !== s[(e + 1) % 4]) cut.push(ep(E[e][0], E[e][1]));
        if (cut.length === 2) segs.push([cut[0], cut[1]]);
        else if (cut.length === 4) { const mid = (phi[k[0]] + phi[k[1]] + phi[k[2]] + phi[k[3]]) / 4 > v; if (mid === s[0]) { segs.push([cut[0], cut[1]], [cut[2], cut[3]]); } else { segs.push([cut[0], cut[3]], [cut[1], cut[2]]); } }
      }
      // 線分をつなぐ
      const byKey = new Map(); segs.forEach((sg, n) => sg.forEach((e) => { if (!byKey.has(e.key)) byKey.set(e.key, []); byKey.get(e.key).push(n); }));
      const used = new Uint8Array(segs.length), lines = [];
      for (let n = 0; n < segs.length; n++) {
        if (used[n]) continue; used[n] = 1; const line = [segs[n][0], segs[n][1]];
        for (const dir of [1, 0]) { for (;;) { const end = dir ? line[line.length - 1] : line[0], nx2 = (byKey.get(end.key) || []).find((m) => !used[m]); if (nx2 == null) break; used[nx2] = 1; const o = segs[nx2][0].key === end.key ? segs[nx2][1] : segs[nx2][0]; if (dir) line.push(o); else line.unshift(o); } }
        lines.push(line.map((e) => e.p));
      }
      return lines;
    };
    const edges = G.edgesOf(rings), full = [], part = [];
    // 0.3mm より短い切れ端だけ捨てる（細く見えている所の段も残す。0.8mm にしていたら、ほかの面のすき間に 1mm 弱だけ見えている所が縫われなかった）
    const clip = (pl) => G.clipPolyline(pl, rings, edges).filter((q) => G.polyLen(q) >= 3);
    // keep(g)：この段をその場所で残すか。部分的な段は、残す所だけを切り出す（短すぎる切れ端は捨てる）
    const pick = (pl, keep) => { const out = []; let cur = []; for (const q of pl) { if (keep(gAt(q))) cur.push(q); else { if (cur.length > 1) out.push(cur); cur = []; } } if (cur.length > 1) out.push(cur); return out; };
    const k0 = Math.floor(lo / sp) - 1, k1 = Math.ceil(hi / sp) + 1;
    if (k1 - k0 > 4000) return null;
    for (let kk = k0; kk <= k1; kk++) {
      // 狭まる所：奇数の段は止める（4の倍数でない段は、さらに狭い所で止める）
      for (const pl of contour(kk * sp)) {
        const drop = kk % 2 !== 0 ? (kk % 4 !== 0 ? 2.2 : 4.4) : (kk % 4 !== 0 ? 4.4 : Infinity);
        const ps = pick(pl, (gv) => gv < drop), whole = ps.length === 1 && ps[0].length === pl.length;   // 途中で止めていなければ端から端までの段
        ps.forEach((q) => clip(q).forEach((x) => (whole ? full : part).push(x)));
      }
      // 広がる所：真ん中（k+1/2）に段を足す。さらに広い所は 1/4・3/4 も
      for (const [f, th] of [[0.5, 0.85], [0.25, 0.425], [0.75, 0.425]]) for (const pl of contour((kk + f) * sp)) pick(pl, (gv) => gv < th).forEach((q) => clip(q).forEach((x) => part.push(x)));
    }
    return { full, part };
  }
  // gr（密度のグラデーション）があれば、線どうしの間隔を場所ごとに変える（Jobard-Lefer の可変間隔）
  // ext（文字のサテン用。無ければ今までどおり）：field＝向きの場を外から渡す、keepShort(pts)＝間隔の2倍より短い線でも残すか（細い線の段）
  function streamRows(rings, dirs, sp, isIn, gr, ext) {
    // spl(p)＝点 p での線の間隔。グラデーションなしのときは、どこでも sp（今までと同じ計算になる）
    const spl = gr ? gr.at : () => sp, spMin = gr ? gr.min : sp, spMax = gr ? gr.max : sp;
    const field = ext && ext.field ? ext.field : flowField(dirs, sp), h = Math.max(1.5, spMin * 0.4), cell = spMax;
    // 自分の線の近くの点は、この数だけ前後を「近すぎ」の判定から外す（間隔が広い所でも自分にぶつからないように）
    const skip = gr ? Math.max(6, Math.ceil(spMax * 0.6 / h) + 1) : 6;
    const bb = G.bboxOfRings(rings), grid = new Map(), lines = [];
    // 種の待ち行列。グラデーションのときは間隔の狭い（密な）所の種から先に使う（粗い所から来た線で密な所が埋まり、間隔が開きすぎるのを防ぐ）
    const queue = gr ? heapOf(spl) : { a: [], push(...ps) { this.a.push(...ps); }, get length() { return this.a.length; }, shift() { return this.a.shift(); } };
    const kx = (x) => Math.floor(x / cell);
    const near = (p, d, lid, idx) => { const cx = kx(p[0]), cy = kx(p[1]);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get((cx + i) + ',' + (cy + j)); if (!l) continue;
        for (const e of l) { if (e.lid === lid && Math.abs(e.i - idx) < skip) continue; if (Math.abs(e.p[0] - p[0]) < d && Math.abs(e.p[1] - p[1]) < d && dist(e.p, p) < d) return true; } }
      return false; };
    const put = (p, lid, i) => { const k = kx(p[0]) + ',' + kx(p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ p, lid, i }); };
    // 1方向へ伸ばす（2次のルンゲ＝クッタ）。形の外に出る所はふちで止める
    const trace = (seed, sgn, lid, base) => {
      const out = []; let p = seed, prevV = null;
      for (let s = 0; s < 4000; s++) {
        let v = field(p); if (prevV && v[0] * prevV[0] + v[1] * prevV[1] < 0) v = [-v[0], -v[1]];
        const mid = [p[0] + v[0] * sgn * h / 2, p[1] + v[1] * sgn * h / 2]; let v2 = field(mid); if (v2[0] * v[0] + v2[1] * v[1] < 0) v2 = [-v2[0], -v2[1]];
        const q = [p[0] + v2[0] * sgn * h, p[1] + v2[1] * sgn * h];
        if (!isIn(q)) { let a = p, b = q; for (let k = 0; k < 10; k++) { const m = lerp(a, b, 0.5); if (isIn(m)) a = m; else b = m; } out.push(a); break; }
        if (near(q, spl(q) * 0.55, lid, base + (sgn > 0 ? s + 1 : -(s + 1)))) break;
        if (out.length > 20 && dist(q, seed) < h) break;   // 輪になって戻ってきた
        out.push(q); p = q; prevV = v2;
      }
      return out;
    };
    const tryLine = (seed, tol = 0.95) => {
      if (!isIn(seed)) return;
      const ss = spl(seed); if (near(seed, ss * tol, -1, 0)) return;
      const lid = lines.length, fw = trace(seed, 1, lid, 0), bw = trace(seed, -1, lid, 0);
      const pts = bw.reverse().concat([seed], fw); if (G.polyLen(pts) < ss * 2 && !(ext && ext.keepShort && pts.length > 1 && ext.keepShort(pts))) return;
      lines.push(pts); pts.forEach((p, i) => put(p, lid, i - bw.length));
      // 両側に、その場所の間隔だけ離れた新しい種をまく
      // outerFirst：段が扇形に開く向き（隣の段との間が広がっていく端＝カーブの外側）から先にまく。外側でちょうど間隔になり、内側は段が先で止まって詰まる
      const idx = []; for (let i = 0; i < pts.length; i += Math.max(1, Math.round(spl(pts[i]) / h))) idx.push(i);
      if (ext && ext.outerFirst && pts.length > 3) {
        let E = 0;
        for (let i = 1; i < pts.length - 1; i++) {
          const a = pts[i - 1], b = pts[i + 1], l = dist(a, b) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-t[1], t[0]], d = h;
          const vp = field([pts[i][0] + n[0] * d, pts[i][1] + n[1] * d]), vm = field([pts[i][0] - n[0] * d, pts[i][1] - n[1] * d]);
          const sp1 = (vp[0] * t[0] + vp[1] * t[1]) < 0 ? -1 : 1, sm1 = (vm[0] * t[0] + vm[1] * t[1]) < 0 ? -1 : 1;
          E += (((sp1 * vp[0] - sm1 * vm[0]) * n[0] + (sp1 * vp[1] - sm1 * vm[1]) * n[1]) / (2 * d)) * dist(pts[i - 1], pts[i]);
        }
        if (E > 0) idx.reverse();
      }
      for (const i of idx) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = dist(a, b) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, si = spl(pts[i]);
        queue.push([pts[i][0] + nx * si, pts[i][1] + ny * si], [pts[i][0] - nx * si, pts[i][1] - ny * si]);
      }
    };
    // 最初の種：形の中のなるべく中央。そのあと、取り残された所に種をまき直す
    const cand = []; for (let y = bb.y0 + spMin; y < bb.y1; y += spMin * 2) for (let x = bb.x0 + spMin; x < bb.x1; x += spMin * 2) cand.push([x, y]);
    const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2; cand.sort((a, b) => dist(a, [cx, cy]) - dist(b, [cx, cy]));
    if (gr) { const sv = new Map(cand.map((c) => [c, spl(c)])); cand.sort((a, b) => sv.get(a) - sv.get(b)); }   // 密な所から（同じ間隔なら中央から）
    for (const c of cand) {
      if (lines.length && near(c, spl(c), -1, 0)) continue;
      tryLine(c);
      while (queue.length) tryLine(queue.shift());
      if (lines.length > 20000) break;
    }
    // すき間を埋める：流れが広がる所では線どうしが離れ、間隔の2倍近いすき間が残る（真ん中の点がどちらかの線から間隔より近いと、種をまかなかったため）。
    // 面を埋めるのを優先して、どの線からも間隔の 0.7 倍以上離れた点にも線を足す（少し密になる所はできるが、生地が透けるより良い）
    // 外側が開く形（ext.midFill）：すき間が間隔の midFill 倍を超える所だけ、隣どうしの段の真ん中に途中からの段を足す（半端に近い所へ足して詰まらせない）
    if (ext && ext.midFill) {
      const st = Math.max(1, spMin * 0.35), thr = ext.midFill * sp, rmax = cell;
      const nearest = (p, d) => { const cx = kx(p[0]), cy = kx(p[1]); let bp = null, bd = d;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = grid.get((cx + i) + ',' + (cy + j)); if (!l) continue; for (const e of l) { const dd = dist(e.p, p); if (dd < bd) { bd = dd; bp = e.p; } } }
        return bp; };
      for (let pass = 0; pass < 3; pass++) {
        const n0 = lines.length;
        for (let y = bb.y0 + st / 2; y < bb.y1; y += st) for (let x = bb.x0 + st / 2; x < bb.x1; x += st) {
          const c = [x, y]; if (!isIn(c)) continue;
          const P = nearest(c, rmax); if (!P || dist(P, c) < thr / 2 * 0.98) continue;
          // P から c の向きへ進んで、ほかの段かふちに当たるまでがすき間の幅
          const d0 = dist(P, c), u = [(c[0] - P[0]) / d0, (c[1] - P[1]) / d0]; let t = d0, hit = false;
          while (t < thr * 2) { const q = [P[0] + u[0] * t, P[1] + u[1] * t]; if (!isIn(q)) { hit = true; break; } const n = nearest(q, h * 0.8); if (n && dist(n, P) > t * 0.75) { t = dist(n, P); hit = true; break; } t += h / 2; }
          if (!hit || t < thr) continue;
          const mid = [P[0] + u[0] * t / 2, P[1] + u[1] * t / 2];
          tryLine(mid, Math.min(0.95, t / 2 * 0.85 / sp)); queue.a.length = 0;
          if (lines.length > 20000) break;
        }
        if (lines.length === n0) break;
      }
    } else if (!(ext && ext.noGapFill)) {
      const st = Math.max(1, spMin * 0.35);
      for (let pass = 0; pass < 3; pass++) {
        const n0 = lines.length;
        for (let y = bb.y0 + st / 2; y < bb.y1; y += st) for (let x = bb.x0 + st / 2; x < bb.x1; x += st) {
          // グラデーションのときは、粗くしたい所まで詰めないよう、すき間の目安をその場所の間隔に合わせて少し広めに
          const fk = gr ? 0.85 : 0.7, c = [x, y]; if (!isIn(c) || near(c, spl(c) * fk, -1, 0)) continue;
          tryLine(c, fk); queue.a ? (queue.a.length = 0) : null;
          if (lines.length > 20000) break;
        }
        if (lines.length === n0) break;
      }
    }
    return lines;
  }
  // 小さい順に取り出せる待ち行列（二分ヒープ）。key(p) が小さい点から shift で出てくる
  function heapOf(key) {
    const h = [];
    const up = (i) => { while (i > 0) { const p = (i - 1) >> 1; if (h[p].k <= h[i].k) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
    const down = (i) => { for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < h.length && h[l].k < h[m].k) m = l; if (r < h.length && h[r].k < h[m].k) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } };
    return { push(...ps) { for (const p of ps) { h.push({ p, k: key(p) }); up(h.length - 1); } }, get length() { return h.length; },
      shift() { const top = h[0]; const last = h.pop(); if (h.length) { h[0] = last; down(0); } return top.p; } };
  }
  // ばらばらの段を、今の針の位置から一番近い端へ順に縫う（隣の段の端どうしは近いので、結果として蛇行になる）
  // okFn(a, b)：a から b へ縫ってつないでよいか（無ければ今までどおり）
  function sewPieces(lines, o, from, okFn) {
    const left = lines.map((pts, i) => ({ pts, u0: 0, r: i })), runs = []; let cur = from, run = null, r = 0;
    while (left.length) {
      let bi = 0, rev = false, bd = Infinity;
      if (cur) left.forEach((pc, i) => { const a = dist(cur, pc.pts[0]), z = dist(cur, pc.pts[pc.pts.length - 1]); if (a < bd) { bd = a; bi = i; rev = false; } if (z < bd) { bd = z; bi = i; rev = true; } });
      const pc = left.splice(bi, 1)[0]; pc.r = r++;
      const st = pieceStitches(pc, o, rev);
      if (run && bd <= Math.max(o.len, 20) && (!okFn || okFn(cur, st[0]))) { const st2 = zigStart(run, st, o), via = okFn && okFn.route ? okFn.route(cur, st2[0]) : null; if (via) run.push(...via); run.push(...st2); } else { run = st.slice(); runs.push(run); }
      cur = run[run.length - 1];
    }
    return runs;
  }
  // 縫ってつなぐ線 a→b が形（rings）の外へ 0.5mm より離れないか。1mm 未満の線は調べない（両端がふちの上なので離れようがない）
  // まとまりの中の段どうし・ばらばらの段どうしのつなぎ（文字の画と画の間を布の上で渡らないように）に使う
  function connOK(rings) {
    const edges = G.edgesOf(rings), TOL = 5;
    const far = (p) => {
      if (G.inside(p, rings)) return false;
      for (const e of edges) {
        if (e.x1 < p[0] - TOL || e.x0 > p[0] + TOL || e.y1 < p[1] - TOL || e.y0 > p[1] + TOL) continue;
        const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / l2));
        if (Math.hypot(p[0] - e.a[0] - dx * t, p[1] - e.a[1] - dy * t) <= TOL) return false;
      }
      return true;
    };
    const ok = (a, b) => {
      const L = dist(a, b); if (L < TOL * 2) return true;
      const n = Math.ceil(L / 3);
      for (let k = 1; k < n; k++) if (far(lerp(a, b, k / n))) return false;
      return true;
    };
    // v0.24：つなぎの線が形の外へ 0.2mm より出るとき（へこんだふちを弦のように横切るとき）は、ふちをたどる点を返す。まっすぐでよければ null
    // ok が通っても（0.5mm までは許している）、粗い下縫いの段の間などで外へ出るのを防ぐ。糸を切るかどうかの判断は変えない
    const TOL2 = 2; let infos = null;
    const out2 = (p) => { if (G.inside(p, rings)) return false; for (const e of edges) { if (e.x1 < p[0] - TOL2 || e.x0 > p[0] + TOL2 || e.y1 < p[1] - TOL2 || e.y0 > p[1] + TOL2) continue; const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / l2)); if (Math.hypot(p[0] - e.a[0] - dx * t, p[1] - e.a[1] - dy * t) <= TOL2) return false; } return true; };
    ok.route = (a, b) => {
      const L = dist(a, b); if (L < 4) return null;
      const n = Math.ceil(L / 2); let bad = false;
      for (let k = 1; k < n && !bad; k++) bad = out2(lerp(a, b, k / n));
      if (!bad) return null;
      infos = infos || rings.map(ringInfo);
      for (const ri of infos) {
        const pa = ringPos(ri, a), pb = ringPos(ri, b);
        if (pa.d > 6 || pb.d > 6) continue;
        const w = walkRingExact(ri, pa.s, pb.s); if (w.len > Math.max(60, L * 4)) continue;
        return G.simplify([a, ...w.pts, b], 1).slice(1, -1);
      }
      return null;
    };
    return ok;
  }


  // 段を形で切り抜き、蛇行でつなげられるまとまり（セクション）に分ける
  function sectionsOf(rows, rings, clip) {
    const edges = G.edgesOf(rings), cl = clip || ((r) => G.clipPolyline(r, rings, edges));
    const rowPieces = rows.map((segs) => [].concat(...segs.map((r) => cl(r).map((pc) => {
      // u は段の元の始点からの距離（間引きで段が切られていても、そろうように uOff を足す）
      const L = G.polyLen(pc), u0 = (pc.u0 || 0) + (r.uOff || 0); return { pts: pc, u0, u1: u0 + L, L };
    }))).sort((a, b) => a.u0 - b.u0));
    // 間引きで段が数本おきにしか無い所もあるので、続きの段が少し先にあってもつなげる（GAP 段まで）
    const GAP = 14, sections = []; let active = [];
    const ov = (a, b) => Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > 0;
    rowPieces.forEach((pieces, r) => {
      const taken = new Set(), ended = new Set();
      for (const pc of pieces) {
        pc.r = r;
        const cand = active.filter((s) => !taken.has(s) && !ended.has(s) && ov(s.last, pc));
        const s = cand.length === 1 ? cand[0] : null;
        if (s && pieces.filter((q) => ov(s.last, q)).length === 1) { s.pieces.push(pc); s.last = pc; s.lastRow = r; taken.add(s); }
        else {
          // 枝分かれ・合流するところでは、関わったまとまりを終わりにして新しく始める
          cand.forEach((c) => ended.add(c));
          const ns = { pieces: [pc], last: pc, lastRow: r }; sections.push(ns); taken.add(ns);
        }
      }
      active = active.filter((s) => !ended.has(s) && r - s.lastRow <= GAP).concat([...taken].filter((s) => !active.includes(s)));
    });
    return sections;
  }
  // 分割サテンの分け目の位置（0〜1）。段の番号から決まるばらつき（同じ形なら毎回同じ）
  function splitPhase(r) { let h = Math.imul((r | 0) + 1, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h % 1000) / 1000; }
  // 1つの段（部分）を針に変える
  // 面のサテン（v0.20）：次の段の始まりがすぐ隣（1.2mm 以内）なら、その針を落として、前の段の終わりから次の段の向こうの端へ斜めに渡す
  // （ふちで短く送る「平行」ではなく、業務用ソフトと同じジグザグに。糸と糸の間は今までと同じで、ふちの針の数が半分になる）
  function zigStart(run, st, o) {
    if (o.mode !== 'satin' || !run || !run.length || st.length < 2) return st;
    return dist(run[run.length - 1], st[0]) <= 12 ? st.slice(1) : st;
  }
  function pieceStitches(pc, o, reverse) {
    let pts = o.pull > 0 ? extendEnds(pc.pts, o.pull) : pc.pts;
    const L = G.polyLen(pts); let out;
    if (o.mode === 'satin') {
      // サテン：1段を1針で渡す。長いときは分割サテン。分け目の位置は段ごとにばらつかせる
      // （半分ずつ交互にずらすと、分け目がレンガ状にそろってタタミと同じ見た目になるため。業務用ソフトの自動分割と同じ考え方）
      const chord = dist(pts[0], pts[pts.length - 1]), curved = L > chord * 1.03 + 2, seg = curved ? Math.min(o.maxLen, 25) : o.maxLen;
      if (!curved && L <= o.maxLen) out = [pts[0], pts[pts.length - 1]];
      else {
        // 分け目はできるだけ少なく（1針を長く）、位置だけを前後にばらつかせる。どの針も seg を超えない
        const n = Math.max(1, Math.ceil(L / (seg * 0.85))), step = L / n, J = Math.max(0, Math.min(step * 0.35, (seg - step) / 2)), pos = [0];
        for (let k = 1; k < n; k++) pos.push(k * step + (splitPhase(pc.r * 31 + k) * 2 - 1) * J);
        pos.push(L); out = pointsAt(pts, pos);
      }
    } else {
      // タタミ：段ごとに針の位置を 1/k ずつずらす。位置は段の始点からの距離でそろえる
      const len = o.len, off = o.stagger === 'rand' ? ((pc.r * 7919) % 13) / 13 * len : (pc.r % o.k) * len / o.k;
      const u0 = (pc.u0 || 0) - (o.pull > 0 ? o.pull : 0), pos = [0];
      let s = Math.ceil((u0 + off) / len) * len - (u0 + off);
      for (; s < L - o.minEnd; s += len) if (s > o.minEnd) pos.push(s);
      pos.push(L); out = pointsAt(pts, pos);
    }
    return reverse ? out.slice().reverse() : out;
  }
  // まとまりを蛇行で縫う。次に縫うまとまりは、今の針の位置から一番近い入り方（4通り）で選ぶ
  // back＝段を後ろから、flip＝最初の段を逆向きから
  // okFn(a, b)：まとまりの中の段から次の段へ縫ってつないでよいか。だめな所では run を分ける（あとで joinInside が形の中かふちを通ってつなぐ）
  // oneWay（v0.27・本縫いの段）：どのまとまりも同じ向き（段の番号が増える向きか、減る向き）に段を進め、手前で接するまとまりを先に縫う。
  // 継ぎ目で、あとから縫う段が先に縫った段へ逆の向きから重なると、1本の筋（つやの向きの変わり目）に見えるため。
  // 向きは両方を試し、移動（まとまりの終わり→次の始まり）の合計が短いほうにする
  function sewSections(sections, o, from, okFn, oneWay) {
    const ov = (a, b) => Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > 0;
    const endOf = (s, back, flip) => { const pcs = back ? s.pieces.slice().reverse() : s.pieces, n = pcs.length, pc = pcs[n - 1], rev = ((n - 1) % 2 === 1) !== flip; return rev ? pc.pts[0] : pc.pts[pc.pts.length - 1]; };
    // dir：0＝今までどおり（近い順・向き自由）、1＝番号が増える向き、-1＝減る向き。戻り値：[{ s, back, flip }]、移動の合計
    const plan = (dir) => {
      const left = sections.slice(), done = new Set(), seq = []; let cur = from, travel = 0;
      const first = (s) => (dir > 0 ? s.pieces[0] : s.pieces[s.pieces.length - 1]);
      const wait = dir ? new Map(sections.map((s) => [s, sections.filter((t) => t !== s && (dir > 0
        ? t.lastRow < s.pieces[0].r && s.pieces[0].r - t.lastRow <= 15 && ov(t.last, s.pieces[0])
        : t.pieces[0].r > s.lastRow && t.pieces[0].r - s.lastRow <= 15 && ov(t.pieces[0], s.last)))])) : null;
      while (left.length) {
        let best = null;
        const ready = dir ? left.filter((s) => wait.get(s).every((t) => done.has(t))) : left;
        for (const s of (ready.length ? ready : left)) {
          for (const back of (dir ? [dir < 0] : [false, true])) for (const flip of [false, true]) {
            const pc = back ? s.pieces[s.pieces.length - 1] : s.pieces[0];
            const st = flip ? pc.pts[pc.pts.length - 1] : pc.pts[0], d = cur ? dist(st, cur) : 0;
            if (!best || d < best.d) best = { s, back, flip, d };
          }
          if (!cur) break;
        }
        left.splice(left.indexOf(best.s), 1); done.add(best.s); seq.push(best); travel += best.d; cur = endOf(best.s, best.back, best.flip);
      }
      return { seq, travel };
    };
    let pl = plan(0);
    if (oneWay) { const a = plan(1), b = plan(-1); pl = a.travel <= b.travel ? a : b; }
    const runs = [];
    for (const best of pl.seq) {
      const pcs = best.back ? best.s.pieces.slice().reverse() : best.s.pieces; let run = [];
      pcs.forEach((pc, i) => { let st = pieceStitches(pc, o, (i % 2 === 1) !== best.flip); if (okFn && run.length && !okFn(run[run.length - 1], st[0])) { runs.push(run); run = []; } st = zigStart(run, st, o); if (okFn && okFn.route && run.length) { const via = okFn.route(run[run.length - 1], st[0]); if (via) run.push(...via); } run.push(...st); });
      runs.push(run);
    }
    return runs;
  }

  // 面の中の離れたまとまりどうしを、形の内側を縫って移動してつなぐ（糸切りを減らす）
  // 移動の線がまるごと形の内側にあるときだけつなぐ。外に出るなら糸を切って移動する
  // 折れ線の輪の上で、点に一番近い位置（始点からの長さ）
  function ringInfo(r) { const cum = [0]; for (let i = 1; i <= r.length; i++) cum.push(cum[i - 1] + dist(r[i - 1], r[i % r.length])); return { r, cum, L: cum[r.length] }; }
  function ringPos(ri, p) {
    let best = { d: Infinity, s: 0 }; const r = ri.r;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)), q = [a[0] + dx * t, a[1] + dy * t], d = dist(p, q);
      if (d < best.d) best = { d, s: ri.cum[i] + Math.sqrt(l2) * t };
    }
    return best;
  }
  // 輪の上を sa から sb まで、短いほうの向きにたどる点列
  function walkRing(ri, sa, sb) {
    const L = ri.L, fwd = ((sb - sa) % L + L) % L, back = L - fwd, dir = fwd <= back ? 1 : -1, len = Math.min(fwd, back), pts = [];
    const at = (s) => { s = ((s % L) + L) % L; let i = 1; while (i < ri.cum.length - 1 && ri.cum[i] < s) i++; const a = ri.r[i - 1], b = ri.r[i % ri.r.length], seg = ri.cum[i] - ri.cum[i - 1] || 1e-9; return lerp(a, b, (s - ri.cum[i - 1]) / seg); };
    for (let k = 0; k <= len; k += 10) pts.push(at(sa + dir * k));
    pts.push(at(sb)); return { pts, len };
  }
  // 輪の上を sa から sb まで短いほうの向きにたどる点列。途中の輪の頂点もすべて入れる
  function walkRingExact(ri, sa, sb) {
    const L = ri.L, n = ri.r.length, fwd = ((sb - sa) % L + L) % L, back = L - fwd, dir = fwd <= back ? 1 : -1, len = Math.min(fwd, back);
    const at = (s) => { s = ((s % L) + L) % L; let i = 1; while (i < ri.cum.length - 1 && ri.cum[i] < s) i++; const a = ri.r[i - 1], b = ri.r[i % n], seg = ri.cum[i] - ri.cum[i - 1] || 1e-9; return lerp(a, b, (s - ri.cum[i - 1]) / seg); };
    const mid = [];
    for (let i = 0; i < n; i++) { const d = dir > 0 ? ((ri.cum[i] - sa) % L + L) % L : ((sa - ri.cum[i]) % L + L) % L; if (d > 1e-6 && d < len - 1e-6) mid.push([d, ri.r[i]]); }
    mid.sort((x, y) => x[0] - y[0]);
    return { pts: [at(sa), ...mid.map((m) => m[1]), at(sb)], len };
  }
  // exact：輪をたどるとき、輪の角を落とさない（見えている所の輪をたどるとき、隠す形の角の内側に針が入らないように）
  // 線分 a-b が、すでに縫った針（runs）の線分と何回交わるか（limit 回で打ち切る）
  function crossSewn(a, b, runs, limit) {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]); let n = 0;
    const cr = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    for (const run of runs) for (let i = 1; i < run.length; i++) {
      const c = run[i - 1], d = run[i];
      if (Math.max(c[0], d[0]) < x0 || Math.min(c[0], d[0]) > x1 || Math.max(c[1], d[1]) < y0 || Math.min(c[1], d[1]) > y1) continue;
      const d1 = cr(a, b, c), d2 = cr(a, b, d), d3 = cr(c, d, a), d4 = cr(c, d, b);
      if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && d1 && d2 && d3 && d4) { if (++n >= limit) return n; }
    }
    return n;
  }
  function joinInside(runs, rings, maxL = 150, exact = false, hide = false) {
    if (runs.length < 2) return runs;
    if (hide) return joinHidden(runs, rings, exact, hide.out ? hide : null);
    const edges = G.edgesOf(rings), out = [runs[0]], infos = rings.map(ringInfo); let okFn = null;
    for (let i = 1; i < runs.length; i++) {
      const prev = out[out.length - 1], a = prev[prev.length - 1], b = runs[i][0], L = dist(a, b);
      if (L <= maxL) {
        // 端の点は形のふち上にあるので、少し内側に寄せた区間で調べる
        const a2 = lerp(a, b, Math.min(0.49, 3 / Math.max(L, 1e-9))), b2 = lerp(b, a, Math.min(0.49, 3 / Math.max(L, 1e-9)));
        const pcs = L < 8 ? [[a2, b2]] : G.clipPolyline([a2, b2], rings, edges);
        // すでに縫った段を横切る移動は、上に糸が乗って斜めの線に見えるので、まっすぐ行かない（ふちをたどるか、糸を切る）
        if (pcs.length === 1 && Math.abs(G.polyLen(pcs[0]) - dist(a2, b2)) < 1 && (L < 50 || crossSewn(a2, b2, out, 2) < 2)) {
          const travel = G.resample([a, b], 30, false).slice(1, -1);
          prev.push(...travel, ...runs[i]); continue;
        }
      }
      // まっすぐ行けないときは、同じ輪（ふち・穴のふち）の上をたどって移動する。後から縫う所の下に隠れる
      let walked = false;
      for (const ri of infos) {
        const pa = ringPos(ri, a), pb = ringPos(ri, b);
        if (pa.d > 4 || pb.d > 4) continue;
        const w = exact ? walkRingExact(ri, pa.s, pb.s) : walkRing(ri, pa.s, pb.s);
        if (w.len > Math.max(800, L * 3)) continue;
        // exact のときは、輪から 0.1mm 以上離れないように（カーブで角を落とすと、隠す形やすき間に入るので）
        let travel = exact ? splitLong(G.simplify([a, ...w.pts, b], 1), 30).slice(1, -1) : G.resample([a, ...w.pts, b], 30, false).slice(1, -1);
        // 間引いた点でたどると、へこんだ角で形の外を通ることがある。そのときは輪の角を落とさずにたどる
        if (!exact) { const ok = okFn || (okFn = connOK(rings)), path = [a, ...travel, b]; let bad = false; for (let k = 1; k < path.length && !bad; k++) bad = !ok(path[k - 1], path[k]); if (bad) travel = splitLong(G.simplify([a, ...walkRingExact(ri, pa.s, pb.s).pts, b], 1), 30).slice(1, -1); }
        prev.push(...travel, ...runs[i]); walked = true; break;
      }
      if (walked) continue;
      out.push(runs[i]);
    }
    return out;
  }

  // v0.27：本縫いの段のつなぎ。縫い終わった糸の上を通るつなぎは、上に乗って線に見える（星のふちなど）。
  // 候補（まっすぐ・輪の右回り・左回り）から、縫い終わった所の上を通る長さがいちばん短い道を選ぶ。輪をたどるときは 0.6mm 内側を通す
  // （まだ縫っていない所なら、あとから縫う段の下に隠れる）。どの道でも 2mm を超えて上に出るなら、糸を切って移る
  // cv：あとから上に縫われる形（隠れる所）。その中を通るつなぎは、上に縫われて隠れるので「上に出る」と数えない
  function joinHidden(runs, rings, exact, cv) {
    const C = 2.5, cov = new Set(), key = (x, y) => Math.floor(x / C) + ',' + Math.floor(y / C);
    const mark = (run) => { for (let i = 1; i < run.length; i++) { const a = run[i - 1], b = run[i], n = Math.max(1, Math.ceil(dist(a, b) / 1.5)); for (let k = 0; k <= n; k++) { const p = lerp(a, b, k / n); cov.add(key(p[0], p[1])); } } };
    const covered = (p) => { const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (cov.has((cx + dx) + ',' + (cy + dy))) return true; return false; };
    // 道の上で、縫い終わった糸の上を通る長さ（両端 0.6mm は、つなぐ段の端なので数えない）
    const exposed = (path) => { let e = 0, s0 = 0; const tot = G.polyLen(path); for (let i = 1; i < path.length; i++) { const a = path[i - 1], b = path[i], L = dist(a, b), n = Math.max(1, Math.ceil(L / 2)); for (let k = 1; k <= n; k++) { const sNow = s0 + L * k / n; if (sNow < 6 || sNow > tot - 6) continue; const q = lerp(a, b, k / n); if (cv && !cv.out(q)) continue; if (covered(q)) e += L / n; } s0 += L; } return e; };
    const edges = G.edgesOf(rings), infos = rings.map(ringInfo), okFn = connOK(rings), insideAll = (path) => { for (let k = 1; k < path.length; k++) if (!okFn(path[k - 1], path[k])) return false; return true; };
    // 輪の上を、決めた向き（dir = 1 か -1）で sa から sb までたどる点列（輪の角も入れる）
    const walkDir = (ri, sa, sb, dir) => {
      const L = ri.L, n = ri.r.length, len = dir > 0 ? ((sb - sa) % L + L) % L : ((sa - sb) % L + L) % L;
      const at = (q) => { q = ((q % L) + L) % L; let i = 1; while (i < ri.cum.length - 1 && ri.cum[i] < q) i++; const a = ri.r[i - 1], b = ri.r[i % n], seg = ri.cum[i] - ri.cum[i - 1] || 1e-9; return lerp(a, b, (q - ri.cum[i - 1]) / seg); };
      const mid = []; for (let i = 0; i < n; i++) { const d = dir > 0 ? ((ri.cum[i] - sa) % L + L) % L : ((sa - ri.cum[i]) % L + L) % L; if (d > 1e-6 && d < len - 1e-6) mid.push([d, ri.r[i]]); }
      mid.sort((x, y) => x[0] - y[0]); return { pts: [at(sa), ...mid.map((m) => m[1]), at(sb)], len };
    };
    // 点列を形の内側へ d だけ寄せる（寄せた先が形の外なら元の点）
    const inward = (pts, d) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = dist(a, b); if (l < 1e-6) return p; const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; for (const sg of [1, -1]) { const q = [p[0] + nx * d * sg, p[1] + ny * d * sg]; if (G.inside(q, rings)) return q; } return p; });
    // 形の中を 0.5mm の升目に分けた道探し（ふちから 0.5mm 以上内側の升だけを通る。縫い終わった升は通りにくく）。
    // つなぎの両端が別々の輪（穴のふちと外のふちなど）に乗っていても、まだ縫っていない所を通ってつなげる
    const g = 5, bb = G.bboxOfRings(rings), gx0 = bb.x0 - g, gy0 = bb.y0 - g, GW = Math.ceil((bb.x1 - gx0) / g) + 2, GH = Math.ceil((bb.y1 - gy0) / g) + 2;
    let free = null, sewnG = null;
    const buildGrid = () => {
      const ins = new Uint8Array(GW * GH);
      for (let j = 0; j < GH; j++) {
        const y = gy0 + (j + 0.5) * g, xs = [];
        for (const e of edges) { const ay = e.a[1], by = e.b[1]; if ((ay <= y) !== (by <= y)) xs.push(e.a[0] + (y - ay) / (by - ay) * (e.b[0] - e.a[0])); }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) { const i0 = Math.max(0, Math.ceil((xs[k] - gx0) / g - 0.5)), i1 = Math.min(GW - 1, Math.floor((xs[k + 1] - gx0) / g - 0.5)); for (let i = i0; i <= i1; i++) ins[j * GW + i] = 1; }
      }
      free = new Uint8Array(GW * GH); sewnG = new Uint8Array(GW * GH);
      for (let j = 1; j < GH - 1; j++) for (let i = 1; i < GW - 1; i++) { let ok = 1; for (let dj = -1; dj <= 1 && ok; dj++) for (let di = -1; di <= 1; di++) if (!ins[(j + dj) * GW + i + di]) { ok = 0; break; } free[j * GW + i] = ok; }
      for (const r of out) markG(r);
    };
    const markG = (run) => { if (!sewnG) return; for (let i = 1; i < run.length; i++) { const a = run[i - 1], b = run[i], n = Math.max(1, Math.ceil(dist(a, b) / 2.5)); for (let k = 0; k <= n; k++) { const p = lerp(a, b, k / n), ci = Math.floor((p[0] - gx0) / g), cj = Math.floor((p[1] - gy0) / g); if (ci >= 0 && cj >= 0 && ci < GW && cj < GH) sewnG[cj * GW + ci] = 1; } } };
    const cellNear = (p) => { const ci = Math.floor((p[0] - gx0) / g), cj = Math.floor((p[1] - gy0) / g); let best = -1, bd = Infinity; for (let dj = -6; dj <= 6; dj++) for (let di = -6; di <= 6; di++) { const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= GW || j >= GH || !free[j * GW + i]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; best = j * GW + i; } } return best; };
    const gridPath = (a, b) => {
      if (!free) buildGrid();
      const s0 = cellNear(a), t0 = cellNear(b); if (s0 < 0 || t0 < 0) return null;
      const N = GW * GH, D = new Float64Array(N).fill(Infinity), P = new Int32Array(N).fill(-1), heap = [];
      const push = (c, d) => { heap.push([d, c]); let k = heap.length - 1; while (k > 0) { const q = (k - 1) >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
      const tx = t0 % GW, ty = (t0 / GW) | 0; D[s0] = 0; push(s0, 0); let n = 0;
      while (heap.length) {
        const [d, c] = pop(); if (d > D[c]) continue; if (c === t0) break; if (++n > 400000) return null;
        const ci = c % GW, cj = (c / GW) | 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue; const nc = (cj + dj) * GW + ci + di; if (!free[nc]) continue;
          const nd = d + Math.hypot(di, dj) * (sewnG[nc] ? 30 : 1); if (nd < D[nc]) { D[nc] = nd; P[nc] = c; push(nc, nd + 0 * (Math.abs(nc % GW - tx) + Math.abs(((nc / GW) | 0) - ty))); }
        }
      }
      if (!isFinite(D[t0])) return null;
      const cells = []; for (let c = t0; c >= 0; c = P[c]) cells.push([gx0 + (c % GW + 0.5) * g, gy0 + (((c / GW) | 0) + 0.5) * g]);
      cells.reverse(); return [a, ...G.simplify(cells, 2), b];
    };
    const strictIn = (path) => { const tot = G.polyLen(path); let s0 = 0; for (let k = 1; k < path.length; k++) { const p = path[k - 1], q = path[k], l = dist(p, q), n = Math.max(1, Math.ceil(l / 2)); for (let m = 0; m <= n; m++) { const sn = s0 + l * m / n; if (sn < 6 || sn > tot - 6) continue; if (!G.inside(lerp(p, q, m / n), rings)) return false; } s0 += l; } return true; };
    const out = [runs[0]]; mark(runs[0]);
    for (let i = 1; i < runs.length; i++) {
      const prev = out[out.length - 1], a = prev[prev.length - 1], b = runs[i][0], L = dist(a, b), cands = [];
      // 升目の道（隠れる所の切り抜きがある面は、両端のそば 0.6mm を除いて1点も形の外に出ないこと）
      if (L > 8) { const gp = gridPath(a, b); if (gp && (exact ? strictIn(gp) : insideAll(gp))) cands.push({ path: gp, len: G.polyLen(gp), grid: true }); }
      // まっすぐ（形の中だけを通るとき）
      if (L <= 150) { const a2 = lerp(a, b, Math.min(0.49, 3 / Math.max(L, 1e-9))), b2 = lerp(b, a, Math.min(0.49, 3 / Math.max(L, 1e-9))), pcs = L < 8 ? [[a2, b2]] : G.clipPolyline([a2, b2], rings, edges); if (pcs.length === 1 && Math.abs(G.polyLen(pcs[0]) - dist(a2, b2)) < 1) cands.push({ path: [a, b], len: L }); }
      // 輪をたどる（両方の向き）
      for (const ri of infos) {
        const pa = ringPos(ri, a), pb = ringPos(ri, b); if (pa.d > 4 || pb.d > 4) continue;
        for (const dir of [1, -1]) {
          const w = walkDir(ri, pa.s, pb.s, dir); if (w.len > Math.max(800, L * 3)) continue;
          let mid = G.simplify(w.pts, 1); if (!exact) { const pin = inward(G.resample(mid, 10, false), 6); if (insideAll([a, ...pin, b])) mid = pin; }
          cands.push({ path: [a, ...mid, b], len: w.len });
        }
      }
      cands.forEach((c) => { c.exp = exposed(c.path); });
      cands.sort((x, y) => (x.exp - y.exp) || (x.len - y.len));
      const c = cands[0];
      if (c && (c.exp <= 20 || L < 10)) { const travel = splitLong(G.simplify(c.path, exact ? 1 : 2), 30).slice(1, -1); prev.push(...travel, ...runs[i]); }
      else out.push(runs[i]);
      mark(runs[i]); markG(runs[i]); if (c && (c.exp <= 20 || L < 10)) { mark([a, ...c.path.slice(1, -1), b]); markG([a, ...c.path.slice(1, -1), b]); }
    }
    return out;
  }

  // ---- 模様（「模様の元」を並べる） ----
  // 元の折れ線を、大きさ size・向き ang で置く
  function placeMotif(m, c, size, ang) { const cs = Math.cos(ang), sn = Math.sin(ang); return m.lines.map((l) => l.map(([x, y]) => [c[0] + (x * cs - y * sn) * size, c[1] + (x * sn + y * cs) * size])); }
  function runOf(pts, len) { return G.resample(pts, Math.max(4, len), true); }
  // 面を模様で埋める：レンガ積みに並べ、形の外は切る
  function genMotifFill(b, rings, isIn, from, m) {
    const size = (b.motifSize || 6) * MM, pitch = size + (b.motifGap != null ? b.motifGap : 1) * MM, ang = b.dirs && b.dirs[0] ? angOfLine(b.dirs[0]) : 0;
    const bb = G.bboxOfRings(rings), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, R = Math.hypot(bb.w, bb.h) / 2 + pitch, cs = Math.cos(ang), sn = Math.sin(ang);
    const edges = G.edgesOf(rings), len = Math.min((b.len || 2.5) * MM, size / 6), pieces = [];
    let row = 0;
    for (let v = -R; v <= R; v += pitch, row++) for (let u = -R + (row % 2) * pitch / 2; u <= R; u += pitch) {
      const c = [cx + u * cs - v * sn, cy + u * sn + v * cs];
      for (const l of placeMotif(m, c, size, ang)) for (const pc of G.clipPolylineBy(l, edges, isIn)) pieces.push(runOf(pc, len));
    }
    // 近い順につなぎ、短い移動は縫ってつなぐ（遠ければ糸を切る）
    const left = pieces.slice(), runs = []; let cur = from, run = null;
    while (left.length) {
      let bi = 0, rev = false, bd = Infinity;
      if (cur) left.forEach((pc, i) => { const a = dist(cur, pc[0]), z = dist(cur, pc[pc.length - 1]); if (a < bd) { bd = a; bi = i; rev = false; } if (z < bd) { bd = z; bi = i; rev = true; } });
      const pc = left.splice(bi, 1)[0], st = rev ? pc.slice().reverse() : pc;
      if (run && bd <= Math.max(30, pitch * 0.5)) run.push(...st); else { run = st.slice(); runs.push(run); }
      cur = run[run.length - 1];
    }
    return runs;
  }
  // 線に沿って模様を並べる（向きは線の向きに合わせる）
  function genMotifLine(b, from, m) {
    const size = (b.motifSize || 6) * MM, pitch = size + (b.motifGap != null ? b.motifGap : 0) * MM, len = Math.min((b.len || 2.5) * MM, size / 6), runs = [];
    let prev = from;
    for (const l of linesOf(b)) {
      let pts = l.pts; if (!l.closed && prev && dist(pts[pts.length - 1], prev) < dist(pts[0], prev)) pts = pts.slice().reverse();
      const L = G.polyLen(pts), n = Math.max(1, Math.floor((L + (b.motifGap || 0) * MM) / pitch)), run = [];
      for (let k = 0; k < n; k++) {
        const s = (L - n * pitch + (b.motifGap || 0) * MM) / 2 + k * pitch + size / 2, c = pointsAt(pts, [s])[0], a = pointsAt(pts, [Math.max(0, s - 2)])[0], z = pointsAt(pts, [Math.min(L, s + 2)])[0];
        const ang = Math.atan2(z[1] - a[1], z[0] - a[0]);
        for (const pl of placeMotif(m, c, size, ang)) run.push(...runOf(pl, len));
      }
      if (run.length) { runs.push(run); prev = run[run.length - 1]; }
    }
    return runs;
  }

  // ---- 下に隠れる所（あとから縫う面の下は縫わない） ----
  // covers：隠す形のリスト（1つの形＝輪の配列。穴は逆向き。すでに重ね代のぶん内側に縮めてある）
  // rings を渡すと、その形の外接長方形に重なる形だけを使う。重なる形が無ければ null
  function coverTool(covers, rings) {
    if (!covers || !covers.length) return null;
    let hit = covers;
    if (rings) { const bb = G.bboxOfRings(rings); hit = covers.filter((c) => { const cb = G.bboxOfRings(c); return !(cb.x1 < bb.x0 || cb.x0 > bb.x1 || cb.y1 < bb.y0 || cb.y0 > bb.y1); }); }
    if (!hit.length) return null;
    return { hit, edges: G.edgesOf([].concat(...hit)), out: (p) => !hit.some((c) => G.inside(p, c)) };   // out：隠れない所
  }
  // 輪の辺をすべて交点で切り、残す辺だけで輪につなぎ直す（見えている所の輪で使う）
  // groups：[{ rings, own }]。decide(s, p, q, L, R)：短い辺 p→q を、その向きで残すなら 1、逆向き（q→p）で残すなら -1、捨てるなら 0
  //   s.own はその辺の持ち主、L・R は辺の左・右のごく近く（0.0001mm）の点
  function rebuildRings(groups, decide) {
    const segs = [];
    const addRing = (r, own) => { for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (a[0] === b[0] && a[1] === b[1]) continue;
      segs.push({ a, b, own, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), cut: [] }); } };
    groups.forEach((g) => g.rings.forEach((r) => addRing(r, g.own)));
    // 交点：同じ点の値を両方の辺に入れる（相手の端の点に当たるときは、その端の点そのものを使う）
    const E = 1e-9, order = segs.slice().sort((p, q) => p.x0 - q.x0);
    for (let i = 0; i < order.length; i++) {
      const s = order[i];
      for (let j = i + 1; j < order.length && order[j].x0 <= s.x1; j++) {
        const t = order[j]; if (t.y1 < s.y0 || t.y0 > s.y1) continue;
        const rx = s.b[0] - s.a[0], ry = s.b[1] - s.a[1], sx = t.b[0] - t.a[0], sy = t.b[1] - t.a[1], den = rx * sy - ry * sx;
        const qx = t.a[0] - s.a[0], qy = t.a[1] - s.a[1];
        if (Math.abs(den) < 1e-9 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) + 1e-12)) {
          // 平行：同じ直線の上で重なっているときは、互いの端の点で切る
          if (Math.abs(qx * ry - qy * rx) > 1e-6 * (Math.hypot(rx, ry) + 1)) continue;
          const onS = (c) => { const u = ((c[0] - s.a[0]) * rx + (c[1] - s.a[1]) * ry) / (rx * rx + ry * ry); if (u > E && u < 1 - E) s.cut.push([u, c]); };
          const onT = (c) => { const u = ((c[0] - t.a[0]) * sx + (c[1] - t.a[1]) * sy) / (sx * sx + sy * sy); if (u > E && u < 1 - E) t.cut.push([u, c]); };
          onS(t.a); onS(t.b); onT(s.a); onT(s.b); continue;
        }
        const u = (qx * sy - qy * sx) / den, v = (qx * ry - qy * rx) / den;
        if (u < -E || u > 1 + E || v < -E || v > 1 + E) continue;
        const sIn = u > E && u < 1 - E, tIn = v > E && v < 1 - E;
        if (!sIn && !tIn) continue;
        const pt = !tIn ? (v <= E ? t.a : t.b) : !sIn ? (u <= E ? s.a : s.b) : [s.a[0] + rx * u, s.a[1] + ry * u];
        if (sIn) s.cut.push([u, pt]); if (tIn) t.cut.push([v, pt]);
      }
    }
    const from = new Map(), ptOf = new Map(), key = (q) => q[0] + ',' + q[1];
    for (const s of segs) {
      const pts = [s.a, ...s.cut.sort((x, y) => x[0] - y[0]).map((c) => c[1]), s.b];
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < 1e-6) continue;
        const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], e = 1e-3 / l, L = [m[0] - dy * e, m[1] + dx * e], R = [m[0] + dy * e, m[1] - dx * e];
        const d = decide(s, p, q, L, R); if (!d) continue;
        const [a, b] = d > 0 ? [p, q] : [q, p];
        if (!from.has(key(a))) { from.set(key(a), []); ptOf.set(key(a), a); } from.get(key(a)).push(b);
      }
    }
    // 辺をたどって輪にする。計算の誤差で、続きの辺の始まりがほんの少しずれていることがあるので、
    // 行き止まりでは TOL 以内にある、まだ使っていない辺の始まりへ続ける（始まりの点に戻ったら閉じる）
    const TOL = 1, loops = [];
    const nearStart = (q) => { let bk = null, bd = TOL; for (const [k, l] of from) { if (!l.length) continue; const d = dist(ptOf.get(k), q); if (d < bd) { bd = d; bk = k; } } return bk; };
    for (const [k0, list] of from) {
      while (list.length) {
        const p0 = ptOf.get(k0), loop = [p0]; let cur = list.pop(), guard = 0;
        while (key(cur) !== k0 && guard++ < 1e6) {
          loop.push(cur);
          let nx = from.get(key(cur));
          if (!nx || !nx.length) { if (dist(cur, p0) < TOL) break; const k = nearStart(cur); if (k === null) break; nx = from.get(k); }
          cur = nx.pop();
        }
        if (loop.length >= 3 && Math.abs(G.ringArea(loop)) > 4) loops.push(loop);
      }
    }
    return loops;
  }
  // 見えている所の輪：rings（偶奇）から隠す形を全部引いた形。ふちになる短い辺を、見えている所が左になる向きで残す
  // ふちかどうかは、辺の両側のごく近くの点で、その辺の持ち主の形だけを見て決める（細い所でも取り違えないように）
  //   下の形の辺：下の形の側が隠れていなければふち（向きは下の形の側が左）
  //   隠す形の辺：両側とも下の形の中で、隠す形の外側がほかの隠す形にも隠れていなければふち（向きは隠す形の外側が左）
  function visibleRings(rings, cv) {
    const inA = (p) => G.inside(p, rings), inOther = (p, k) => cv.hit.some((c, j) => j !== k && G.inside(p, c));
    return rebuildRings([{ rings, own: -1 }].concat(cv.hit.map((c, k) => ({ rings: c, own: k }))), (s, p, q, L, R) => {
      if (s.own < 0) { const left = inA(L); return cv.out(left ? L : R) ? (left ? 1 : -1) : 0; }
      const cl = G.inside(L, cv.hit[s.own]), pr = cl ? R : L, pc = cl ? L : R;
      if (!inA(pr) || !inA(pc) || inOther(pr, s.own)) return 0;
      return cl ? -1 : 1;
    });
  }
  // 形（輪の配列・偶奇）を d（0.1mm）だけ内側に縮める。d が負なら |d| だけ外へ広げる
  // 輪をずらしてつなぎ直すやり方は、細い所がつぶれる・へこみがねじれる・広げた形どうしが重なる所で壊れやすいので、
  // 細かい升目の点ごとに「元のふちまでの距離（形の中は正、外は負）」を出し、その値が d になる等高線を輪にする（マーチングスクエア）。
  // 升目の辺の上の交点で輪をつなぐので、輪は必ず閉じて、ねじれない
  function shrinkShape(sh0, d) {
    if (!d) return sh0;
    const sh = sh0.map((r) => r.filter((p, i) => dist(p, r[(i + 1) % r.length]) > 1e-6)).filter((r) => r.length >= 3); if (!sh.length) return [];
    const e = Math.abs(d), bb = G.bboxOfRings(sh);
    // 升目の幅 h：ずらす幅の 1/4（0.1〜0.5mm）。点が多すぎるときは粗くする
    let h = Math.max(1, Math.min(5, e / 4)), pad, W, H;
    const size = () => { pad = (d < 0 ? e : 0) + h * 3; W = Math.ceil((bb.w + pad * 2) / h) + 1; H = Math.ceil((bb.h + pad * 2) / h) + 1; };
    size(); while (W * H > 1.5e6) { h *= 1.4; size(); }
    const x0 = bb.x0 - pad, y0 = bb.y0 - pad, C = e + h * 2;   // C：距離はここまで測れば足りる（それより遠い点は C とみなす）
    // 元のふちまでの距離：辺ごとに、まわり C の範囲の点だけを更新する
    const dd = new Float32Array(W * H).fill(C);
    for (const r of sh) for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - C - x0) / h)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + C - x0) / h));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - C - y0) / h)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + C - y0) / h));
      for (let j = j0; j <= j1; j++) { const py = y0 + j * h; for (let i = i0; i <= i1; i++) {
        const px = x0 + i * h, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)), v = Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t), o = j * W + i;
        if (v < dd[o]) dd[o] = v;
      } }
    }
    // 形の中かどうか：行ごとに、辺と横線の交点を数える（偶奇）
    const rows = Array.from({ length: H }, () => []);
    for (const r of sh) for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length]; if (a[1] === b[1]) continue;
      const ja = Math.ceil((Math.min(a[1], b[1]) - y0) / h), jb = Math.floor((Math.max(a[1], b[1]) - y0) / h);
      for (let j = Math.max(0, ja); j <= Math.min(H - 1, jb); j++) { const py = y0 + j * h; if ((a[1] > py) !== (b[1] > py)) rows[j].push(a[0] + (b[0] - a[0]) * (py - a[1]) / (b[1] - a[1])); }
    }
    // g ≥ 0 の所が新しい形。縮めるとき g＝距離−e（中で e より深い所）、広げるとき g＝距離＋e（外でも e 以内の所）
    const g = new Float32Array(W * H);
    for (let j = 0; j < H; j++) {
      const xs = rows[j].sort((p, q) => p - q); let c = 0;
      for (let i = 0; i < W; i++) {
        const px = x0 + i * h; while (c < xs.length && xs[c] < px) c++;
        const o = j * W + i, sd = c % 2 ? dd[o] : -dd[o]; let v = d > 0 ? sd - e : sd + e; if (v === 0) v = -1e-6; g[o] = v;
      }
    }
    return marchLoops(g, W, H, x0, y0, h);
  }

  // マーチングスクエア：升目の値 g（W×H、原点 x0,y0、幅 h）が正の所を囲む輪を返す
  function marchLoops(g, W, H, x0, y0, h) {
    // マーチングスクエア：升目の辺の上の交点（辺の番号で識別）を、ます目ごとに線でつなぐ
    const pt = new Map(), adj = new Map();
    const hId = (i, j) => j * W + i, vId = (i, j) => W * H + j * W + i;
    const cross = (id, ia, ja, ib, jb) => { if (!pt.has(id)) { const ga = g[ja * W + ia], gb = g[jb * W + ib], t = ga / (ga - gb); pt.set(id, [x0 + (ia + (ib - ia) * t) * h, y0 + (ja + (jb - ja) * t) * h]); } return id; };
    const link = (p, q) => { if (!adj.has(p)) adj.set(p, []); if (!adj.has(q)) adj.set(q, []); adj.get(p).push(q); adj.get(q).push(p); };
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const c0 = g[j * W + i] > 0, c1 = g[j * W + i + 1] > 0, c2 = g[(j + 1) * W + i + 1] > 0, c3 = g[(j + 1) * W + i] > 0;
      if (c0 === c1 && c1 === c2 && c2 === c3) continue;
      // 辺：e0＝上（c0-c1）、e1＝右（c1-c2）、e2＝下（c2-c3）、e3＝左（c3-c0）
      const E = [c0 !== c1 ? cross(hId(i, j), i, j, i + 1, j) : -1, c1 !== c2 ? cross(vId(i + 1, j), i + 1, j, i + 1, j + 1) : -1,
        c2 !== c3 ? cross(hId(i, j + 1), i + 1, j + 1, i, j + 1) : -1, c3 !== c0 ? cross(vId(i, j), i, j + 1, i, j) : -1];
      const on = E.filter((x) => x >= 0);
      if (on.length === 2) link(on[0], on[1]);
      else {
        // 鞍点（対角の角だけが中）：ます目の真ん中の値で、中どうしがつながるかを決める
        const mid = (g[j * W + i] + g[j * W + i + 1] + g[(j + 1) * W + i + 1] + g[(j + 1) * W + i]) / 4 > 0;
        if (c0 === mid) { link(E[0], E[1]); link(E[2], E[3]); } else { link(E[3], E[0]); link(E[1], E[2]); }
      }
    }
    // 交点はどれも2本の線につながっているので、たどれば閉じた輪になる
    const used = new Set(), loops = [];
    for (const start of adj.keys()) {
      if (used.has(start)) continue;
      const loop = []; let prev = -1, cur = start;
      for (let guard = 0; guard < 1e7; guard++) {
        used.add(cur); loop.push(pt.get(cur));
        const nb = adj.get(cur), nx = nb[0] !== prev ? nb[0] : nb[1];
        if (nx === undefined || nx === start) break;
        if (used.has(nx)) break;
        prev = cur; cur = nx;
      }
      const r = G.simplifyRing(loop, Math.min(0.25, h * 0.1));
      if (r.length >= 3 && Math.abs(G.ringArea(r)) > 4) loops.push(r);
    }
    return loops;
  }

  // 切れた列を、端の近いものどうしで並べ直してつなぐ（gap より遠いときは別の列のまま）
  function chainRuns(runs, gap) {
    const left = runs.filter((r) => r.length >= 2), out = []; let cur = null;
    while (left.length) {
      let bi = 0, rev = false, bd = Infinity;
      if (cur) left.forEach((r, i) => { const a = dist(cur[cur.length - 1], r[0]), z = dist(cur[cur.length - 1], r[r.length - 1]); if (a < bd) { bd = a; bi = i; rev = false; } if (z < bd) { bd = z; bi = i; rev = true; } });
      const r = left.splice(bi, 1)[0], st = rev ? r.slice().reverse() : r;
      if (cur && bd <= gap) cur.push(...st); else { cur = st.slice(); out.push(cur); }
    }
    return out;
  }
  // できた縫い目の列を、隠れる所で切る（切れた断片は別の列にする）
  function cutRuns(runs, cv) {
    if (!cv) return runs;
    const out = []; for (const run of runs) out.push(...G.clipPolylineBy(run, cv.edges, cv.out));
    return out;
  }

  // ---- 面 ----
  // fills2.js の塗り（蛇行・クロスステッチ・同心円・ジグザグ・あみ目）。density はそれぞれの「間隔・マスの大きさ」
  const FILL2 = {
    stipple: (b, rings, from) => ES.fills2.meander(rings, { sp: b.density * MM, len: (b.len || 2) * MM, seed: b.seed || 1, maxLen: (b.maxLen || 7) * MM }, from),
    cross: (b, rings, from) => ES.fills2.cross(rings, { size: b.density * MM, maxLen: (b.maxLen || 7) * MM }, from),
    // 同心円のグラデーション（radial のみ）：円の間隔を中心からの距離で変える。b.grad.c があれば円の中心もそこにする（止める所の指定が優先）
    circles: (b, rings, from, ang, gr) => { const rg = gr && gr.type === 'radial' ? gr : null;
      return ES.fills2.concentricCircles(rings, { sp: b.density * MM, len: (b.len || 2.5) * MM, maxLen: (b.maxLen || 7) * MM, center: b.start === 'pin' && b.pins ? b.pins[0] : (rg && Array.isArray(b.grad.c) ? rg.c : undefined), spAt: rg ? rg.byDist : undefined }, from); },
    zigzagf: (b, rings, from, ang) => ES.fills2.zigzagFill(rings, { sp: b.density * MM, angle: ang, amp: (b.zzAmp || 1.5) * MM, wave: (b.zzWave || 6) * MM, len: (b.len || 3) * MM, maxLen: (b.maxLen || 7) * MM }, from),
    hatch: (b, rings, from, ang) => ES.fills2.crossHatch(rings, { sp: b.density * MM, angle: ang, len: (b.len || 3) * MM, maxLen: (b.maxLen || 7) * MM }, from),
    // fills3.js の手刺しゅう風の縫い方と織り柄（v0.17）
    stem: (b, rings, from, ang) => F3() && F3().stem(rings, { sp: b.density * MM, len: (b.len || 2.5) * MM, angle: ang, follow: b.stemFollow || 'dir', maxLen: (b.maxLen || 7) * MM }, from),
    outlinef: (b, rings, from, ang) => F3() && F3().stem(rings, { sp: b.density * MM, len: (b.len || 2.5) * MM, angle: ang, follow: b.stemFollow || 'dir', style: 'outline', maxLen: (b.maxLen || 7) * MM }, from),
    backf: (b, rings, from, ang) => F3() && F3().stem(rings, { sp: b.density * MM, len: (b.len || 2) * MM, angle: ang, follow: b.stemFollow || 'dir', style: 'back', maxLen: (b.maxLen || 7) * MM }, from),
    longshort: (b, rings, from, ang) => F3() && F3().longShort(rings, { sp: b.density * MM, len: (b.len || 6) * MM, angle: ang, jitter: b.lsJitter != null ? b.lsJitter : 0.35, seed: b.seed || 1, maxLen: (b.maxLen || 7) * MM }, from),
    fishbone: (b, rings, from, ang) => F3() && F3().fishbone(rings, { sp: b.density * MM, angle: ang, spine: b.dirs && b.dirs[0] ? cubicPts(b.dirs[0], 2) : undefined, cross: (b.fbCross != null ? b.fbCross : 1) * MM, maxLen: (b.maxLen || 7) * MM }, from),
    flame: (b, rings, from, ang) => F3() && F3().flame(rings, { sp: b.density * MM, len: (b.len || 5) * MM, angle: ang, amp: (b.flAmp || 2.5) * MM, wave: (b.flWave || 6) * MM, maxLen: (b.maxLen || 7) * MM }, from),
    basket: (b, rings, from, ang) => F3() && F3().basket(rings, { size: (b.len || 4) * MM, sp: b.density * MM, angle: ang, maxLen: (b.maxLen || 7) * MM }, from),
    program: (b, rings, from, ang) => F3() && F3().program(rings, { sp: b.density * MM, len: (b.len || 4) * MM, angle: ang, pattern: b.pattern || 'diamond', size: (b.patSize || 6) * MM, maxLen: (b.maxLen || 7) * MM }, from),
  };
  // ---- 柱として縫う面のサテン（v0.26）：形の中心線から左右のふち（レール）を求め、柱のサテンと同じく左右へ交互に糸を渡す ----
  // 「形に沿う」と「向き線どおり（向き線2本以上）」に使う。向き線は横木（左右のふちのどこを結ぶか）。js/railsatin.js
  // 穴のある形・縫い残しの出る形（枝分かれなど）は null と理由を返し、今までの縫い方にもどす（黙ってもどさない）
  function genRailSatin(b, shape, visRings, cv, dirs, from) {
    if (!ES.railsatin) return { note: null };
    // 穴：ある輪の点がすべて別の輪の中にある（輪の一部がはみ出していれば穴ではない。円を少しずらして抜いた三日月など）
    const holed = shape.some((r, i) => shape.some((o, j) => j !== i && r.every((q, k) => k % 4 || G.inside(q, [o]))));
    if (holed) return { note: '穴のある形なので、段で埋めています' };
    const rungs = b.satinFlow === 'shape' ? (b.dirsAuto === false && dirs ? dirs.map((d) => [d[0], d[3]]) : null) : dirs.map((d) => [d[0], d[3]]);
    const sp = Math.max(1.5, b.density * MM) * 2;   // 柱の間隔（同じ側の針の間）。面の間隔は糸と糸の間なので倍
    // v0.26：内側を短くしない（短くした糸の端が仕上がりでくしの歯に見えた）。内側の詰まりは railsatin が左右の進み方の比 3 倍までに抑える
    let res; try { res = ES.railsatin.build(shape, { sp, maxL: (b.maxLen || 7) * MM, shorten: 0, underlay: b.ul !== 'none', rungs, from }); } catch (e) { return { note: '形から左右のふちを求められなかったので、段で埋めています' }; }
    if (!res || !res.top.length) return { note: '形から左右のふちを求められなかったので、段で埋めています' };
    // 縫い残し：形の中（ふちから 0.3mm 内側）の点のうち、糸から 0.6mm 以上離れた点が 3% を超えたら、柱では縫えない形（枝分かれなど）
    const segs = [], cell = 20, grid = new Map();
    res.top.forEach((run) => { for (let i = 1; i < run.length; i++) { const a = run[i - 1], c = run[i], k = segs.length; segs.push([a, c]); const x0 = Math.floor(Math.min(a[0], c[0]) / cell), x1 = Math.floor(Math.max(a[0], c[0]) / cell), y0 = Math.floor(Math.min(a[1], c[1]) / cell), y1 = Math.floor(Math.max(a[1], c[1]) / cell); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const key = x + ',' + y; (grid.get(key) || grid.set(key, []).get(key)).push(k); } } });
    const segD = (p, a, c) => { const dx = c[0] - a[0], dy = c[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
    const bb = G.bboxOfRings(shape), inner = insetRings(shape, 3); let all = 0, miss = 0;
    for (let y = bb.y0; y <= bb.y1; y += 5) for (let x = bb.x0; x <= bb.x1; x += 5) {
      const p = [x, y]; if (!G.inside(p, inner)) continue; all++;
      let d = Infinity; const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      for (let gx = cx - 1; gx <= cx + 1 && d >= 6; gx++) for (let gy = cy - 1; gy <= cy + 1 && d >= 6; gy++) for (const k of grid.get(gx + ',' + gy) || []) { d = Math.min(d, segD(p, segs[k][0], segs[k][1])); if (d < 6) break; }
      if (d >= 6) miss++;
    }
    if (all && miss / all > 0.03) return { note: '枝分かれなどで柱として縫えない所があるので、段で埋めています' };
    let ul = res.ul, top = res.top;
    if (cv) { ul = cutRuns(ul, cv); top = joinInside(cutRuns(top, cv), visRings, 150, true); }
    return { ul, top, note: null };
  }
  const F3 = () => ES.fills3 || null;
  function genFill(b, from, covers) {
    let rings = ringsOf(b); if (!rings.length) return { ul: [], top: [] };
    // 下に隠れる所を縫わない：あとから縫う面（covers）に隠れる所を引いた「見えている所」を、形として縫う（下縫いも）
    const shape = rings, cv = coverTool(covers, rings);
    if (cv) { rings = visibleRings(rings, cv); if (!rings.length) return { ul: [], top: [] }; }
    const sp = Math.max(1.5, b.density * MM), dirs = b.dirs && b.dirs.length ? b.dirs : null;
    // 密度のグラデーション（本縫いだけ。下縫いは変えない）。間隔の決め方は元の形で（隠れる所があっても変わらないように）
    const gr = b.grad ? gradOf(b.grad, shape, b.density) : null;
    const baseAng = dirs ? angOfLine(dirs[0]) : Math.PI / 4;
    const o = { mode: b.type === 'satin' ? 'satin' : 'tatami', len: (b.len || 4) * MM, k: b.stagger === '1/3' ? 3 : 4, stagger: b.stagger,
      pull: (b.pull || 0) * MM / 2, maxLen: (b.maxLen || 7) * MM, minEnd: Math.max(3, (b.minLen || 0.1) * MM * 3) };
    let ul = [];
    // 下縫い：本縫いと直角のタタミ（ふちから少し内側）。「ふち」は内側を一周
    // 模様は針目がまばらで下縫いが透けるので、おまかせのときは下縫いなし
    const ulType = b.ul === 'auto' ? (['motif', 'stipple', 'cross', 'hatch'].includes(b.type) ? 'none' : 'tatami') : b.ul;
    if (ulType !== 'none') {
      const inset = insetRings(rings, (b.ulInset != null ? b.ulInset : 0.3) * MM);
      if (ulType === 'edge') ul = inset.map((r) => G.resample(rotateClosest(r, from).concat([rotateClosest(r, from)[0]]), 2 * MM));
      else {
        const rows = makeRows(inset, null, Math.max(15, sp * 5), baseAng + Math.PI / 2);
        ul = joinInside(sewSections(sectionsOf(rows, inset), { mode: 'tatami', len: 3 * MM, k: 2, pull: 0, maxLen: 7 * MM, minEnd: 5 }, from, connOK(rings)), inset, 150, !!cv);
      }
    }
    const fromTop = ul.length ? ul[ul.length - 1][ul[ul.length - 1].length - 1] : from;
    let top;
    let railRes = null;
    if (b.type === 'motif' && motifs[b.motif]) top = genMotifFill(b, rings, (p) => G.inside(p, rings), fromTop, motifs[b.motif]);
    else if (b.type === 'contour' || b.type === 'spiral') top = genContour(rings, sp, o, fromTop, b.type === 'spiral');
    else if (b.type === 'radial') top = genRadial(rings, sp, o, fromTop);
    else if (FILL2[b.type] && ES.fills2) top = FILL2[b.type](b, rings, fromTop, baseAng * 180 / Math.PI, gr);
    // 柱として縫うサテン（v0.26）：形に沿う・向き線どおり（向き線2本以上）。縫えない形は理由を残して今までの縫い方へ
    else if (b.type === 'satin' && !gr && !b.sym && ES.railsatin && (b.satinFlow === 'shape' || (b.satinFlow === 'dirs' && dirs && dirs.length >= 2)) && (railRes = genRailSatin(b, shape, rings, cv, dirs, from)).top) { top = railRes.top; ul = railRes.ul; }
    // 形に沿うサテン（v0.22）：糸の向きは元の形から、段は見えている形の中にだけ。対称・グラデーションのある面は今までどおり
    else if (b.type === 'satin' && b.satinFlow === 'shape' && !gr && !b.sym && ES.textsatin) top = genShapeSatin(b, shape, rings, dirs, sp, o, fromTop);
    // 輪郭・うず巻きも、見えている所の輪（島と穴）をそのまま縫うので、あとから切らない
    if (!top) {
      const useDirs = b.type === 'satin' || b.type === 'tatami' ? dirs : null;
      const iso = useDirs && useDirs.length >= 2 && !gr ? isoRows(rings, useDirs, sp) : null;
      if (iso) {
        // 途中からの段を先に縫う（つなぎの糸が、あとから縫う端から端までの段の下に隠れる）
        const ok = connOK(rings), a = sewPieces(iso.part, o, fromTop, ok), e = a.length ? a[a.length - 1][a[a.length - 1].length - 1] : fromTop;
        top = joinInside(a.concat(sewPieces(iso.full, o, e, ok)), rings, 150, !!cv);
      } else if (useDirs && useDirs.length >= 2) {
        const isIn = (p) => G.inside(p, rings);
        top = joinInside(sewPieces(streamRows(rings, useDirs, sp, isIn, gr), o, fromTop, connOK(rings)), rings, 150, !!cv);
      } else {
        const rows = gr ? makeRowsGrad(rings, useDirs, gr, useDirs ? null : baseAng) : makeRows(rings, useDirs, sp, useDirs ? null : baseAng);
        top = joinInside(sewSections(sectionsOf(rows, rings), o, fromTop, connOK(rings), true), rings, 150, !!cv, cv || true);
      }
    }
    return { ul, top, note: railRes && railRes.note ? railRes.note : null };
  }
  // ---- 形に沿う面のサテン：genTextSatin と同じ仕組みで、面の形（shape）から向きの場を作り、見えている形（rings）の中に段を置く ----
  // 間隔：面の密度は「糸と糸の間」なので sp = density（文字は同じ側の針の間隔なので半分）。下縫いは genFill が先に作る
  // 戻り値：針の列の配列。段が1本も取れなければ null（今までの縫い方にもどす）
  // 段が扇形に開く所（カーブの外側）は、隣どうしの段のすき間が間隔の 1.25 倍を超えたら、真ん中に途中からの段を足す（外側でちょうど間隔 sp になるように。内側は段が先で止まる）
  const MIDFILL = 1.25;
  // 横木の向きの場：向き線を細かい線分にし、点 p での向きは、各向き線の一番近い点の接線を 1/(d²+ε) の重みで平均（向きは180°同じ。角度を2倍にして平均）
  function rungField(dirs) {
    const rungs = dirs.map((g) => { const sm = G.resample(cubicPts(g, 0.5), 4, false); return sm.map((p, i) => { const a = sm[Math.max(0, i - 1)], c = sm[Math.min(sm.length - 1, i + 1)], t = Math.atan2(c[1] - a[1], c[0] - a[0]); return [p[0], p[1], Math.cos(2 * t), Math.sin(2 * t)]; }); });
    const EPS = 25, cache = new Map();   // ε = (0.5mm)²
    return (p) => {
      const key = Math.round(p[0] / 2) + ',' + Math.round(p[1] / 2), c = cache.get(key); if (c) return c;
      let cx = 0, cy = 0;
      for (const g of rungs) { let bd = Infinity, bt = null; for (const q of g) { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; bt = q; } }
        const w = 1 / (bd + EPS); cx += w * bt[2]; cy += w * bt[3]; }
      const t = Math.atan2(cy, cx) / 2, v = [Math.cos(t), Math.sin(t)]; cache.set(key, v); return v;
    };
  }
  function genShapeSatin(b, shape, rings, dirs, sp, o0, from) {
    const TS = ES.textsatin;
    // 横木が近くにない所（とても太い所）の向き：向き線から（無ければ形の短い方向）
    const bb = G.bboxOfRings(shape);
    const fb = dirs && dirs.length >= 2 ? flowField(dirs, sp) : (() => { const a = dirs ? angOfLine(dirs[0]) : (bb.w < bb.h ? 0 : Math.PI / 2), v = [Math.cos(a), Math.sin(a)]; return () => v; })();
    // 向き線を自分で引いたとき（dirsAuto === false）は、向き線を横木として使う（自動の横木は使わない）
    const field = b.dirsAuto === false && dirs && dirs.length ? rungField(dirs) : TS.fieldOf(TS.ribsOf(shape, { step: 2, maxW: 150 }), fb, { sigma: 1.5 });
    const nearEdge = TS.nearEdgeFn(rings);
    const o = { mode: 'satin', pull: o0.pull, maxLen: o0.maxLen, len: (b.len || 2) * MM };
    const lines = streamRows(rings, null, sp, TS.insideFn(rings), null, { field, outerFirst: true, midFill: MIDFILL, keepShort: (pts) => G.polyLen(pts) >= 1.5 && nearEdge(pts[0], 1) && nearEdge(pts[pts.length - 1], 1) });
    if (!lines.length) return null;
    const parts = TS.partsOf(rings).map((pr) => ({ rings: pr, lines: [] }));
    for (const l of lines) { const m = l[Math.floor(l.length / 2)], pt = parts.find((x) => G.inside(m, x.rings)) || parts[0]; pt.lines.push(l); }
    // 形の順：今の針の位置から一番近い形から
    const left = parts.filter((x) => x.lines.length), top = []; let c = from;
    while (left.length) {
      let bi = 0, bd = Infinity;
      if (c) left.forEach((x, i) => { for (const l of x.lines) { const d = Math.min(dist(c, l[0]), dist(c, l[l.length - 1])); if (d < bd) { bd = d; bi = i; } } });
      const x = left.splice(bi, 1)[0], isIn = TS.insideFn(x.rings);
      const runs = joinInside(TS.planRows(x.lines, c, { sp, adj: 10, len: o.len, isIn, stitch: (pts, rev, k) => pieceStitches({ pts, u0: 0, r: k }, o, rev) }), x.rings, 150, true);
      if (runs.length) { top.push(...runs); const lr = runs[runs.length - 1]; c = lr[lr.length - 1]; }
    }
    // 形の外（0.3mm 超）を通る線（段から段への渡りが穴を横切るなど）は、そこで切り、形の中をたどってつなぐ。たどれなければ別の run（糸切り）
    if (b.dirsAuto === false) {
      const outside = (a, e) => { const L = dist(a, e), m = Math.max(1, Math.ceil(L / 2)); for (let j = 0; j <= m; j++) { const q = lerp(a, e, j / m); if (!G.inside(q, rings) && ringDist(q, rings) > 3) return true; } return false; };
      let bad = false; const cut = [];
      for (const r of top) { let cur = [r[0]]; for (let i = 1; i < r.length; i++) { if (outside(r[i - 1], r[i])) { bad = true; cut.push(cur); cur = [r[i]]; } else cur.push(r[i]); } cut.push(cur); }
      if (bad) { const runs = cut.filter((r) => r.length > 1); return joinInside(runs, rings, 150, true); }
    }
    return top;
  }
  function ringDist(p, rings) { let d = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], e = r[(i + 1) % r.length], dx = e[0] - a[0], dy = e[1] - a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); d = Math.min(d, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t)); } return d; }
  // ---- 文字のサテン：線の向きと直角に糸を渡す ----
  // 文字の輪郭から「線を横切る向き」の場を作り（textsatin.js）、その場に沿う流線を段にして、1段を1針で渡す。
  // 間隔：密度は柱のサテンと同じく「同じ側の針の間隔」なので、となりの糸どうしは密度の半分。
  // 縫う順：つながった形（字やはなれた画）ごとに、下縫いを全部縫ってから、本縫いを逆の順で縫う（下縫いの終わりから本縫いに入る）
  function genTextSatin(b, from) {
    const rings = ringsOf(b); if (!rings.length) return { ul: [], top: [] };
    const TS = ES.textsatin, sp = Math.max(1.5, b.density * MM / 2), dirs = b.dirs && b.dirs.length ? b.dirs : null;
    // 横木が近くにない所（線の太すぎる所など）の向き：向き線から（無ければ縦）
    const fb = dirs && dirs.length >= 2 ? flowField(dirs, sp) : (() => { const a = dirs ? angOfLine(dirs[0]) : Math.PI / 2, v = [Math.cos(a), Math.sin(a)]; return () => v; })();
    const field = TS.fieldOf(TS.ribsOf(rings, { step: 2, maxW: 150 }), fb, { sigma: 1.5 });
    // 細い線（明朝の横画など、間隔の2倍より細い所）の段は、両端がふちに届いているものだけ残す（交わる所の半端な線は捨てる）
    const nearEdge = TS.nearEdgeFn(rings);
    const o = { mode: 'satin', pull: (b.pull || 0) * MM / 2, maxLen: (b.maxLen || 7) * MM, len: (b.len || 2) * MM };
    const lines = streamRows(rings, null, sp, TS.insideFn(rings), null, { field, noGapFill: true, keepShort: (pts) => G.polyLen(pts) >= 1.5 && nearEdge(pts[0], 1) && nearEdge(pts[pts.length - 1], 1) });
    // 段を、つながった形ごとに分ける
    const parts = TS.partsOf(rings).map((pr) => ({ rings: pr, lines: [] }));
    for (const l of lines) { const m = l[Math.floor(l.length / 2)], pt = parts.find((x) => G.inside(m, x.rings)) || parts[0]; pt.lines.push(l); }
    // 形の順：今の針の位置から一番近い形から
    const order = [], left = parts.filter((x) => x.lines.length); let cur = from;
    while (left.length) {
      let bi = 0, bd = Infinity;
      if (cur) left.forEach((x, i) => { for (const l of x.lines) { const d = Math.min(dist(cur, l[0]), dist(cur, l[l.length - 1])); if (d < bd) { bd = d; bi = i; } } });
      const x = left.splice(bi, 1)[0]; order.push(x);
      // ふちの下縫いは入った所に戻ってくるので、次の形は入口の近くから探す
      let e = x.lines[0][0];
      if (cur) for (const l of x.lines) for (const p of [l[0], l[l.length - 1]]) if (dist(cur, p) < dist(cur, e)) e = p;
      cur = e;
    }
    // 下縫い：ふち（内側に寄せた輪のうち、形の中でふちから離れている所だけ。細い所や輪郭の小さなねじれで外に出ないように）、またはタタミ
    const ul = [];
    let ulEnd = from;
    if (b.ul !== 'none') {
      const ins = (b.ulInset != null ? b.ulInset : 0.3) * MM;
      for (const x of order) {
        let runs;
        if (b.ul === 'tatami') {
          const sh = insetRings(x.rings, ins);
          const rows = makeRows(sh, null, Math.max(15, b.density * MM * 5), 0);
          runs = sewSections(sectionsOf(rows, sh), { mode: 'tatami', len: 3 * MM, k: 2, pull: 0, maxLen: 7 * MM, minEnd: 5 }, ulEnd, connOK(x.rings));
        } else {
          runs = TS.edgeUnderlay(x.rings, ins, ulEnd);
        }
        runs = joinInside(runs, x.rings, 150, true);
        if (runs.length) { ul.push(...runs); const lr = runs[runs.length - 1]; ulEnd = lr[lr.length - 1]; }
      }
    }
    // 本縫い：形の順を逆にたどる（下縫いの終わった形から）。下縫いが無ければ、そのままの順
    const seq = ul.length ? order.slice().reverse() : order, top = [];
    let c = ul.length ? ulEnd : from;
    for (const x of seq) {
      const isIn = TS.insideFn(x.rings);
      const runs = joinInside(TS.planRows(x.lines, c, { sp, adj: 10, len: o.len, isIn, stitch: (pts, rev, k) => pieceStitches({ pts, u0: 0, r: k }, o, rev) }), x.rings, 150, true);
      if (runs.length) { top.push(...runs); const lr = runs[runs.length - 1]; c = lr[lr.length - 1]; }
    }
    return { ul, top };
  }
  // ---- 島（つながった形）に分ける ----
  // 戻り値：島の配列。1つの島＝[外側の輪, その中の穴…]（偶奇の入れ子で、穴は一番近くで囲む外側の輪に付ける）
  function islandsOf(rings) {
    const depth = rings.map((r, i) => rings.reduce((n, o, j) => n + (j !== i && G.inside(r[0], [o]) ? 1 : 0), 0));
    const isl = [], own = new Map();
    rings.forEach((r, i) => { if (depth[i] % 2 === 0) { const x = [r]; isl.push(x); own.set(i, x); } });
    rings.forEach((r, i) => {
      if (depth[i] % 2 === 0) return;
      let best = null;
      rings.forEach((o, j) => { if (depth[j] === depth[i] - 1 && G.inside(r[0], [o])) best = j; });
      if (best != null) own.get(best).push(r);
    });
    return isl;
  }
  // 形のふちまでの距離の升目（形の中は正、外は負）。ふちの近くは辺までの正確な距離、離れた所は近くの升目の「一番近いふちの点」を受け継いで求める
  function distField(rings, h) {
    const bb = G.bboxOfRings(rings), pad = h * 2;
    let W, H; const size = () => { W = Math.ceil((bb.w + pad * 2) / h) + 1; H = Math.ceil((bb.h + pad * 2) / h) + 1; };
    size(); while (W * H > 1.2e6) { h *= 1.25; size(); }
    const x0 = bb.x0 - pad, y0 = bb.y0 - pad, N = W * H, d = new Float64Array(N).fill(Infinity), px = new Float64Array(N), py = new Float64Array(N), B = h * 2;
    for (const r of rings) for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - B - x0) / h)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + B - x0) / h));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - B - y0) / h)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + B - y0) / h));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const X = x0 + i * h, Y = y0 + j * h, t = Math.max(0, Math.min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / l2)), qx = a[0] + dx * t, qy = a[1] + dy * t, v = Math.hypot(X - qx, Y - qy), o = j * W + i;
        if (v < d[o]) { d[o] = v; px[o] = qx; py[o] = qy; }
      }
    }
    // 2回なめて、となりの升目の「一番近いふちの点」を受け継ぐ
    const take = (o, n, X, Y) => { if (d[n] === Infinity) return; const v = Math.hypot(X - px[n], Y - py[n]); if (v < d[o]) { d[o] = v; px[o] = px[n]; py[o] = py[n]; } };
    for (let j = 0; j < H; j++) {
      const Y = y0 + j * h;
      for (let i = 0; i < W; i++) { const o = j * W + i, X = x0 + i * h; if (i > 0) take(o, o - 1, X, Y); if (j > 0) { take(o, o - W, X, Y); if (i > 0) take(o, o - W - 1, X, Y); if (i < W - 1) take(o, o - W + 1, X, Y); } }
      for (let i = W - 2; i >= 0; i--) take(j * W + i, j * W + i + 1, x0 + i * h, Y);
    }
    for (let j = H - 1; j >= 0; j--) {
      const Y = y0 + j * h;
      for (let i = W - 1; i >= 0; i--) { const o = j * W + i, X = x0 + i * h; if (i < W - 1) take(o, o + 1, X, Y); if (j < H - 1) { take(o, o + W, X, Y); if (i < W - 1) take(o, o + W + 1, X, Y); if (i > 0) take(o, o + W - 1, X, Y); } }
      for (let i = 1; i < W; i++) take(j * W + i, j * W + i - 1, x0 + i * h, Y);
    }
    // 形の中かどうか（偶奇）で符号を付ける
    const rows = Array.from({ length: H }, () => []);
    for (const r of rings) for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length]; if (a[1] === b[1]) continue;
      const ja = Math.ceil((Math.min(a[1], b[1]) - y0) / h), jb = Math.floor((Math.max(a[1], b[1]) - y0) / h);
      for (let j = Math.max(0, ja); j <= Math.min(H - 1, jb); j++) { const Y = y0 + j * h; if ((a[1] > Y) !== (b[1] > Y)) rows[j].push(a[0] + (b[0] - a[0]) * (Y - a[1]) / (b[1] - a[1])); }
    }
    const sd = new Float32Array(N);
    for (let j = 0; j < H; j++) { const xs = rows[j].sort((p, q) => p - q); let c = 0; for (let i = 0; i < W; i++) { const X = x0 + i * h; while (c < xs.length && xs[c] < X) c++; sd[j * W + i] = c % 2 ? d[j * W + i] : -d[j * W + i]; } }
    // 行・列ごとの一番深い値（深い等高線は、そこまで届く行・列だけを調べればよい）
    const rowMax = new Float32Array(H).fill(-Infinity), colMax = new Float32Array(W).fill(-Infinity);
    let max = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = sd[j * W + i]; if (v > max) max = v; if (v > rowMax[j]) rowMax[j] = v; if (v > colMax[i]) colMax[i] = v; }
    return { sd, W, H, x0, y0, h, max, rowMax, colMax };
  }
  // 距離の升目から、ふちから lvl だけ内側の輪。lvl より深い所がある行・列の範囲（とまわり1ます）だけを切り出して調べる
  function levelLoops(F, lvl) {
    let i0 = F.W, i1 = -1, j0 = F.H, j1 = -1;
    for (let j = 0; j < F.H; j++) if (F.rowMax[j] > lvl) { if (j < j0) j0 = j; j1 = j; }
    for (let i = 0; i < F.W; i++) if (F.colMax[i] > lvl) { if (i < i0) i0 = i; i1 = i; }
    if (i1 < 0 || j1 < 0) return [];
    i0 = Math.max(0, i0 - 1); j0 = Math.max(0, j0 - 1); i1 = Math.min(F.W - 1, i1 + 1); j1 = Math.min(F.H - 1, j1 + 1);
    const W = i1 - i0 + 1, H = j1 - j0 + 1, g = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = F.sd[(j + j0) * F.W + i + i0] - lvl; g[j * W + i] = v === 0 ? -1e-6 : v; }
    return marchLoops(g, W, H, F.x0 + i0 * F.h, F.y0 + j0 * F.h, F.h);
  }
  // 点から輪までの一番近い点と、輪の始点からの長さ
  function nearOnRing(ri, p) {
    let best = { d: Infinity, s: 0, q: null }; const r = ri.r;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)), q = [a[0] + dx * t, a[1] + dy * t], d = dist(p, q);
      if (d < best.d) best = { d, s: ri.cum[i] + Math.sqrt(l2) * t, q };
    }
    return best;
  }
  // 輪を、始点からの長さ s の点から1周する点列（終わりは始めと同じ点）
  function loopFrom(ri, s) {
    const L = ri.L, r = ri.r, n = r.length; s = ((s % L) + L) % L;
    let i = 1; while (i < ri.cum.length - 1 && ri.cum[i] < s) i++;
    const seg = ri.cum[i] - ri.cum[i - 1] || 1e-9, p = lerp(r[i - 1], r[i % n], (s - ri.cum[i - 1]) / seg), out = [p];
    for (let k = 0; k < n; k++) { const q = r[(i + k) % n]; if (dist(q, out[out.length - 1]) > 1e-6) out.push(q); }
    out.push(p); return out;
  }
  // 輪郭に沿う・うず巻き：島ごとに、ふちから sp ずつ内側の輪（外側のふちに沿う輪と、穴のまわりに沿う輪）を作って縫う。
  // 輪は「1つ外側の、一番近い輪」を親にした木にして、親から子へ深さ優先でたどる（枝分かれしたら、近い子から順に）。
  //   縫う順は内から外へ（外から内へ組み立ててから逆にする。枝から枝へ移る線が、縫い終わった所の上を渡らないように）
  //   輪郭（contour）：1周ずつ縫う。各周の始まりは、前の周の終わりに近い所から少し（黄金比で決めた長さ）ずらして、継ぎ目が一列にそろわないようにする
  //   うず巻き（spiral）：子が1つの輪は、1周のあいだに少しずつ子の輪へ寄っていき、そのまま子の輪に入る（継ぎ目がない）
  // 島から島へは糸を切る（別の run）。島の中の枝どうしの移動は、まっすぐ形の中を行けるときだけ縫ってつなぐ
  function genContour(rings, sp, o, from, spiral) {
    const runs = []; let cur = from;
    const islands = islandsOf(rings), left = islands.slice();
    while (left.length) {
      // 今の針の位置に一番近い島から
      let bi = 0, bd = Infinity;
      if (cur) left.forEach((isl, i) => { for (const r of isl) for (const p of r) { const d = dist(cur, p); if (d < bd) { bd = d; bi = i; } } });
      const isl = left.splice(bi, 1)[0], got = contourIsland(isl, sp, o, cur, spiral);
      if (got.length) { runs.push(...got); const lr = got[got.length - 1]; cur = lr[lr.length - 1]; }
    }
    return runs;
  }
  function contourIsland(isl, sp, o, from, spiral) {
    const outerSign = Math.sign(G.ringArea(isl[0])) || 1;
    // 輪の向きをそろえる：外側のふちに沿う輪は外側の輪と同じ向き、穴のまわりの輪は逆向き（どれも同じ回り方で縫い進む）
    const orient = (r, sign) => (Math.sign(G.ringArea(r)) === sign ? r : r.slice().reverse());
    const nodes = isl.map((r, i) => ({ r: orient(r, i === 0 ? outerSign : -outerSign), lvl: 0, kids: [] }));
    let prev = nodes.slice();
    // 升目の幅：間隔の半分（0.2〜0.5mm）。等高線は升目の辺の上で補間するので、これで十分なめらか
    const F = distField(isl, Math.max(2, Math.min(5, sp / 2)));
    for (let k = 1; k < 2000 && k * sp < F.max; k++) {
      const loops = levelLoops(F, k * sp).filter((r) => Math.abs(G.ringArea(r)) >= sp * sp * 2);
      if (!loops.length) break;
      const cur = [];
      for (const r0 of loops) {
        // 親：1つ外側の輪のうち、この輪の点から平均して一番近いもの
        const step = Math.max(1, Math.floor(r0.length / 12)), sam = []; for (let i = 0; i < r0.length; i += step) sam.push(r0[i]);
        let par = null, pd = Infinity;
        for (const pn of prev) { pn.ri = pn.ri || ringInfo(pn.r); let t = 0; for (const p of sam) t += nearOnRing(pn.ri, p).d; if (t < pd) { pd = t; par = pn; } }
        const nd = { r: orient(r0, Math.sign(G.ringArea(par.r)) || 1), lvl: k, kids: [] };
        par.kids.push(nd); cur.push(nd);
      }
      prev = cur;
    }
    // 島の中の移動：まっすぐ形の中を通れるか
    const edges = G.edgesOf(isl);
    const straightIn = (a, b) => { const L = dist(a, b); if (L < 8) return true; const a2 = lerp(a, b, Math.min(0.49, 2 / L)), b2 = lerp(b, a, Math.min(0.49, 2 / L)), pcs = G.clipPolyline([a2, b2], isl, edges); return pcs.length === 1 && Math.abs(G.polyLen(pcs[0]) - dist(a2, b2)) < 1; };
    const runs = []; let run = null, cur = from, nLoop = 0;
    const put = (pts) => {
      if (run && dist(cur, pts[0]) <= 300 && straightIn(cur, pts[0])) {
        const tr = dist(cur, pts[0]) > o.len ? G.resample([cur, pts[0]], o.len, false).slice(1, -1) : [];
        run.push(...tr, ...pts);
      } else { run = pts.slice(); runs.push(run); }
      cur = run[run.length - 1];
    };
    const GOLD = 0.6180339887;
    // 1つの輪（と、その子孫）を縫う。子が1つの間は木をそのまま下る（深い形でも積み重ねない）
    const sewTree = (nd) => {
      for (;;) {
        const ri = nd.ri || (nd.ri = ringInfo(nd.r)), st = cur ? nearOnRing(ri, cur).s : 0;
        if (spiral && nd.kids.length === 1) {
          // うず巻き：この輪を1周するあいだに、進んだ割合だけ子の輪へ寄せる
          const kid = nd.kids[0], kri = kid.ri || (kid.ri = ringInfo(kid.r)), lp = loopFrom(ri, st), fine = [lp[0]], stp = Math.max(3, Math.min(10, o.len / 3));
          for (let i = 1; i < lp.length; i++) { const L = dist(lp[i - 1], lp[i]), n = Math.max(1, Math.ceil(L / stp)); for (let m = 1; m <= n; m++) fine.push(lerp(lp[i - 1], lp[i], m / n)); }
          let acc = 0, far = 0; const tot = G.polyLen(fine), pts = [];
          fine.forEach((p, i) => { if (i) acc += dist(fine[i - 1], p); const q = nearOnRing(kri, p); far = Math.max(far, q.d); pts.push(lerp(p, q.q, acc / (tot || 1))); });
          // 子の輪が離れている所がある（形がくびれて輪がつながった所など）ときは寄せない（1周ずつ縫う）
          if (far <= sp * 3) { put(G.resample(G.simplify(pts, 0.3), o.len)); nd = kid; nLoop++; continue; }
        }
        // 輪郭：近い所から、周ごとに始まりを少しずらす。ずらす量は「最初の周からの合計」が 0〜針目1つ分の間でばらつくように決める
        // （毎回同じ向きにずらすと、継ぎ目が斜めの一直線に並ぶので）
        const shift = spiral ? 0 : (((nLoop * GOLD) % 1) - ((Math.max(0, nLoop - 1) * GOLD) % 1)) * o.len;
        put(G.resample(loopFrom(ri, st + shift), o.len)); nLoop++;
        if (!nd.kids.length) return;
        if (nd.kids.length === 1) { nd = nd.kids[0]; continue; }
        // 枝分かれ：今の針の位置に近い子から順に
        const kids = nd.kids.slice();
        while (kids.length) {
          let bi = 0, bd = Infinity;
          kids.forEach((kd, i) => { kd.ri = kd.ri || ringInfo(kd.r); const d = nearOnRing(kd.ri, cur).d; if (d < bd) { bd = d; bi = i; } });
          sewTree(kids.splice(bi, 1)[0]);
        }
        return;
      }
    };
    // 外側の輪と穴のまわりの輪（木の根）を、近い順に
    const roots = nodes.slice();
    while (roots.length) {
      let bi = 0, bd = Infinity;
      if (cur) roots.forEach((nd, i) => { nd.ri = nd.ri || ringInfo(nd.r); const d = nearOnRing(nd.ri, cur).d; if (d < bd) { bd = d; bi = i; } });
      sewTree(roots.splice(bi, 1)[0]);
    }
    // 外から内へ組み立てた順を、まるごと逆にして内から外へ縫う。
    // 外から内へだと、枝分かれした所で次の枝へ移る線が、縫い終わった輪の上を渡って見えてしまう。
    // 逆にすると、移る線はまだ縫っていない所（あとから縫う外側の輪の下）を通るので隠れる（中から外へ縫うと布も外へ逃げてつれにくい）
    return runs.reverse().map((r) => r.reverse());
  }
  // 放射（中心から外へ）。中心付近で密になりすぎないよう、短い線を混ぜる
  // 島（つながった形）ごとに、その島の中心から放射する。島から島へは糸を切る（別の run）。
  // 1本の線が形で何本にも切れるとき（へこんだ形・穴）は、切れた部分をすべて縫い、部分どうしは形の中だけを通ってつなぐ
  function genRadial(rings, sp, o, from) {
    const islands = islandsOf(rings), left = islands.slice(), runs = []; let cur = from;
    while (left.length) {
      let bi = 0, bd = Infinity;
      if (cur) left.forEach((isl, i) => { for (const r of isl) for (const p of r) { const d = dist(cur, p); if (d < bd) { bd = d; bi = i; } } });
      const isl = left.splice(bi, 1)[0];
      const bb = G.bboxOfRings(isl), cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2, R = Math.hypot(bb.w, bb.h) / 2 + 5;
      const n = Math.max(8, Math.ceil(2 * Math.PI * R * 0.6 / sp)), edges = G.edgesOf(isl), pieces = [];
      for (let i = 0; i < n; i++) {
        const a = i / n * 2 * Math.PI, lvl = (i % 8 === 0) ? 0 : (i % 4 === 0) ? 0.15 : (i % 2 === 0) ? 0.3 : 0.5;
        const line = [[cx + Math.cos(a) * R * lvl, cy + Math.sin(a) * R * lvl], [cx + Math.cos(a) * R, cy + Math.sin(a) * R]];
        const pcs = G.clipPolyline(line, isl, edges); if (!pcs.length) continue;
        // 外側の部分から（奇数番は外から内へ）
        const ord = i % 2 ? pcs.slice().reverse().map((pc) => pc.slice().reverse()) : pcs;
        for (const pc of ord) pieces.push(G.resample(pc, o.len));
      }
      if (!pieces.length) continue;
      // 最初の部分は今の針の位置に近いほうの端から（向きはそのまま、順を回すだけ）
      let k0 = 0;
      if (cur) { let bd2 = Infinity; pieces.forEach((pc, i) => { const d = dist(cur, pc[0]); if (d < bd2) { bd2 = d; k0 = i; } }); }
      const seq = pieces.slice(k0).concat(pieces.slice(0, k0));
      // 部分どうしは、形の中をまっすぐ行けるなら長くても縫ってつなぐ（となりの線のすぐ横を通るので隠れる）。行けなければふちをたどるか、糸を切る
      const got = joinInside(seq, isl, R * 2);
      runs.push(...got); const lr = got[got.length - 1]; cur = lr[lr.length - 1];
    }
    return runs;
  }

  // サテンの針の列。sp＝同じ側の針の間隔（山から山）。カーブの外側でこの間隔になるよう進め、
  // 内側で針が詰まる所は1本おきに短くする（shorten＝幅に対する割合）
  // wf(s)：始点から s の所の幅の割合（端を細くするテーパー。省略時は 1）
  function satinRun(base, closed, sp, hw, maxL, shorten, wf) {
    // 細かい点の間隔は針の間隔の 1/4 以下（0.2mm 固定だと、間隔を 0.4mm より詰めても針が増えなかった）
    const step = Math.max(0.25, Math.min(2, sp / 4)), fine = G.resample(base, step, false), win = Math.max(3, Math.round(Math.max(10, hw) / step));
    const N = smoothNormals(fine, win, closed && dist(fine[0], fine[fine.length - 1]) < 3);
    const W = wf ? (() => { const out = [wf(0)]; let s = 0; for (let i = 1; i < fine.length; i++) { s += dist(fine[i - 1], fine[i]); out.push(wf(s)); } return out; })() : null;
    const hwAt = (i) => (W ? hw * W[i] : hw);
    const L = fine.map((p, i) => [p[0] + N[i][0] * hwAt(i), p[1] + N[i][1] * hwAt(i)]), R = fine.map((p, i) => [p[0] - N[i][0] * hwAt(i), p[1] - N[i][1] * hwAt(i)]);
    // 針を落とす位置：外側の線（左右の長いほう）が sp/2 進むごとに左右交互。位置は細かい点の間を補って、ちょうど sp/2 ごとに置く
    // （前は「前の針から sp/2 以上離れた細かい点」を選んでいたので、計算の小さな誤差で1点ずれる所ができ、間隔が 0.4〜0.6mm でばらついていた）
    const U = [0]; for (let i = 1; i < fine.length; i++) U.push(U[i - 1] + Math.max(dist(L[i - 1], L[i]), dist(R[i - 1], R[i])));
    const tot = U[U.length - 1], nSt = Math.max(1, Math.round(tot / (sp / 2))), du = tot / nSt, LP = [], RP = [];
    for (let k = 0, i = 1; k <= nSt; k++) {
      const u = Math.min(tot, k * du); while (i < fine.length - 1 && U[i] < u) i++;
      const t = U[i] > U[i - 1] ? Math.max(0, Math.min(1, (u - U[i - 1]) / (U[i] - U[i - 1]))) : 1;
      LP.push(lerp(L[i - 1], L[i], t)); RP.push(lerp(R[i - 1], R[i], t));
    }
    const run = [], lastSide = [null, null]; let shortCount = 0;
    LP.forEach((_, k) => {
      const side = k % 2, rail = side ? RP : LP, i = k;
      let pt = rail[i];
      // 内側で同じ側の前の針と近すぎる（詰まる）ときは、1本おきに中心寄りへ短くする
      const prev = lastSide[side];
      if (shorten > 0 && prev && dist(prev, pt) < sp * 0.6) { if (shortCount++ % 2 === 0) { const o = side ? LP[i] : RP[i]; pt = lerp(pt, o, shorten); } }
      else shortCount = 0;
      lastSide[side] = rail[i];
      if (run.length && dist(run[run.length - 1], pt) > maxL) {
        // 幅が広い（7mm超）ときは分割サテン：途中にも針を落とす（隣の針と位置をずらす）
        const q = run[run.length - 1], n = Math.ceil(dist(q, pt) / maxL), sh = (k % 3) / 3;
        for (let m = 1; m < n; m++) run.push(lerp(q, pt, (m - 0.5 + sh * 0.5) / n));
      }
      run.push(pt);
    });
    return run;
  }

  // 中心線をとがった角で区切る。区切った所は、角の外側を覆うように延ばす（延ばす長さ＝半幅×tan(曲がり/2)）
  function splitCorners(pts, hw) {
    const simp = G.simplify(pts, 1.5), corners = [];
    for (let i = 1; i < simp.length - 1; i++) {
      const t = G.turnAngle(simp[i - 1], simp[i], simp[i + 1]);
      if (t > Math.PI / 3 && dist(simp[i - 1], simp[i]) > hw * 0.8 && dist(simp[i], simp[i + 1]) > hw * 0.8) corners.push({ p: simp[i], t, i: pts.indexOf(simp[i]) });
    }
    if (!corners.length) return [{ pts, s0: 0 }];
    // s0：その区切りの始まりが、元の線の始点から何 0.1mm の所か（テーパーの幅を決めるのに使う）
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    const legs = []; let from = 0, extStart = 0;
    for (const c of corners) {
      if (c.i <= from) continue;
      const ext = hw * Math.tan(Math.min(c.t, 2.1) / 2);
      legs.push({ pts: extend(pts.slice(from, c.i + 1), extStart, ext), s0: cum[from] - extStart }); from = c.i; extStart = ext;
    }
    legs.push({ pts: extend(pts.slice(from), extStart, 0), s0: cum[from] - extStart });
    return legs;
  }
  // 折れ線の始点側を a、終点側を z だけ、その向きのまま延ばす
  function extend(pts, a, z) {
    if (pts.length < 2) return pts;
    const out = pts.slice();
    if (a > 0) { const p = out[0], q = out[1], l = dist(p, q) || 1; out.unshift([p[0] + (p[0] - q[0]) / l * a, p[1] + (p[1] - q[1]) / l * a]); }
    if (z > 0) { const p = out[out.length - 1], q = out[out.length - 2], l = dist(p, q) || 1; out.push([p[0] + (p[0] - q[0]) / l * z, p[1] + (p[1] - q[1]) / l * z]); }
    return out;
  }

  // ---- マニュアルパンチの帯：縫い方向線（左右の同じ番号の点を結ぶ線）の間を補間した段で縫う ----
  function genPunch(b, from, covers) {
    const segs = punchRails(b); if (!segs) return { ul: [], top: [] };
    // 下に隠れる所を縫わない：段を見えている所の輪で切ってから、まとまりごとに蛇行で縫う
    const rs = covers ? ringsOf(b) : [], cv = rs.length ? coverTool(covers, rs) : null, vr = cv ? visibleRings(rs, cv) : null;
    if (vr && !vr.length) return { ul: [], top: [] };
    const sp = Math.max(1.5, b.density * MM), pull = (b.pull || 0) * MM / 2, rows = [];
    segs.forEach(([sl, sr], si) => {
      const Ll = G.polyLen(sl), Lr = G.polyLen(sr), m = Math.max(1, Math.ceil(Math.max(Ll, Lr) / sp));
      for (let j = si ? 1 : 0; j <= m; j++) rows.push([pointsAt(sl, [j / m * Ll])[0], pointsAt(sr, [j / m * Lr])[0]]);
    });
    // 入口：最初の段か最後の段の、前の針に近い端から
    let order = rows, flip = false;
    if (from) { const c = [[rows[0][0], false, false], [rows[0][1], false, true], [rows[rows.length - 1][0], true, false], [rows[rows.length - 1][1], true, true]].sort((x, y) => dist(x[0], from) - dist(y[0], from))[0]; if (c[1]) order = rows.slice().reverse(); flip = c[2]; }
    const o = { mode: b.type === 'satin' ? 'satin' : 'tatami', len: (b.len || 4) * MM, k: b.stagger === '1/3' ? 3 : 4, stagger: b.stagger, pull, maxLen: (b.maxLen || 7) * MM, minEnd: Math.max(3, (b.minLen || 0.1) * MM * 3) };
    const run = [];
    if (!vr && b.type === 'satin') {
      // サテン：柱のサテンと同じく、左右の端に交互に針を落とす（段ごとに端から端へ渡して端を小さく進むと、ふちがカクカクに見えていた）
      // 同じ側の針の間隔が「間隔」になるよう、段は半分の間隔で作る。長い針は分割サテンにする
      const half = []; segs.forEach(([sl, sr], si) => { const Ll = G.polyLen(sl), Lr = G.polyLen(sr), m = Math.max(1, Math.ceil(Math.max(Ll, Lr) / (sp / 2)));
        for (let j = si ? 1 : 0; j <= m; j++) half.push([pointsAt(sl, [j / m * Ll])[0], pointsAt(sr, [j / m * Lr])[0]]); });
      const hs = order === rows ? half : half.slice().reverse(), maxL = o.maxLen;
      hs.forEach((r, i) => {
        const a = r[0], z = r[1], c = G.lerp(a, z, 0.5), ext = (p) => { const d = dist(p, c) || 1; return [p[0] + (p[0] - c[0]) / d * pull, p[1] + (p[1] - c[1]) / d * pull]; };
        const pt = ext(((i % 2 === 1) !== flip) ? z : a);
        if (run.length && dist(run[run.length - 1], pt) > maxL) { const q = run[run.length - 1], n = Math.ceil(dist(q, pt) / maxL), sh = (i % 3) / 3; for (let k = 1; k < n; k++) run.push(lerp(q, pt, (k - 0.5 + sh * 0.5) / n)); }
        run.push(pt);
      });
    } else if (!vr) order.forEach((r, i) => { run.push(...pieceStitches({ pts: r, u0: 0, r: i }, o, (i % 2 === 1) !== flip)); });
    // 下縫い：段の真ん中を通る線（幅が 2mm 以上のとき）。本縫いの入口に戻ってくるよう往復
    const ul = [], w = rows.reduce((a, r) => a + dist(r[0], r[1]), 0) / rows.length / MM;
    if (b.ul !== 'none' && (b.ul !== 'auto' || w >= 2)) { const mid = order.map((r) => G.lerp(r[0], r[1], 0.5)), there = G.resample(mid, 2 * MM); ul.push(there.concat(G.resample(mid.slice().reverse(), 2 * MM).slice(1))); }
    if (vr) {
      const ulv = joinInside(chainRuns(cutRuns(ul, cv), 30), vr, 150, true), fromTop = ulv.length ? ulv[ulv.length - 1][ulv[ulv.length - 1].length - 1] : from;
      return { ul: ulv, top: joinInside(sewSections(sectionsOf(rows.map((r) => [r]), vr), o, fromTop), vr, 150, true) };
    }
    return { ul, top: [run] };
  }

  // ---- 柱（サテンの帯）：中心線＋幅 ----
  // 柱の幅に合わせた行の間隔（Wilcom の Auto Spacing の考え方。細い柱は粗く、太い柱は密に）
  function autoColDensity(w) { return w < 1.5 ? 0.5 : w < 2.5 ? 0.45 : w <= 6 ? 0.4 : 0.36; }
  // 線が2本以上ある柱（文字のふち・穴のふち・対称の写し）：1本ずつ、近い順に縫う（前は1本目しか縫っていなかった）
  function genColumnAll(b, from) {
    const ps = (b.paths || []).filter((p) => p.nodes.length > 1); if (ps.length <= 1) return genColumn(b, from);
    const ul = [], top = [], left = ps.slice(); let cur = from;
    const endsOf = (p) => [[p.nodes[0].x, p.nodes[0].y], [p.nodes[p.nodes.length - 1].x, p.nodes[p.nodes.length - 1].y]];
    while (left.length) {
      let bi = 0; if (cur) { let bd = Infinity; left.forEach((p, i) => { const d = p.closed ? Math.min(...G.flatten(p, 2).map((q) => dist(q, cur))) : Math.min(...endsOf(p).map((q) => dist(q, cur))); if (d < bd) { bd = d; bi = i; } }); }
      const p = left.splice(bi, 1)[0], r = genColumn({ ...b, paths: [p] }, cur);
      ul.push(...r.ul); top.push(...r.top); const lr = r.top[r.top.length - 1]; if (lr) cur = lr[lr.length - 1];
    }
    return { ul, top };
  }
  function genColumn(b, from) {
    const ls = linesOf(b); if (!ls.length) return { ul: [], top: [] };
    let { pts, closed } = ls[0];
    if (closed) { pts = pts.slice(0, -1); pts = rotateClosest(pts, from); pts.push(pts[0]); }
    else if (from && dist(pts[pts.length - 1], from) < dist(pts[0], from)) pts = pts.slice().reverse();
    const sp = Math.max(1, (b.densAuto ? autoColDensity(b.width || 3) : b.density) * MM), hw = (b.width || 3) * MM / 2, pull = (b.pull || 0) * MM / 2, maxL = (b.maxLen || 7) * MM;
    const rail = (p, n, d) => [p[0] + n[0] * d, p[1] + n[1] * d];
    // 端を細くする（テーパー）：始点・終点から taperS・taperE mm のあいだ、幅を先端の 15% から少しずつ太くする。閉じた線には付けない
    const totL = G.polyLen(pts), tS = closed ? 0 : (b.taperS || 0) * MM, tE = closed ? 0 : (b.taperE || 0) * MM, TIP = 0.15;
    const wOrig = tS > 0 || tE > 0 ? (s) => { let f = 1; if (tS > 0 && s < tS) f = Math.min(f, TIP + (1 - TIP) * Math.max(0, s) / tS); if (tE > 0 && s > totL - tE) f = Math.min(f, TIP + (1 - TIP) * Math.max(0, totL - s) / tE); return f; } : null;
    const zig = (step, d, inset) => {
      const c = G.resample(pts, step, false), N = smoothNormals(c, Math.max(1, Math.round(hw / step)), closed), out = [];
      c.forEach((p, i) => { const s = i % 2 ? -1 : 1, f = wOrig ? wOrig(i * step) : 1; out.push(rail(p, N[i], s * Math.max(0, d * f - inset))); });
      return out;
    };
    // 下縫い（幅で自動選択）。下縫いは始点から終点へ進み、本縫いは終点から始点へ戻る
    const w = hw * 2 / MM, ulT = b.ul === 'auto' ? (w < 2 ? 'none' : w < 4 ? 'center' : 'edgezig') : b.ul;
    const inset = (b.ulInset != null ? b.ulInset : 0.4) * MM, ul = [];
    let topRev = true;
    if (ulT === 'center') ul.push(G.resample(pts, 2 * MM));
    else if (ulT === 'edge' || ulT === 'edgezig') {
      const c = G.resample(pts, 2 * MM, false), N = smoothNormals(c, Math.max(1, Math.round(hw / (2 * MM))), closed);
      const f = (i) => (wOrig ? wOrig(i * 2 * MM) : 1), left = c.map((p, i) => rail(p, N[i], Math.max(0, hw * f(i) - inset))), right = c.map((p, i) => rail(p, N[i], -Math.max(0, hw * f(i) - inset))).reverse();
      ul.push(left.concat(right));
      if (ulT === 'edgezig') ul.push(zig(3 * MM, hw, inset));
      else topRev = false;
    } else if (ulT === 'zigzag' || ulT === 'tatami') ul.push(zig(3 * MM, hw, inset));
    else topRev = false;
    const base = topRev ? pts.slice().reverse() : pts;
    let top;
    if (b.type === 'tatami') {
      // 柱の中をタタミで：中心線に平行な段を左右へ並べる
      const n = Math.max(1, Math.round(hw * 2 / sp)), runs = [], c = G.resample(base, 3, false), N = normals(c, false);
      const len = (b.len || 4) * MM, row = [];
      for (let k = 0; k <= n; k++) {
        const d = -hw - pull + (hw * 2 + pull * 2) * k / n, line = c.map((p, i) => rail(p, N[i], d)), L = G.polyLen(line);
        const off = (k % 4) * len / 4, pos = [0]; for (let s = len - off; s < L - 3; s += len) pos.push(s); pos.push(L);
        const st = pointsAt(line, pos); row.push(...(k % 2 ? st.reverse() : st));
      }
      runs.push(row); top = runs;
    } else if (b.type === 'estitch') {
      const c = G.resample(base, (b.len || 2.5) * MM), N = normals(c, false), run = [];
      c.forEach((p, i) => { const l = rail(p, N[i], hw); run.push(l, rail(p, N[i], -hw), l); });
      top = [run];
    } else {
      // とがった角（60度以上の曲がり）では帯を区切り、それぞれを角の外側まで延ばして重ねる（扇形に交差しないように）
      const legs = splitCorners(base, hw), run = [];
      const spc = b.type === 'zigzag' ? Math.max(10, sp * 4) : sp, sh = b.type === 'zigzag' ? 0 : (b.shorten != null ? b.shorten : 15) / 100;
      // base が逆向き（下縫いのあとに戻る）ときは、元の線の始点からの位置に直してテーパーの幅を決める
      const wLeg = (leg) => (wOrig ? (s) => wOrig(topRev ? totL - (leg.s0 + s) : leg.s0 + s) : null);
      legs.forEach((leg) => { const r = satinRun(leg.pts, closed && legs.length === 1, spc, hw + pull, maxL, sh, wLeg(leg)); run.push(...r); });
      top = [run];
    }
    return { ul, top };
  }

  // ---- 線 ----
  function genLine(b, from) {
    const ls = linesOf(b), runs = [], len = (b.len || 2.5) * MM;
    // 列の数（b.rows）：同じ縫い方の線を、列の間隔（b.rowGap）ずつずらして何列か縫い、太さを出す（手刺しゅうで線を何列か並べて埋めるのと同じ）
    const rowsN = Math.max(1, Math.min(12, Math.round(b.rows || 1))), gap = (b.rowGap || 0.6) * MM;
    const offsetLine = (pts, d, closed) => { if (!d) return pts; const c = G.resample(pts, 5, false), N = smoothNormals(c, 3, closed); return c.map((p, i) => [p[0] + N[i][0] * d, p[1] + N[i][1] * d]); };
    let prev = from;
    for (const l of ls) {
      let pts0 = l.pts;
      if (l.closed) { pts0 = rotateClosest(pts0.slice(0, -1), prev); pts0.push(pts0[0]); }
      else if (prev && dist(pts0[pts0.length - 1], prev) < dist(pts0[0], prev)) pts0 = pts0.slice().reverse();
      const joined = [];
      for (let ri = 0; ri < rowsN; ri++) {
        let pts = offsetLine(pts0, (ri - (rowsN - 1) / 2) * gap, l.closed);
        // 開いた線は、前の列の縫い終わりに近い端から縫う（ふつうは行ったり来たり。チェーンは始点にもどるので同じ向き）
        if (ri && !l.closed) { const e = joined[joined.length - 1]; if (dist(e, pts[pts.length - 1]) < dist(e, pts[0])) pts = pts.slice().reverse(); }
        const run = make(pts, l.closed);
        if (joined.length && l.closed) { const s0 = run[0]; joined.push(...G.resample([joined[joined.length - 1], s0], 20, false).slice(1, -1)); }
        joined.push(...run);
      }
      runs.push(joined); prev = joined[joined.length - 1];
    }
    return { ul: [], top: runs };
    // 1列ぶんの縫い目
    function make(pts) {
        const r = G.resample(pts, len);
        let run = r;
        if (b.type === 'triple') {
          // 3重縫い：1針ごとに 前→戻る→前（5回なら さらに1往復）
          const reps = b.reps || 3; run = [r[0]];
          for (let i = 1; i < r.length; i++) { for (let k = 1; k < reps; k += 2) run.push(r[i], r[i - 1]); run.push(r[i]); }
        } else if (b.type === 'estitch') {
          const N = normals(r, false), w = (b.width || 2) * MM; run = [];
          r.forEach((p, i) => { run.push(p, [p[0] + N[i][0] * w, p[1] + N[i][1] * w], p); });
        } else if (b.type === 'straight') {
          // ストレート：描いた点から点まで1針で渡す（曲線は少し細かい折れ線に）。長い針だけ分ける
          const maxL = (b.maxLen || 7) * MM, pp = G.simplify(pts, 2); run = [pp[0]];
          for (let i = 1; i < pp.length; i++) { const a = pp[i - 1], z = pp[i], n = Math.ceil(dist(a, z) / maxL); for (let k = 1; k < n; k++) run.push(lerp(a, z, k / n)); run.push(z); }
        } else if (b.type === 'stemline' || b.type === 'outline') {
          // ステム／アウトライン：前へ1針進み、半分もどって（線の横へ少しずらして）また前へ。針目が半分ずつ重なってロープ状に見える
          // ステムは左へ、アウトラインは右へずらす（手刺しゅうで糸を出す側が逆）
          const h = G.resample(pts, len / 2), N = normals(h, false), off = Math.max(0.6, len * 0.12) * (b.type === 'stemline' ? 1 : -1);
          const side = (i) => [h[i][0] + N[i][0] * off, h[i][1] + N[i][1] * off];
          run = [h[0]];
          for (let i = 2; i < h.length; i++) run.push(h[i], side(i - 1));
          run.push(h[h.length - 1]);
        } else if (b.type === 'chain') {
          // チェーン：輪がつながった鎖。行きで輪の左半分、帰りで右半分を縫うと、真ん中に線の出ない輪になる
          const L = len, W = Math.max(5, (b.width || 1.6) * MM) / 2, tot = G.polyLen(pts), n = Math.max(1, Math.round(tot / L)), seg = tot / n;
          const fine = G.resample(pts, 2), Nf = normals(fine, false), cum = [0]; for (let i = 1; i < fine.length; i++) cum.push(cum[i - 1] + dist(fine[i - 1], fine[i]));
          const at = (u, v) => { let i = 1; while (i < fine.length - 1 && cum[i] < u) i++; const t = (u - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), p = lerp(fine[i - 1], fine[i], Math.max(0, Math.min(1, t))), q = Nf[i]; return [p[0] + q[0] * v, p[1] + q[1] * v]; };
          // 輪は丸く（幅の変わり方を sin^0.6 に）、先を次の輪の中へ 2割入れる（本物のチェーンは次の輪が前の輪の先から出る）
          const OV = 1.2, u = (k, f) => Math.min(tot, (k + f * OV) * seg), prof = (f) => W * Math.pow(Math.sin(Math.PI * f), 0.6);
          const arc = (k, sgn) => [0.18, 0.5, 0.82].map((f) => at(u(k, f), sgn * prof(f))).concat([at(u(k, 1), 0)]);
          run = [at(0, 0)];
          for (let k = 0; k < n; k++) { run.push(...arc(k, 1)); if (k < n - 1) run.push(at((k + 1) * seg, 0)); }
          for (let k = n - 1; k >= 0; k--) { run.push(...arc(k, -1).slice(0, -1).reverse(), at(k * seg, 0)); if (k > 0) run.push(at(u(k - 1, 1), 0)); }
        }
        return run;
      }
  }

  // ---- ブロック1つ ----
  // from：直前の針の位置（入口を近くに選ぶ）。b.start==='pin' なら b.pins[0] を目標にする
  // 対称つきのブロック。縫い方の扱い（b.symStitch）で分ける
  //   mirror … 縫い目も対称：元の側だけ縫って、縫い目ごと写す（縫う向きも反転。軸の上で突き合わせ）
  //   solid  … 実体：対称にしてできた形全体を、1つの形として縫う（向き線は形全体に共通）
  //   auto   … おまかせ：軸をまたぐ面は実体、離れた面・文字は縫い目ごと写す、線・柱は軸でつないで1本
  function generateSym(b, from, covers, s) {
    const mode = s.stitch || b.symStitch || 'auto', ts = ES.sym.transforms(s);   // 縫い方は対称ごとの設定（古いデータはブロックごと）
    const toPaths = (rs) => rs.map((r) => ({ closed: true, nodes: r.map(([x, y]) => G.mkNode(x, y)) }));
    if (b.kind === 'line' || b.kind === 'column') {
      if (mode === 'mirror') return copiesOf(generate(b, from, covers, null), ts);
      return generate({ ...b, paths: ES.sym.symPaths(b.paths, s) }, from, covers, null);
    }
    // 帯（マニュアルパンチ）：端が軸に触れていれば、左右のふちを軸でつないで1本の帯に。触れていなければ帯ごと写す
    if (b.kind === 'punch') {
      const j = mode !== 'mirror' && ES.sym.symPunch ? ES.sym.symPunch(b.paths, s) : null;
      if (j) return generate({ ...b, paths: j }, from, covers, null);
      const base = generate(b, from, covers, null); return cutCopies(copiesOf(base, ts), base, covers);
    }
    const rings = ringsOf(b);
    // 縫い目ごと写すときは、写した側も隠れる所で切る（元の側は generate の中で切ってある）
    const copies = (base) => cutCopies(copiesOf(base, ts), base, covers);
    if (mode === 'solid') { const merged = ES.sym.symRings(rings, s); return generate({ ...b, paths: toPaths(merged || ES.sym.copyRings(rings, s)) }, from, covers, null); }
    if (mode === 'mirror') { const half = ES.sym.domainPieces(rings, s); return copies(generate(half ? { ...b, paths: toPaths(half) } : b, from, covers, null)); }
    if (b.kind === 'fill') { const merged = ES.sym.symRings(rings, s); if (merged) return generate({ ...b, paths: toPaths(merged) }, from, covers, null); }
    return copies(generate(b, from, covers, null));
  }
  // 縫い目を写しの数だけ並べる。次の写しは、今の針の位置に近い端から縫う（必要なら逆向きに）
  // 写しの縫い目：下縫いを全部（元→写し）縫ってから本縫いを全部（元→写し）。写しは近い端から入るよう向きを変えるが、下縫いと本縫いの順は入れ替えない
  function copiesOf(base, ts) {
    const endOf = (runs) => { const r = runs[runs.length - 1]; return r[r.length - 1]; };
    const orient = (runs, cur) => { if (!runs.length || !cur) return runs; const a = runs[0][0], z = endOf(runs); return dist(cur, z) < dist(cur, a) ? runs.slice().reverse().map((r) => r.slice().reverse()) : runs; };
    const ul = base.ul.slice(), top = base.top.slice();
    let cu = ul.length ? endOf(ul) : null;
    for (let k = 1; k < ts.length; k++) { const u = orient(base.ul.map((r) => r.map(ts[k].f)), cu); if (u.length) { ul.push(...u); cu = endOf(u); } }
    let ct = top.length ? endOf(top) : cu;
    for (let k = 1; k < ts.length; k++) { const t = orient(base.top.map((r) => r.map(ts[k].f)), ct); if (t.length) { top.push(...t); ct = endOf(t); } }
    const all = ul.concat(top);
    return { ul, top, start: all.length ? all[0][0] : null, end: all.length ? endOf(all) : null, count: all.reduce((n, x) => n + x.length, 0) };
  }
  // 面の下縫いを、隠れる所（すき間を空けるときは、すき間も）で切る。下縫いは見えている所の輪をさらに内側へずらして作るが、
  // 入り組んだ輪をずらすとねじれて、隠れる所に入ることがあるため。何も切れなければそのまま返す
  function trimUnderlay(ul, b, covers) {
    const rs = ringsOf(b), cv = rs.length ? coverTool(covers, rs) : null; if (!cv || !ul.length) return ul;
    const cut = []; let changed = false;
    for (const run of ul) { const pcs = G.clipPolylineBy(run, cv.edges, cv.out); if (pcs.length !== 1 || pcs[0].length !== run.length) changed = true; cut.push(...pcs); }
    if (!changed) return ul;
    const vr = visibleRings(rs, cv); return vr.length ? joinInside(cut, vr, 150, true) : [];
  }
  // 写した縫い目（元の本数より後ろ）だけを、隠れる所で切る
  function cutCopies(res, base, covers) {
    const cv = coverTool(covers, null); if (!cv) return res;
    const cut = (runs, n) => runs.slice(0, n).concat(cutRuns(runs.slice(n), cv));
    const ul = cut(res.ul, base.ul.length), top = cut(res.top, base.top.length), all = ul.concat(top), last = all[all.length - 1];
    return { ...res, ul, top, start: all.length ? all[0][0] : null, end: last ? last[last.length - 1] : null, count: all.reduce((n, x) => n + x.length, 0) };
  }
  function generate(b, from, covers, sym) {
    if (sym && ES.sym && b.kind !== 'stitch') return generateSym(b, from, covers, sym);
    // 読み込んだ縫い目はそのまま（長い針の分割や短い針の整理もしない）
    if (b.kind === 'stitch') { const top = (b.st || []).filter((x) => x.length >= 1).map((x) => x.map((p) => [p[0], p[1]])), all = top; return { ul: [], top, start: all[0] ? all[0][0] : null, end: all.length ? all[all.length - 1][all[all.length - 1].length - 1] : null, count: all.reduce((n, x) => n + x.length, 0) }; }
    const target = b.start === 'pin' && b.pins ? b.pins[0] : from;
    let r;
    // covers は compile が「下を抜く」と決めたブロック（面・マニュアルパンチ）にだけ渡してくる
    if (b.kind === 'fill') { r = genFill(b, target, covers); if (covers) r = { ...r, ul: trimUnderlay(r.ul, b, covers) }; }
    else if (b.kind === 'column') r = genColumnAll(b, target);
    else if (b.kind === 'punch') r = genPunch(b, target, covers);
    else if (b.kind === 'feed') { const ls = linesOf(b), pts = ls[0] ? ls[0].pts : []; return { ul: [], top: [], start: pts[0] || null, end: pts[pts.length - 1] || null, count: 0, feed: true }; }
    else if (b.kind === 'line') r = b.type === 'motifline' && motifs[b.motif] ? { ul: [], top: genMotifLine(b, target, motifs[b.motif]) } : genLine(b, target);
    else if (b.kind === 'text') {
      const tb = { ...b, ul: b.ul === 'auto' ? 'edge' : b.ul };
      // サテンの文字は線と直角に糸を渡す（向き線を自分で引いたときと、textsatin.js が無いときは今までどおり）
      if (b.type === 'run') r = genLine({ ...b, type: 'run', len: b.len || 2.0 }, target);
      else if (b.type === 'satin' && b.dirsAuto !== false && ES.textsatin) r = genTextSatin(tb, target);
      else r = genFill(tb, target);
    }
    else r = { ul: [], top: [] };
    const minL = (b.minLen != null ? b.minLen : 0.1) * MM, maxL = (b.maxLen || 7) * MM;
    const clean = (runs) => runs.filter((x) => x.length >= 2).map((x) => splitLong(dropShort(x, minL), maxL));
    const ul = clean(r.ul), top = clean(r.top), all = ul.concat(top);
    const first = all[0], last = all[all.length - 1];
    return { ul, top, start: first ? first[0] : null, end: last ? last[last.length - 1] : null,
      count: all.reduce((n, x) => n + x.length, 0), note: r.note || null };
  }

  // ---- 隠す側の形 ----
  // 隠す側になれるブロック：面・文字（走り縫いの文字は線なので除く）・マニュアルパンチ
  // 隠す側になるもの：面・帯・文字。ただし布が透けるまばらな塗り（模様・蛇行・クロス・あみ目）は、下を抜くと穴から布が見えるので隠す側にしない
  const SPARSE = ['motif', 'stipple', 'cross', 'hatch'];
  // 柱（col が true のとき・opts.coverColumns）：幅 COL_COVER_W 以上のものだけ（細い柱の下を抜くと、段が細切れになって移動の縫い目が増えるだけなので）
  const COL_COVER_W = 2;
  function isCover(x, col) { return ((x.kind === 'fill' || x.kind === 'punch') && !SPARSE.includes(x.type)) || (x.kind === 'text' && x.type !== 'run') || (!!col && x.kind === 'column' && (x.width || 3) >= COL_COVER_W); }
  // 隠す形の輪：柱は帯の形（中心線の両側に幅の半分ずらした線で囲む。閉じた柱は外と内の2つの輪）。ほかは ringsOf
  function coverRings(x) {
    if (x.kind !== 'column') return ringsOf(x);
    const ls = linesOf(x); if (!ls.length) return [];
    // 線ごとに帯の輪を作る（2本目以降の線も隠す側に入れる）
    if (ls.length > 1) return [].concat(...ls.map((l, i) => coverRings({ ...x, paths: [x.paths.filter((p) => p.nodes.length > 1)[i]] })));
    const { pts, closed } = ls[0], hw = (x.width || 3) * MM / 2;
    const base = closed ? pts.slice(0, -1) : pts; if (base.length < 2) return [];
    const c = G.resample(closed ? base.concat([base[0]]) : base, 5, false), cc = closed && dist(c[0], c[c.length - 1]) < 1 ? c.slice(0, -1) : c;
    const N = smoothNormals(cc, Math.max(1, Math.round(hw / 5)), closed);
    const L = cc.map((p, i) => [p[0] + N[i][0] * hw, p[1] + N[i][1] * hw]), R = cc.map((p, i) => [p[0] - N[i][0] * hw, p[1] - N[i][1] * hw]);
    const rs = closed ? [L, R] : [L.concat(R.reverse())];
    return rs.filter((r) => r.length > 2 && Math.abs(G.ringArea(r)) > 4);
  }
  // 文字列の短い印（キャッシュのキー用。53 ビットの cyrb53）
  function hashStr(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  // 隠す形：ブロックの輪（対称があれば写しも）を、重ね代 um（0.1mm 単位）だけ内側に縮める（負なら外へ広げる）。穴は逆向き
  // 戻り値 { shapes: 形のリスト（1つの形＝輪の配列）, key: キャッシュ用の印 }
  function coverShapes(x, syms, um) {
    const rs = coverRings(x), s = x.sym && syms ? syms[x.sym] : null;
    let shapes = rs.length ? [rs] : [];
    if (s && ES.sym && rs.length) {
      // 軸をまたぐ面は合わせた1つの形、それ以外は写しごとに別の形（重なっても打ち消し合わないように）
      const merged = ES.sym.symRings ? ES.sym.symRings(rs, s) : null;
      if (merged && merged.length) shapes = [merged];
      else if (ES.sym.copyRings) { const all = ES.sym.copyRings(rs, s); shapes = []; for (let i = 0; i < all.length; i += rs.length) shapes.push(all.slice(i, i + rs.length)); }
    }
    const key = hashStr(JSON.stringify(x.kind === 'column' ? [x.id, x.kind, x.type, x.paths, s || null, x.width || 3] : [x.id, x.kind, x.type, x.paths, s || null]));
    // 縮めるのは重いので、同じ形・同じ幅なら前の結果を使う（compile をまたいで覚えておく）
    const mk = key + '|' + um; let got = shrinkMemo.get(mk);
    if (!got) {
      // 細い所を外すのは重ねるとき（um ≥ 0）だけ。すき間を空けるとき（um < 0）は、細い文字のまわりも同じ幅で空ける
      got = shapes.map((sh) => (um >= 0 ? dropThin(shrinkShape(sh, um)) : shrinkShape(sh, um))).filter((c) => c.length);
      if (shrinkMemo.size > 300) shrinkMemo.clear();
      shrinkMemo.set(mk, got);
    }
    return { shapes: got, key };
  }
  const shrinkMemo = new Map();
  // 縮めたあとに残った細い所・小さい所は、隠す形から外す（下の面をそこで切っても針は減らず、段が細切れになって移動の縫い目が増えるだけ）
  //   外側の輪ごとに、中の穴を引いた面積と、まわりの長さから平均の幅（2×面積÷まわり）を出し、
  //   幅 THIN_W 未満か面積 THIN_A 未満なら、その輪と中の穴を外す
  const THIN_W = 1.0 * MM, THIN_A = 2 * MM * MM;
  function dropThin(loops) {
    if (!loops.length) return loops;
    const holes = holeFlags(loops), outer = loops.map((r, i) => i).filter((i) => !holes[i]);
    const perim = (r) => { let L = 0; for (let i = 0; i < r.length; i++) L += dist(r[i], r[(i + 1) % r.length]); return L; };
    const keep = new Set();
    for (const i of outer) {
      // この輪の中の穴（ほかの外側の輪の中にあるものは、そちらの穴）
      const inner = loops.map((r, j) => j).filter((j) => holes[j] && G.inside(loops[j][0], [loops[i]]) && !outer.some((k) => k !== i && G.inside(loops[j][0], [loops[k]]) && G.inside(loops[k][0], [loops[i]])));
      const A = Math.abs(G.ringArea(loops[i])) - inner.reduce((a, j) => a + Math.abs(G.ringArea(loops[j])), 0), P = perim(loops[i]) + inner.reduce((a, j) => a + perim(loops[j]), 0);
      if (A >= THIN_A && 2 * A / Math.max(P, 1e-9) >= THIN_W) { keep.add(i); inner.forEach((j) => keep.add(j)); }
    }
    return loops.filter((_, i) => keep.has(i));
  }

  // ---- 作品全体：縫い順につなぎ、色ごとのまとまりにする ----
  // 戻り値 design は ES.pes.write にそのまま渡せる形。seq はシミュレーター用（1針ずつ、ジャンプの印つき）
  const cache = new Map();
  function keyOf(b, from) { const { nm, vis, pin, ...rest } = b; return JSON.stringify(rest) + '|' + (from ? from.map(Math.round).join(',') : ''); }
  let motifs = {};
  function compile(blocks, opts = {}) {
    // 模様の元（組み込み＋作品に入っているもの）
    motifs = {}; (ES.model ? ES.model.MOTIFS : []).concat(opts.motifs || []).forEach((m) => { motifs[m.id] = m; });
    const collapse = (opts.collapse != null ? opts.collapse : 3) * MM, threads = opts.threads || {};
    const per = [], colors = [], seq = [];
    let prevEnd = opts.from || null, curColor = null, curRun = null, owner = null, prevBlock = null;
    // 止め縫い：端から 0.7mm 進んで（戻って）、また端へ
    const tieIn = (run) => { if (run.length < 2) return run; const a = run[0], L = dist(a, run[1]); if (L < 1) return run; return [a, lerp(a, run[1], Math.min(7, L) / L), a].concat(run.slice(1)); };
    const tieOut = (run) => { if (run.length < 2) return run; const z = run[run.length - 1], y = run[run.length - 2], L = dist(z, y); if (L < 1) return run; return run.concat([lerp(z, y, Math.min(7, L) / L), z]); };
    // 今の run を閉じる（糸切りか色替えの前）
    const closeRun = () => { if (curRun && owner && owner.tieOut) curColor.runs[curColor.runs.length - 1] = tieOut(curRun); curRun = null; };
    // 隠す側の候補：縫うブロックに加えて、縫わないが隠す側にだけなるブロック（アップリケで置き換えた元の形。布が上に貼られる）
    const coverSrc = blocks.filter((b) => b.vis || (b.vis === false && b.coverOnly === true));
    //   opts.coverColumns … true で、幅 2mm 以上の柱も隠す側にする（枝やふち取りのサテンの下の面を抜いて、4層以上に重なるのを防ぐ）
    const colCov = opts.coverColumns === true;
    const isCov = (x) => (x.vis ? isCover(x, colCov) : x.kind === 'fill' || x.kind === 'punch' || (x.kind === 'text' && x.type !== 'run') || (x.kind === 'column' && isCover(x, colCov)));
    // 見えている形のとおりに縫う：あとから縫う面の下に隠れる所は縫わない
    //   opts.hideUnder … true で全部のブロックに効かせる（b.sewUnder のブロックは除く）。無い・false なら b.overlap のブロックだけ
    //   opts.underMargin … 境目の重ね（mm。省略時 0.5。目安 -3〜+2）。正なら隠す形をこの幅だけ内側に縮めて、境目を重ねて縫う
    //                       負なら隠す形を |underMargin| だけ外へ広げて、上の形のまわりにその幅のすき間を空けて縫う
    const hideAll = !!opts.hideUnder, um = Math.max(-10, Math.min(10, opts.underMargin != null && isFinite(+opts.underMargin) ? +opts.underMargin : 0.5)) * MM;
    const coverMemo = new Map();
    const coverOf = (x) => { let c = coverMemo.get(x); if (!c) { c = coverShapes(x, opts.syms, um); coverMemo.set(x, c); } return c; };
    // ふち用の隠す形：見えている形は本当の境目（境目の重ねがプラスでも重ねない。マイナスならすき間の外側）で取る。
    // 切るときは、そこから 0.3mm 内側だけを隠れる所にする（境目の上にあるふちを切らない）
    const umE = Math.min(um, 0), edgeMemo = new Map();
    const coverOfE = (x, m) => { const k = x.id + '|' + m; let c = edgeMemo.get(k); if (!c) { c = coverShapes(x, opts.syms, m); edgeMemo.set(k, c); } return c; };
    for (const b of blocks) {
      if (!b.vis) continue;
      let covers = null, ck = '';
      let hideTravel = null;   // あとから縫う上のブロックの形（ブロックの中の移動を、この下に通せば隠れる）
      // 線・柱（面のふちのブロックも）も、上の隠す形の中は縫わない（縫ってから切る）。アップリケの線（b.appl）は布の上・ふちを縫うので切らない
      const lineCut = (b.kind === 'line' || b.kind === 'column') && !b.appl && ((hideAll && !b.sewUnder) || b.overlap === true);
      // 面のふち（b.edgeOf）：edgeShape＝'visible' なら、上のブロックに隠れた残りの「見えている形」のまわりを縫う
      // edgeNear＝'hide'（隠れる所と同じに切る）／'keep'（ほかのブロックの近くも縫う。重なって隠れる所だけ切る）／'all'（切らない）
      const eVis = !!b.edgeOf && b.edgeShape === 'visible' && (hideAll || b.overlap === true), eNear = b.edgeOf ? b.edgeNear || 'hide' : null;
      let cutCov, bx = b;
      if (((b.kind === 'fill' || b.kind === 'punch') && ((hideAll && !b.sewUnder) || b.overlap === true)) || lineCut || eVis) {
        // 隠す側になるのは、あとから縫う面・文字・マニュアルパンチだけ（線・柱・読み込んだ縫い目・送りは隠す側にしない）
        // 隠す側：レイヤー（opts.layer）が上のもの。レイヤーが無いときは縫う順であとのもの
        const lay = opts.layer, lv = (x) => (lay && lay[x.id] != null ? lay[x.id] : -1);
        // 縫わない隠す側（coverOnly）がレイヤーの表に無いときは、縫う順であとのものを隠す側にする
        const above = (x) => (lay && (lay[x.id] != null || x.vis) ? lv(x) > lv(b) : coverSrc.indexOf(x) > coverSrc.indexOf(b));
        const later = (lay ? coverSrc.filter((x) => x !== b && isCov(x) && above(x)) : coverSrc.slice(coverSrc.indexOf(b) + 1).filter(isCov)).filter((x) => !(um < 0 && x.edgeOf === b.id));
        // 対称のない下のブロックは、外接長方形が重なる形だけを使う（離れた所を直しても縫い直さない）
        const rs = b.sym && opts.syms && opts.syms[b.sym] ? null : lineCut ? linesOf(b).map((l) => l.pts) : ringsOf(b);
        let bb = rs && rs.length ? G.bboxOfRings(rs) : null;
        // 線・柱は幅のぶん広げて調べる
        if (bb && lineCut) { const m = (b.kind === 'column' ? (b.width || 3) : (b.width || 2)) * MM / 2 + 10; bb = { x0: bb.x0 - m, y0: bb.y0 - m, x1: bb.x1 + m, y1: bb.y1 + m }; }
        const near = (c) => { if (!bb) return true; const cb = G.bboxOfRings(c); return !(cb.x1 < bb.x0 || cb.x0 > bb.x1 || cb.y1 < bb.y0 || cb.y0 > bb.y1); };
        covers = []; const keys = [];
        for (const x of later) { const c = coverOf(x), hit = c.shapes.filter(near); if (hit.length) { covers.push(...hit); keys.push(c.key); } }
        // 移動を隠せるのは、縫う順でこのブロックよりあとに縫う上のブロックだけ（縫わない隠す形 coverOnly は除く）
        { const bi = blocks.indexOf(b), ht = []; for (const x of later) if (x.vis && blocks.indexOf(x) > bi) ht.push(...coverOf(x).shapes.filter(near)); if (ht.length) hideTravel = ht; }
        ck = '|hide' + um + ':' + keys.join(',');
        if (b.edgeOf) {
          cutCov = covers;
          if (eNear === 'all') cutCov = null;
          else if (eNear === 'keep' || eVis) { cutCov = []; for (const x of later) { const hit = coverOfE(x, umE + 3).shapes.filter(near); if (hit.length) cutCov.push(...hit); } }
          if (eVis && covers.length) { const vc = []; for (const x of later) { const hit = coverOfE(x, umE).shapes.filter(near); if (hit.length) vc.push(...hit); } bx = visibleEdge(b, vc); }
          ck += '|e' + (eVis ? 'v' : '') + eNear;
        }
      }
      const sym = b.sym && opts.syms ? opts.syms[b.sym] : null;
      const mk = (b.type === 'motif' || b.type === 'motifline') && motifs[b.motif] ? JSON.stringify(motifs[b.motif].lines) : '';
      const k = keyOf(b, prevEnd) + ck + (sym ? JSON.stringify(sym) : '') + mk; let g = cache.get(b.id);
      if (!g || g.key !== k) { g = { key: k, res: lineCut || b.edgeOf ? cutLineRes(generate(bx, prevEnd, null, sym), b.edgeOf ? cutCov : covers) : generate(b, prevEnd, covers, sym) }; cache.set(b.id, g); }
      const res = g.res; per.push({ id: b.id, ...res });
      if (!res.start) continue;
      // 送り：縫わずに針を動かす。ここで糸を切って、次は送りの終わりに近い所から縫う
      if (res.feed) { closeRun(); prevEnd = res.end; prevBlock = b; continue; }
      // 色が変わったら新しい色のまとまり。「この前でミシンを止める」なら同じ色でも区切る
      if (!curColor || curColor.c !== b.c || b.stopBefore) {
        closeRun();
        const t = threads[b.c] || {};
        curColor = { c: b.c, rgb: t.rgb, pec: t.pec, runs: [], stop: !!b.stopBefore, note: b.stopBefore ? (b.stopNote || '') : '' }; colors.push(curColor);
      }
      res.ul.concat(res.top).forEach((run, i) => {
        const near = curRun && dist(curRun[curRun.length - 1], run[0]) <= collapse;
        const after = i === 0 && prevBlock ? prevBlock.trim : 'auto';   // 前のブロックの「終わったら糸を」
        // 下縫いの途中・下縫いから本縫いへの移動は、このあと縫う本縫いの下に隠れる。形の中を通るなら糸を切らずに縫ってつなぐ（v0.19.10）
        const hidden = !near && curRun && owner === b && i > 0 && after !== 'always' && (
          (i <= res.ul.length && hiddenJoin(b, curRun[curRun.length - 1], run[0])) ||
          // 上のブロックに隠れて切れた所どうしの移動（v0.20）：あとから縫う上のブロックの下だけを通るなら、糸を切らずにつなぐ
          (hideTravel && underCovers(hideTravel, curRun[curRun.length - 1], run[0])));
        // つなぎ目で、次の始まりが今の終わりのすぐ近く（短い針を省く長さ未満）なら、その針を落とす（同じ穴を2回刺さない。v0.20）
        const join = (maxL) => {
          const a = curRun[curRun.length - 1], minJ = Math.max(1, (b.minLen != null ? b.minLen : 0.3) * MM);
          const r = run.length > 1 && dist(a, run[0]) < minJ ? run.slice(1) : run;
          curRun.push(...splitLong([a, r[0]], maxL).slice(1, -1), ...(dist(a, r[0]) < 0.5 ? r.slice(1) : r));
        };
        if (hidden) join(3 * MM);
        else if (curRun && ((near && after !== 'always') || after === 'never')) {
          // 短い移動は縫ってつなぐ（長ければ 7mm ごとに分ける）
          join(7 * MM);
        } else {
          closeRun();
          curRun = b.tieIn ? tieIn(run.slice()) : run.slice();
          curColor.runs.push(curRun);
        }
        owner = b;
      });
      prevEnd = res.end; prevBlock = b;
    }
    closeRun();
    // シミュレーター用の列
    let n = 0;
    colors.forEach((c, ci) => c.runs.forEach((run, ri) => run.forEach((p, i) => { seq.push([p[0], p[1], ci, i === 0 ? (ri === 0 ? 2 : 1) : 0]); n++; })));
    let trims = 0; colors.forEach((c) => { trims += Math.max(0, c.runs.length - 1); });
    return { per, design: { name: opts.name || 'design', colors }, seq, count: n, colorChanges: Math.max(0, colors.length - 1), trims };
  }
  // 線・柱の縫い目を、上の隠す形の中で切る（切れた断片は別の run）。何も重ならなければそのまま返す
  // 見えている形のふち：ふちの輪から上の隠す形を引いた残りの輪（細かい折れ線）を、ふちのブロックの形にする
  function visibleEdge(b, covers) {
    const rings = linesOf(b).filter((l) => l.closed).map((l) => l.pts.slice(0, -1)).filter((r) => r.length > 2);
    if (!rings.length) return b;
    const vis = visibleOf(rings, covers);
    return { ...b, paths: vis.filter((r) => r.length > 2).map((r) => ({ closed: true, nodes: G.simplifyRing(r, 0.25).map(([x, y]) => G.mkNode(x, y)) })) };
  }
  function cutLineRes(res, covers) {
    const cv = coverTool(covers, null); if (!cv || res.feed) return res;
    const ul = cutRuns(res.ul, cv).filter((x) => x.length >= 2), top = cutRuns(res.top, cv).filter((x) => x.length >= 2), all = ul.concat(top), last = all[all.length - 1];
    return { ...res, ul, top, start: all.length ? all[0][0] : null, end: last ? last[last.length - 1] : null, count: all.reduce((n, x) => n + x.length, 0) };
  }
  function clearCache(id) { if (id) cache.delete(id); else cache.clear(); }

  // visibleOf(rings, covers)：見えている所の輪（covers が重ならなければ rings のまま）。テストと画面の確認用
  const visibleOf = (rings, covers) => { const cv = coverTool(covers, rings); return cv ? visibleRings(rings, cv) : rings; };
  // maxWidthOf(rings)：形のいちばん太い所の幅（形の中に入る最大の円の直径、mm）。穴の中は形の外（偶奇）。升目に塗って、外までの距離を測る（誤差 ±0.3mm 程度）
  function maxWidthOf(rings) {
    rings = (rings || []).filter((r) => r && r.length > 2); if (!rings.length) return 0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const r of rings) for (const p of r) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const c = Math.max(1, Math.min(5, Math.max(x1 - x0, y1 - y0) / 200));   // 升目の細かさ（0.1mm 単位。0.1〜0.5mm）
    const W = Math.ceil((x1 - x0) / c) + 3, H = Math.ceil((y1 - y0) / c) + 3, ox = x0 - c * 1.5, oy = y0 - c * 1.5;
    const ins = new Uint8Array(W * H);
    // 走査線：各行の中心で形の辺との交点を数え、偶奇で内側を塗る
    for (let j = 0; j < H; j++) {
      const y = oy + (j + 0.5) * c, xs = [];
      for (const r of rings) for (let i = 0, n = r.length; i < n; i++) {
        const a = r[i], b = r[(i + 1) % n];
        if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - ox) / c - 0.5)), i1 = Math.min(W - 1, Math.floor((xs[k + 1] - ox) / c - 0.5));
        for (let i = i0; i <= i1; i++) ins[j * W + i] = 1;
      }
    }
    // 外（0）までの距離の2乗（Felzenszwalb の距離変換）
    const INF = 1e12, f = new Float64Array(W * H), tmp = new Float64Array(Math.max(W, H)), v = new Int32Array(Math.max(W, H)), z = new Float64Array(Math.max(W, H) + 1), out = new Float64Array(W * H);
    for (let i = 0; i < f.length; i++) f[i] = ins[i] ? INF : 0;
    const edt = (get, put, n) => {
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) {
        let s; for (;;) { const p = v[k]; s = ((get(q) + q * q) - (get(p) + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
        if (s <= z[k]) { v[k] = q; z[k] = -INF; z[k + 1] = INF; } else { k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      }
      k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; put(q, (q - p) * (q - p) + get(p)); }
    };
    for (let i = 0; i < W; i++) edt((j) => f[j * W + i], (j, d) => { out[j * W + i] = d; }, H);
    let best = 0;
    for (let j = 0; j < H; j++) { edt((i) => out[j * W + i], (i, d) => { tmp[i] = d; }, W); for (let i = 0; i < W; i++) if (ins[j * W + i] && tmp[i] > best) best = tmp[i]; }
    return Math.max(0, 2 * (Math.sqrt(best) - 0.5) * c) / MM;
  }
  // 細い面をサテンで作るときの設定。幅が limitMM 以下ならサテン（形に沿う・向きは自動）。幅 7mm 超は、limit まで分けずに1針で渡す
  function autoSatinProps(b, limitMM) {
    if (!(limitMM > 0)) return null;
    const rs = ringsOf(b); if (!rs.length) return null;
    const w = maxWidthOf(rs); if (!(w > 0) || w > limitMM) return null;
    return { type: 'satin', satinFlow: 'shape', dirsAuto: true, ...(w > 7 ? { maxLen: Math.min(10, +(w + 0.5).toFixed(1)) } : null) };
  }
  ES.stitch = { maxWidthOf, autoSatinProps, generate, compile, clearCache, makeRows, makeRowsGrad, gradOf, sectionsOf, ringsOf, autoColDensity, visibleOf, coverShapes };
})(typeof window !== 'undefined' ? window : globalThis);
