// 幾何の道具（ベジェの平坦化、多角形の内外判定、線の切り抜き、内側への縮小など）
// 座標の単位は 0.1mm。点は {x, y} か [x, y]（関数ごとに明記）。
(function (root) {
  const ES = root.ES = root.ES || {};

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  // ---- パス（ノード列）----
  // subpath = { closed, nodes: [{x, y, ix, iy, ox, oy, smooth}] }（ix,iy＝入るハンドル、ox,oy＝出るハンドル。点と同じなら直線）
  function mkNode(x, y) { return { x, y, ix: x, iy: y, ox: x, oy: y, smooth: false }; }
  function segCount(p) { return p.closed ? p.nodes.length : p.nodes.length - 1; }
  function segPts(p, i) {
    const a = p.nodes[i], b = p.nodes[(i + 1) % p.nodes.length];
    return [[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]];
  }
  function bez(p0, p1, p2, p3, t) {
    const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
  }
  const isLine = (c) => dist(c[0], c[1]) < 0.01 && dist(c[2], c[3]) < 0.01;
  // ベジェ1本を折れ線に（tol: 許容誤差、0.1mm 単位）
  function flattenCubic(c, tol, out) {
    if (isLine(c)) { out.push(c[3]); return; }
    const len = dist(c[0], c[1]) + dist(c[1], c[2]) + dist(c[2], c[3]);
    const n = Math.max(2, Math.min(200, Math.ceil(Math.sqrt(len / Math.max(tol, 0.05)) * 1.6)));
    for (let i = 1; i <= n; i++) out.push(bez(c[0], c[1], c[2], c[3], i / n));
  }
  // サブパスを折れ線に。閉じたパスは最後の点を最初と重ねない
  function flatten(p, tol = 0.5) {
    if (!p.nodes.length) return [];
    const out = [[p.nodes[0].x, p.nodes[0].y]];
    for (let i = 0; i < segCount(p); i++) flattenCubic(segPts(p, i), tol, out);
    if (p.closed && out.length > 1 && dist(out[0], out[out.length - 1]) < 0.01) out.pop();
    return out;
  }
  function pathD(p, f = (v) => +v.toFixed(1)) {
    const n = p.nodes; if (!n.length) return '';
    let d = `M${f(n[0].x)},${f(n[0].y)}`;
    for (let i = 0; i < segCount(p); i++) {
      const [, c1, c2, b] = segPts(p, i);
      if (isLine(segPts(p, i))) d += `L${f(b[0])},${f(b[1])}`;
      else d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(b[0])},${f(b[1])}`;
    }
    return p.closed ? d + 'Z' : d;
  }
  // 円・楕円をベジェ4本で
  function ellipsePath(cx, cy, rx, ry) {
    const k = 0.5522847498;
    const pts = [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy], [cx, cy - ry]];
    const nodes = pts.map(([x, y], i) => {
      const n = mkNode(x, y); n.smooth = true;
      const tx = [0, -1, 0, 1][i] * rx * k, ty = [1, 0, -1, 0][i] * ry * k;
      n.ix = x - tx; n.iy = y - ty; n.ox = x + tx; n.oy = y + ty; return n;
    });
    return { closed: true, nodes };
  }
  function rectPath(x0, y0, x1, y1, r = 0) {
    if (r <= 0) return { closed: true, nodes: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => mkNode(x, y)) };
    r = Math.min(r, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2); const k = 0.5522847498 * r;
    const N = (x, y, ix, iy, ox, oy) => ({ x, y, ix, iy, ox, oy, smooth: true });
    return { closed: true, nodes: [
      N(x0 + r, y0, x0 + r - k, y0, x0 + r, y0), N(x1 - r, y0, x1 - r, y0, x1 - r + k, y0),
      N(x1, y0 + r, x1, y0 + r - k, x1, y0 + r), N(x1, y1 - r, x1, y1 - r, x1, y1 - r + k),
      N(x1 - r, y1, x1 - r + k, y1, x1 - r, y1), N(x0 + r, y1, x0 + r, y1, x0 + r - k, y1),
      N(x0, y1 - r, x0, y1 - r + k, x0, y1 - r), N(x0, y0 + r, x0, y0 + r, x0, y0 + r - k)] };
  }
  function starPath(cx, cy, R, r, n = 5) {
    const nodes = [];
    for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R; nodes.push(mkNode(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)); }
    return { closed: true, nodes };
  }
  // 折れ線（[x,y]の配列）を、なめらかなベジェのパスに（Catmull-Rom）
  function smoothPath(pts, closed, tension = 1) {
    const N = pts.length, nodes = pts.map(([x, y]) => mkNode(x, y));
    if (N < 3) return { closed, nodes };
    for (let i = 0; i < N; i++) {
      const p = pts[(i - 1 + N) % N], q = pts[(i + 1) % N];
      if (!closed && (i === 0 || i === N - 1)) continue;
      const tx = (q[0] - p[0]) / 6 * tension, ty = (q[1] - p[1]) / 6 * tension, n = nodes[i];
      n.ix = n.x - tx; n.iy = n.y - ty; n.ox = n.x + tx; n.oy = n.y + ty; n.smooth = true;
    }
    return { closed, nodes };
  }
  // 折れ線の間引き（Ramer-Douglas-Peucker）
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1;
      const A = pts[a], B = pts[b], L = dist(A, B) || 1e-9;
      for (let i = a + 1; i < b; i++) {
        const P = pts[i], d = Math.abs((B[0] - A[0]) * (A[1] - P[1]) - (A[0] - P[0]) * (B[1] - A[1])) / L;
        if (d > md) { md = d; mi = i; }
      }
      if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  // 閉じた輪の間引き。始点と終点が同じだと RDP が崩れるので、始点から一番遠い点で2つに分けて間引く
  function simplifyRing(pts, tol) {
    if (pts.length < 4) return pts.slice();
    let k = 0, md = -1; pts.forEach((p, i) => { const d = dist(p, pts[0]); if (d > md) { md = d; k = i; } });
    const a = simplify(pts.slice(0, k + 1), tol), b = simplify(pts.slice(k).concat([pts[0]]), tol);
    return a.concat(b.slice(1, -1));
  }
  function transformPath(p, fn) {
    for (const n of p.nodes) {
      [n.x, n.y] = fn([n.x, n.y]); [n.ix, n.iy] = fn([n.ix, n.iy]); [n.ox, n.oy] = fn([n.ox, n.oy]);
    }
  }
  function reversePath(p) {
    p.nodes.reverse();
    for (const n of p.nodes) { [n.ix, n.ox] = [n.ox, n.ix]; [n.iy, n.oy] = [n.oy, n.iy]; }
  }

  // ---- 多角形 ----
  function bboxOf(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  }
  function bboxOfRings(rings) { return bboxOf([].concat(...rings)); }
  function ringArea(r) { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
  // 偶奇規則で内側か
  function inside(pt, rings) {
    let c = false; const [x, y] = pt;
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  // 多角形の辺を、範囲検索しやすい形にまとめる
  function edgesOf(rings) {
    const E = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      E.push({ a, b, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
    }
    return E;
  }
  // 線分 p→q と線分 a→b の交点のパラメータ t（p→q 側）
  function segT(p, q, a, b) {
    const rx = q[0] - p[0], ry = q[1] - p[1], sx = b[0] - a[0], sy = b[1] - a[1];
    const den = rx * sy - ry * sx; if (Math.abs(den) < 1e-12) return null;
    const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / den;
    return (t >= 0 && t <= 1 && u >= 0 && u < 1) ? t : null;
  }
  // 折れ線を多角形の内側だけに切り抜く。戻り値は内側にある部分の折れ線の配列
  function clipPolyline(line, rings, edges) {
    edges = edges || edgesOf(rings);
    const pieces = []; let cur = null, cum = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const p = line[i], q = line[i + 1], segL = dist(p, q);
      const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
      const ts = [0];
      for (const e of edges) {
        if (e.x1 < x0 || e.x0 > x1 || e.y1 < y0 || e.y0 > y1) continue;
        const t = segT(p, q, e.a, e.b); if (t !== null) ts.push(t);
      }
      ts.push(1); ts.sort((m, n) => m - n);
      for (let k = 0; k < ts.length - 1; k++) {
        const ta = ts[k], tb = ts[k + 1]; if (tb - ta < 1e-9) continue;
        const mid = lerp(p, q, (ta + tb) / 2);
        // 区間は切れ目なく並ぶので、直前の区間も内側なら cur の最後の点がこの区間の始点と一致する
        // u0: 元の折れ線の始点から測った、この部分の始まりの位置（段ずらしをそろえるのに使う）
        if (inside(mid, rings)) { if (!cur) { cur = [lerp(p, q, ta)]; cur.u0 = cum + ta * segL; pieces.push(cur); } cur.push(lerp(p, q, tb)); }
        else cur = null;
      }
      cum += segL;
    }
    return pieces.filter((pc) => pc.length >= 2 && polyLen(pc) > 0.5);
  }
  // 内側かどうかを関数で決める切り抜き（「形の中で、かつ別の形の外」など）。edges は境目になりうる辺すべて
  function clipPolylineBy(line, edges, isIn) {
    const pieces = []; let cur = null, cum = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const p = line[i], q = line[i + 1], segL = dist(p, q);
      const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
      const ts = [0];
      for (const e of edges) { if (e.x1 < x0 || e.x0 > x1 || e.y1 < y0 || e.y0 > y1) continue; const t = segT(p, q, e.a, e.b); if (t !== null) ts.push(t); }
      ts.push(1); ts.sort((m, n) => m - n);
      for (let k = 0; k < ts.length - 1; k++) {
        const ta = ts[k], tb = ts[k + 1]; if (tb - ta < 1e-9) continue;
        if (isIn(lerp(p, q, (ta + tb) / 2))) { if (!cur) { cur = [lerp(p, q, ta)]; cur.u0 = cum + ta * segL; pieces.push(cur); } cur.push(lerp(p, q, tb)); }
        else cur = null;
      }
      cum += segL;
    }
    return pieces.filter((pc) => pc.length >= 2 && polyLen(pc) > 0.5);
  }
  function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]); return L; }
  // 折れ線を一定間隔で打ち直す（角は残す）
  function resample(pts, step, keepCorners = true) {
    if (pts.length < 2) return pts.slice();
    const out = [pts[0]]; let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = dist(a, b); if (L < 1e-9) continue;
      let s = step - carry;
      while (s < L) { out.push(lerp(a, b, s / L)); s += step; }
      carry = L - (s - step);
      const corner = keepCorners && i < pts.length - 1 && turnAngle(a, b, pts[i + 1]) > 0.5;
      if (corner) { if (dist(out[out.length - 1], b) > step * 0.25) out.push(b); else out[out.length - 1] = b; carry = 0; }
    }
    const last = pts[pts.length - 1];
    if (dist(out[out.length - 1], last) > step * 0.3) out.push(last); else out[out.length - 1] = last;
    return out;
  }
  function turnAngle(a, b, c) {
    const a1 = Math.atan2(b[1] - a[1], b[0] - a[0]), a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let d = Math.abs(a2 - a1); if (d > Math.PI) d = 2 * Math.PI - d; return d;
  }
  // 閉じた折れ線を内側へ d だけ寄せる（簡易版：各頂点を角の二等分線方向へ。小さい d 向け）
  function offsetRing(r, d) {
    const N = r.length, s = ringArea(r) > 0 ? 1 : -1, out = [];
    for (let i = 0; i < N; i++) {
      const p = r[(i - 1 + N) % N], c = r[i], q = r[(i + 1) % N];
      let ax = c[0] - p[0], ay = c[1] - p[1], bx = q[0] - c[0], by = q[1] - c[1];
      const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1; ax /= la; ay /= la; bx /= lb; by /= lb;
      // 内向きの法線（反時計回りなら左が内側）
      const n1 = [-ay * s, ax * s], n2 = [-by * s, bx * s];
      let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = Math.hypot(mx, my);
      if (ml < 1e-6) { mx = n1[0]; my = n1[1]; } else { mx /= ml; my /= ml; }
      const cos = mx * n1[0] + my * n1[1], k = Math.min(3, 1 / Math.max(cos, 0.34));
      out.push([c[0] + mx * d * k, c[1] + my * d * k]);
    }
    return out;
  }

  ES.geom = { dist, lerp, mkNode, segCount, segPts, bez, flatten, flattenCubic, pathD, ellipsePath, rectPath, starPath, smoothPath, simplify, simplifyRing,
    transformPath, reversePath, bboxOf, bboxOfRings, ringArea, inside, edgesOf, clipPolyline, clipPolylineBy, polyLen, resample, turnAngle, offsetRing };
})(typeof window !== 'undefined' ? window : globalThis);
