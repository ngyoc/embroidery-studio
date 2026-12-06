// 文字のサテン：線の向きと直角に糸を渡すための「向きの場」を、文字の輪郭から作る（DOM なし・Node でテストできる）
// 単位は 0.1mm。
// 考え方：
//   輪郭の点ごとに内向きの法線を出し、反対側のふちまでの距離（線の幅）を測る。
//   線を横切る向き（幅のほうが、それと直角の向きの広がりより短い）のものだけを「横木」として残す。
//   形の中の点の糸の向きは、近くの横木の向きの重みつき平均（向きは 180° 同じとみなす）。
//   横木はそれぞれ線の中を端から端まで渡るので、線の中の点はどれかの横木の上にほぼ乗る（＝線と直角）。
//   線の端（縦棒の上下のふち）や、線と線の交わる所には横木ができないので、まわりの横木の向きでうめる。
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;
  const { dist } = G;

  // 輪の辺を、升目（cell）ごとに入れる。辺ごとに内向きの法線も持たせる
  function edgeGrid(rings, inward, cell) {
    const edges = [], grid = new Map();
    rings.forEach((r, ri) => {
      const s = inward[ri];
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length], l = dist(a, b); if (l < 1e-9) continue;
        const e = { a, b, n: [-(b[1] - a[1]) / l * s, (b[0] - a[0]) / l * s], id: edges.length };
        edges.push(e);
        const x0 = Math.floor(Math.min(a[0], b[0]) / cell), x1 = Math.floor(Math.max(a[0], b[0]) / cell);
        const y0 = Math.floor(Math.min(a[1], b[1]) / cell), y1 = Math.floor(Math.max(a[1], b[1]) / cell);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ',' + y; let l2 = grid.get(k); if (!l2) grid.set(k, l2 = []); l2.push(e); }
      }
    });
    return { edges, grid, cell };
  }
  // 点 p から向き d（単位ベクトル）へ進んで、最初に当たる辺。maxT まで。戻り値 { t, e } か null
  function rayHit(eg, p, d, maxT) {
    const { grid, cell } = eg, seen = new Set(); let best = null;
    const step = cell / 2;
    for (let s = 0; s <= maxT + cell; s += step) {
      if (best && s > best.t + cell) break;
      const x = p[0] + d[0] * s, y = p[1] + d[1] * s, k = Math.floor(x / cell) + ',' + Math.floor(y / cell);
      if (seen.has(k)) continue; seen.add(k);
      const l = grid.get(k); if (!l) continue;
      for (const e of l) {
        // 線分 e.a→e.b と、半直線 p + d t の交点
        const sx = e.b[0] - e.a[0], sy = e.b[1] - e.a[1], den = d[0] * sy - d[1] * sx; if (Math.abs(den) < 1e-12) continue;
        const qx = e.a[0] - p[0], qy = e.a[1] - p[1], t = (qx * sy - qy * sx) / den, u = (qx * d[1] - qy * d[0]) / den;
        if (t > 0.2 && t <= maxT && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, e };
      }
    }
    return best;
  }
  // 点と線分の距離
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
  }
  // 輪ごとに、左右どちらの法線が形の内側を向くか（+1：左が内側）。いくつかの点で試して多いほう
  function inwardSigns(rings) {
    return rings.map((r) => {
      let vote = 0; const n = Math.min(9, r.length);
      for (let k = 0; k < n; k++) {
        const i = Math.floor(k * r.length / n), a = r[i], b = r[(i + 1) % r.length], l = dist(a, b); if (l < 1e-6) continue;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, e = Math.min(0.3, l / 4);
        vote += G.inside([m[0] + nx * e, m[1] + ny * e], rings) ? 1 : -1;
      }
      return vote >= 0 ? 1 : -1;
    });
  }

  // 横木を作る。o.step：輪郭の点の間隔、o.maxW：これより太い線は横木を作らない
  function ribsOf(rings, o = {}) {
    const step = o.step || 2, maxW = o.maxW || 150, inward = inwardSigns(rings), eg = edgeGrid(rings, inward, 10), ribs = [];
    rings.forEach((r, ri) => {
      const s = inward[ri], pts = G.resample(r.concat([r[0]]), step, false); pts.pop();
      const N = pts.length; if (N < 3) return;
      // 点ごとに：法線 n、横木になったら t（幅）。long＝反対側は向かい合っているが、幅より直角の広がりが短い（線の分かれ目の可能性）
      const S = [];
      for (let i = 0; i < N; i++) {
        // 接線は前後 2 点から（角のギザギザで向きがふらつかないように）
        const p = pts[(i - 2 + N) % N], q = pts[(i + 2) % N], tl = dist(p, q); if (tl < 1e-6) { S.push(null); continue; }
        const tx = (q[0] - p[0]) / tl, ty = (q[1] - p[1]) / tl, n = [-ty * s, tx * s], a = pts[i], st = { a, n, t: 0, long: false };
        S.push(st);
        const h = rayHit(eg, [a[0] + n[0] * 0.3, a[1] + n[1] * 0.3], n, maxW);
        // 反対側のふちが向かい合っている（内向きの法線がおおむね逆向き）ときだけ
        if (!h || n[0] * h.e.n[0] + n[1] * h.e.n[1] > -0.3) continue;
        const t = h.t + 0.3, b = [a[0] + n[0] * t, a[1] + n[1] * t];
        // 横木の真ん中から、直角の向きへの広がり。幅より短ければ、線を縦に渡ってしまう向きなので使わない
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], tv = [-n[1], n[0]];
        const h1 = rayHit(eg, m, tv, t * 1.5), h2 = rayHit(eg, m, [-tv[0], -tv[1]], t * 1.5);
        const ext = (h1 ? h1.t : t * 1.5) + (h2 ? h2.t : t * 1.5);
        if (t > ext) { st.long = true; continue; }
        st.t = t;
      }
      // 線の分かれ目（「H」の縦棒に横棒がつく所など）：ふちはまっすぐ続くのに、反対側が横棒の奥まで抜けて横木にならない。
      // 同じふちの前後（WIN 点以内）に、同じ向きの横木が両方にあれば、その幅の平均で横木を補う（縦棒の糸が分かれ目でも途切れない）
      const WIN = Math.max(3, Math.round(20 / step)), fill = S.map(() => 0);
      for (let i = 0; i < N; i++) {
        const st = S[i]; if (!st || st.t || !st.long) continue;
        const side = (dir) => { for (let k = 1; k <= WIN; k++) { const o = S[(i + dir * k + N * WIN) % N]; if (o && o.t && o.n[0] * st.n[0] + o.n[1] * st.n[1] > 0.95) return o.t; } return 0; };
        const ta = side(-1), tb = side(1); if (ta && tb) fill[i] = (ta + tb) / 2;
      }
      S.forEach((st, i) => {
        if (!st) return; const t = st.t || fill[i]; if (!t) return;
        const ang = Math.atan2(st.n[1], st.n[0]);
        ribs.push({ a: st.a, b: [st.a[0] + st.n[0] * t, st.a[1] + st.n[1] * t], c2: Math.cos(2 * ang), s2: Math.sin(2 * ang), w: t });
      });
    });
    return ribs;
  }

  // 向きの場：点 p での糸の向き（単位ベクトル）を返す関数。横木が近くにないときは fallback(p)
  // o.sigma：近い横木ほど強く効かせる幅（0.1mm）
  function fieldOf(ribs, fallback, o = {}) {
    const cell = 5, grid = new Map(), sigma = o.sigma || 1.5, cache = new Map(), q = o.quant || 2, stamp = new Int32Array(ribs.length).fill(-1);
    let tick = 0;
    ribs.forEach((rb, i) => {
      const L = dist(rb.a, rb.b), n = Math.max(1, Math.ceil(L / (cell / 2))), keys = new Set();
      for (let k = 0; k <= n; k++) { const x = rb.a[0] + (rb.b[0] - rb.a[0]) * k / n, y = rb.a[1] + (rb.b[1] - rb.a[1]) * k / n; keys.add(Math.floor(x / cell) + ',' + Math.floor(y / cell)); }
      for (const k of keys) { let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
    });
    const gather = (p, R) => {
      const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), out = []; tick++;
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const l = grid.get((cx + i) + ',' + (cy + j)); if (!l) continue; for (const k of l) if (stamp[k] !== tick) { stamp[k] = tick; out.push(k); } }
      return out;
    };
    return (p) => {
      const key = Math.round(p[0] / q) + ',' + Math.round(p[1] / q), c = cache.get(key); if (c) return c;
      let res = null;
      // 近い升目から探し、見つかった一番近い横木がその範囲の内側なら確定（遠い横木を見落とさない）
      for (const R of [1, 2, 4, 8, 12]) {
        const ids = gather(p, R); if (!ids.length) continue;
        const ds = ids.map((k) => segDist(p, ribs[k].a, ribs[k].b)); let dmin = Infinity; for (const d of ds) if (d < dmin) dmin = d;
        if (dmin > R * cell && R < 12) continue;
        let cx = 0, cy = 0;
        ids.forEach((k, i) => { const z = (ds[i] - dmin) / sigma; if (z > 4) return; const w = Math.exp(-z * z); cx += w * ribs[k].c2; cy += w * ribs[k].s2; });
        if (Math.hypot(cx, cy) < 1e-9) { const k = ids[ds.indexOf(dmin)]; cx = ribs[k].c2; cy = ribs[k].s2; }
        const t = Math.atan2(cy, cx) / 2; res = [Math.cos(t), Math.sin(t)]; break;
      }
      if (!res) res = fallback(p);
      cache.set(key, res); return res;
    };
  }

  // 輪を、つながった形（外側の輪＋その中の穴）ごとに分ける。戻り値：形ごとの輪の配列
  function partsOf(rings) {
    const depth = rings.map((r, i) => rings.reduce((n, o, j) => n + (j !== i && G.inside(r[0], [o]) ? 1 : 0), 0));
    const parts = [];
    rings.forEach((r, i) => {
      if (depth[i] % 2 === 1) return;
      // この外側の輪のすぐ内側にある穴（深さが 1 つ深く、この輪の中にあるもの）
      const holes = rings.filter((h, j) => depth[j] === depth[i] + 1 && G.inside(h[0], [r]));
      parts.push([r, ...holes]);
    });
    return parts;
  }

  // ふちの下縫い：形（外側の輪＋穴）を inset だけ内側に寄せた輪をたどる。ただし、形の中で、元のふちから inset の半分以上
  // 離れている所だけを使う（細い所でねじれた輪や、輪郭の小さなねじれの所は省く）。
  // 戻り値：針の列（2mm ごと）の配列。from に近い所から、端の近い順に並べる（輪がまるごと残ったときは from に近い点から一周）
  function edgeUnderlay(part, inset, from) {
    const edges = G.edgesOf(part), cell = 10, grid = new Map();
    for (const e of edges) for (let x = Math.floor(e.x0 / cell); x <= Math.floor(e.x1 / cell); x++) for (let y = Math.floor(e.y0 / cell); y <= Math.floor(e.y1 / cell); y++) { const k = x + ',' + y; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(e); }
    const thr = inset * 0.5;
    const farFromEdge = (p) => {
      for (let x = Math.floor((p[0] - thr) / cell); x <= Math.floor((p[0] + thr) / cell); x++) for (let y = Math.floor((p[1] - thr) / cell); y <= Math.floor((p[1] + thr) / cell); y++) {
        const l = grid.get(x + ',' + y); if (l) for (const e of l) if (segDist(p, e.a, e.b) < thr) return false;
      }
      return true;
    };
    // 細かい点の列を、step（2mm）ごとの針にする。針の真ん中が形の外やふちの近くに出るときは、手前の点で針を落とす（へこんだ曲がりで外に出ないように）
    const step = 20, okMid = (p) => G.inside(p, part) && farFromEdge(p);
    const coarse = (f) => {
      const out = [f[0]]; let i = 0;
      while (i < f.length - 1) {
        let j = i + 1; while (j + 1 < f.length && dist(f[i], f[j + 1]) <= step) j++;
        while (j > i + 1 && !okMid([(f[i][0] + f[j][0]) / 2, (f[i][1] + f[j][1]) / 2])) j--;
        out.push(f[j]); i = j;
      }
      return out;
    };
    const pieces = [];
    part.forEach((r, i) => {
      const off = G.offsetRing(r, i === 0 ? inset : -inset), fine = G.resample(off.concat([off[0]]), 2, false); fine.pop();
      const ok = fine.map((p) => farFromEdge(p) && G.inside(p, part));
      if (ok.every(Boolean)) { pieces.push({ pts: fine, loop: true }); return; }
      // 使えない点の次から始めて、続いて使える所を切り出す
      const N = fine.length, s0 = ok.indexOf(false); let cur = null;
      for (let k = 1; k <= N; k++) {
        const j = (s0 + k) % N;
        if (ok[j]) { if (!cur) pieces.push({ pts: cur = [], loop: false }); cur.push(fine[j]); } else cur = null;
      }
    });
    const left = pieces.filter((pc) => G.polyLen(pc.pts) >= 10), out = []; let c = from;
    while (left.length) {
      let bi = 0, bd = Infinity, rev = false, at = 0;
      left.forEach((pc, i) => {
        if (!c) return;
        if (pc.loop) pc.pts.forEach((p, j) => { const d = dist(p, c); if (d < bd) { bd = d; bi = i; at = j; rev = false; } });
        else { const a = dist(pc.pts[0], c), z = dist(pc.pts[pc.pts.length - 1], c); if (a < bd) { bd = a; bi = i; rev = false; } if (z < bd) { bd = z; bi = i; rev = true; } }
      });
      const pc = left.splice(bi, 1)[0];
      const run = coarse(pc.loop ? pc.pts.slice(at).concat(pc.pts.slice(0, at + 1)) : (rev ? pc.pts.slice().reverse() : pc.pts));
      out.push(run); c = run[run.length - 1];
    }
    return out;
  }

  // ---- 段（流線）を縫う順 ----
  // 段どうしの「となり」（いちばん近い所が間隔の 1.6 倍以内）をつないだ図を作り、それに沿って縫う。
  //   ・となりの段の端が近ければ、そのままジグザグで続ける
  //   ・ある段を縫ったら、まだ縫っていない段が二手以上に分かれた（線の分かれ目）ときは、小さいほうの枝を先に縫う：
  //     その枝の中（まだ縫っていない所＝あとで隠れる所）を通って枝の先まで移動し、先から分かれ目へ縫いもどる。
  //     縫い終わったら分かれ目にいるので、残りの枝へそのまま続けられる（縫った所の上を移動の糸が通らない）
  //   ・続けられる段がないときは、図の上で一番近い（縫った所を通るのは高くつく）まだの段へ、段の真ん中をたどって移動する
  // o.sp：段の間隔、o.adj：続けて縫ってよい端どうしの距離、o.len：移動の針の長さ、o.stitch(pts, rev, k)：段の針、o.isIn(p)：形の中か
  // 戻り値：針の列の配列（移動を含む）
  function planRows(lines, from, o) {
    const n = lines.length; if (!n) return [];
    const rows = lines.map((pts) => ({ pts, a: pts[0], z: pts[pts.length - 1], m: pts[Math.floor(pts.length / 2)] }));
    // となりの図：点の升目で、ほかの段の点が thr 以内にあるか
    const thr = o.sp * 1.6, cell = thr, grid = new Map(), nb = rows.map(() => new Set());
    rows.forEach((r, i) => r.pts.forEach((p) => { const k = Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i, p); }));
    rows.forEach((r, i) => r.pts.forEach((p) => {
      const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell);
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) { const l = grid.get((cx + x) + ',' + (cy + y)); if (!l) continue;
        for (let k = 0; k < l.length; k += 2) { const j = l[k]; if (j !== i && !nb[i].has(j) && dist(p, l[k + 1]) <= thr) { nb[i].add(j); nb[j].add(i); } } }
    }));
    const sewn = new Uint8Array(n), stack = [];   // stack：先に縫う枝（段の番号の Set）の積み重ね
    const allowed = (j) => !sewn[j] && (!stack.length || stack[stack.length - 1].has(j));
    // まだの段の、つながった集まり（allowed の中だけで）
    const compOf = (s) => { const seen = new Set([s]), q = [s]; while (q.length) { const i = q.pop(); for (const j of nb[i]) if (!seen.has(j) && allowed(j)) { seen.add(j); q.push(j); } } return seen; };
    // 移動の道：段の図の上の最短（縫った段を通るのは 4 倍、まだの段は 1）。道の段の真ん中を結ぶ
    const route = (s, goal) => {
      const D = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n); D[s] = 0;
      for (;;) {
        let i = -1, bd = Infinity; for (let k = 0; k < n; k++) if (!done[k] && D[k] < bd) { bd = D[k]; i = k; }
        if (i < 0 || goal(i)) return i < 0 ? null : { end: i, prev };
        done[i] = 1;
        for (const j of nb[i]) { const c = D[i] + (sewn[j] ? 4 : 1); if (c < D[j]) { D[j] = c; prev[j] = i; } }
      }
    };
    const pathMids = (res, s) => { const ids = []; for (let i = res.prev[res.end]; i >= 0 && i !== s; i = res.prev[i]) ids.push(i); return ids.reverse().map((i) => rows[i].m); };
    const runs = []; let run = null, pos = from, last = -1, k = 0;
    const travel = (pts) => { const t = G.resample([pos, ...pts], o.len, true); run.push(...t.slice(1)); pos = run[run.length - 1]; };
    const sew = (j, cont) => {
      const r = rows[j], rev = pos ? dist(pos, r.z) < dist(pos, r.a) : false, st = o.stitch(r.pts, rev, k++);
      if (cont) run.push(...st.slice(1)); else run.push(...st);
      sewn[j] = 1; last = j; pos = run[run.length - 1];
    };
    let left = n;
    while (left > 0) {
      while (stack.length && ![...stack[stack.length - 1]].some((j) => !sewn[j])) stack.pop();
      // 1) となりの段へジグザグで続ける
      let next = -1;
      if (last >= 0) {
        let bd = Infinity;
        for (const j of nb[last]) { if (!allowed(j)) continue; const r = rows[j], d = Math.min(dist(pos, r.a), dist(pos, r.z)); if (d < bd) { bd = d; next = j; } }
        if (next >= 0) {
          const r = rows[next], e = dist(pos, r.a) < dist(pos, r.z) ? r.a : r.z, mid = G.lerp(pos, e, 0.5), ml = dist(mid, r.m) || 1;
          if (bd > o.adj || !o.isIn(G.lerp(mid, r.m, Math.min(0.5, 1.5 / ml)))) next = -1;
        }
      }
      if (next >= 0) sew(next, true);
      else if (last < 0) {
        // 最初の段：今の位置に一番近い端
        let bd = Infinity; rows.forEach((r, j) => { if (!allowed(j)) return; const d = pos ? Math.min(dist(pos, r.a), dist(pos, r.z)) : j; if (d < bd) { bd = d; next = j; } });
        run = []; runs.push(run); sew(next, false);
      } else {
        // 2) 移動：図の上で一番近いまだの段へ
        const res = route(last, (i) => allowed(i));
        if (res) { travel(pathMids(res, last).concat([nearEnd(rows[res.end], rows[res.end].m)])); sew(res.end, true); }
        else {
          // 図がつながっていない：一番近い端から新しい列（あとで形の中を通してつなぐ）
          let bd = Infinity; rows.forEach((r, j) => { if (!allowed(j)) return; const d = Math.min(dist(pos, r.a), dist(pos, r.z)); if (d < bd) { bd = d; next = j; } });
          run = []; runs.push(run); sew(next, false);
        }
      }
      left--;
      // 3) 分かれ目：今の段のとなりのまだの段が、別々の集まりに分かれたら、小さい枝を先に
      const adjs = [...nb[last]].filter(allowed);
      if (adjs.length >= 2) {
        const comps = [];
        for (const j of adjs) if (!comps.some((c) => c.has(j))) comps.push(compOf(j));
        if (comps.length >= 2) {
          comps.sort((a, b) => a.size - b.size);
          const S = comps[0]; stack.push(S);
          // 枝の先：枝の中で、今の段のとなりから一番遠い段
          const s0 = adjs.find((j) => S.has(j)), hop = new Map([[s0, 0]]), q = [s0]; let far = s0;
          while (q.length) { const i = q.shift(); for (const j of nb[i]) if (S.has(j) && !hop.has(j)) { hop.set(j, hop.get(i) + 1); q.push(j); if (hop.get(j) > hop.get(far)) far = j; } }
          if (far !== s0) {
            // 枝の中の道（段の真ん中）を通って先まで移動し、先の段から縫いもどる
            const res = route(last, (i) => i === far);
            if (res) { travel(pathMids(res, last).concat([nearEnd(rows[far], rows[res.prev[far]] ? rows[res.prev[far]].m : pos)])); sew(far, true); left--; }
          }
        }
      }
    }
    return runs;
  }
  // 段の端のうち、点 p に近いほう
  function nearEnd(r, p) { return dist(r.a, p) <= dist(r.z, p) ? r.a : r.z; }

  // 速い「形の中か」（G.inside と同じ偶奇の判定。辺を高さの帯ごとに分けておき、点の高さの帯の辺だけを数える）
  function insideFn(rings) {
    const band = 5, bands = new Map();
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j], y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      for (let k = Math.floor(y0 / band); k <= Math.floor(y1 / band); k++) { let l = bands.get(k); if (!l) bands.set(k, l = []); l.push(a, b); }
    }
    return (pt) => {
      const [x, y] = pt, l = bands.get(Math.floor(y / band)); if (!l) return false;
      let c = false;
      for (let k = 0; k < l.length; k += 2) { const a = l[k], b = l[k + 1]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
      return c;
    };
  }

  // 点 p が輪のふちから d 以内か、を調べる関数
  function nearEdgeFn(rings) {
    const cell = 10, grid = new Map();
    for (const e of G.edgesOf(rings)) for (let x = Math.floor(e.x0 / cell); x <= Math.floor(e.x1 / cell); x++) for (let y = Math.floor(e.y0 / cell); y <= Math.floor(e.y1 / cell); y++) { const k = x + ',' + y; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(e); }
    return (p, d) => {
      for (let x = Math.floor((p[0] - d) / cell); x <= Math.floor((p[0] + d) / cell); x++) for (let y = Math.floor((p[1] - d) / cell); y <= Math.floor((p[1] + d) / cell); y++) {
        const l = grid.get(x + ',' + y); if (l) for (const e of l) if (segDist(p, e.a, e.b) <= d) return true;
      }
      return false;
    };
  }

  ES.textsatin = { ribsOf, fieldOf, partsOf, edgeUnderlay, planRows, insideFn, nearEdgeFn, segDist };
})(typeof window !== 'undefined' ? window : globalThis);
