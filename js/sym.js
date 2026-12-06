// 対称（ミラー・点対称・回転対称・万華鏡）
// 対称の定義 sym = { id, nm, type: 'mirror' | 'radial' | 'kaleido', c: [x, y], a: 角度（度。ミラーは軸の向き、回転は始まりの向き）, n: 数,
//   snap: 軸に吸い付く, clip: 点が軸を越えない, merge: 軸の近くの点を軸の上でつなぐ, mergeDist: つなぐ距離（mm）, stitch: 縫い方 'auto' | 'mirror' | 'solid' }
// snap・clip・merge は省略時 true（v0.14〜）。mergeDist は省略時 2mm
//   mirror  … 軸1本で左右対称（線対称）
//   radial  … 中心のまわりに n 個（n=2 で点対称）
//   kaleido … 万華鏡：中心のまわりに n 本の鏡（2n 個）
// DOM には触らない（Node でテストできる）。
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;
  const rad = (d) => d * Math.PI / 180;

  // ---- 変換（点 [x,y] → [x,y]）。mirrored＝向きが裏返るか ----
  function reflectFn(c, a) {
    const t = rad(a), cs = Math.cos(2 * t), sn = Math.sin(2 * t);
    return ([x, y]) => { const dx = x - c[0], dy = y - c[1]; return [c[0] + dx * cs + dy * sn, c[1] + dx * sn - dy * cs]; };
  }
  function rotateFn(c, deg) {
    const t = rad(deg), cs = Math.cos(t), sn = Math.sin(t);
    return ([x, y]) => { const dx = x - c[0], dy = y - c[1]; return [c[0] + dx * cs - dy * sn, c[1] + dx * sn + dy * cs]; };
  }
  // 軸の近くの点をつなぐ距離（0.1mm 単位）
  const tolOf = (s) => (!s || s.merge === false ? 0 : (s.mergeDist != null ? s.mergeDist : 2) * 10);
  // 元の形も含めた、すべての写し方
  function transforms(s) {
    const id = { f: (p) => p, mirrored: false };
    if (!s) return [id];
    if (s.type === 'mirror') return [id, { f: reflectFn(s.c, s.a), mirrored: true }];
    const n = Math.max(2, Math.round(s.n || 2)), out = [];
    for (let k = 0; k < n; k++) out.push({ f: rotateFn(s.c, k * 360 / n), mirrored: false });
    if (s.type === 'kaleido') { const m = reflectFn(s.c, s.a); for (let k = 0; k < n; k++) { const r = rotateFn(s.c, k * 360 / n); out.push({ f: (p) => r(m(p)), mirrored: true }); } }
    return out;
  }
  // 「元の形を置く範囲」（半平面の集まり）。軸をまたぐ形は、この範囲で切ってから写す
  //   mirror：軸の片側。kaleido：鏡と鏡の間のくさび（角度 180/n）。radial は切らない
  function domain(s, sideHint) {
    if (!s || s.type === 'radial') return null;
    const t = rad(s.a), nx = -Math.sin(t), ny = Math.cos(t);  // 軸の法線
    if (s.type === 'mirror') { const sg = sideHint || 1; return [{ p: s.c, n: [nx * sg, ny * sg] }]; }
    const w = Math.PI / Math.max(2, Math.round(s.n || 2)), t2 = t + w;
    return [{ p: s.c, n: [nx, ny] }, { p: s.c, n: [Math.sin(t2), -Math.cos(t2)] }];
  }
  const sideOf = (h, q) => (q[0] - h.p[0]) * h.n[0] + (q[1] - h.p[1]) * h.n[1];
  // 多角形を半平面で切る（Sutherland-Hodgman）。切り口の点は軸の上にぴったり置く
  function clipHalf(ring, h) {
    const out = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], da = sideOf(h, a), db = sideOf(h, b);
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    return out;
  }
  function clipDomain(ring, dom) { let r = ring; for (const h of dom) { if (r.length < 3) break; r = clipHalf(r, h); } return r.length >= 3 ? r : null; }
  // 軸（範囲の境目）をまたいでいるか
  function crosses(rings, dom) {
    if (!dom) return false;
    return rings.some((r) => dom.some((h) => { let pos = false, neg = false; for (const q of r) { const d = sideOf(h, q); if (d > 0.5) pos = true; if (d < -0.5) neg = true; } return pos && neg; }));
  }
  // どちら側に多く入っているか（ミラーで、元の形として残す側）
  function majorSide(rings, s) {
    const t = rad(s.a), nx = -Math.sin(t), ny = Math.cos(t); let sum = 0;
    rings.forEach((r) => r.forEach((q) => { sum += (q[0] - s.c[0]) * nx + (q[1] - s.c[1]) * ny; }));
    return sum >= 0 ? 1 : -1;
  }

  // ---- 輪どうしを合わせる（重なった辺を消して、つなぎ直す） ----
  // 切った形を写すと、軸の上の辺が向きだけ逆で重なる。それを打ち消すと、ひと続きの輪になる
  const key = (q) => Math.round(q[0] * 50) + ',' + Math.round(q[1] * 50);
  function unionByEdges(rings) {
    const edges = new Map(), add = (a, b) => { const k = key(a) + '>' + key(b), r = key(b) + '>' + key(a);
      if (edges.has(r)) { const n = edges.get(r) - 1; if (n) edges.set(r, n); else edges.delete(r); return; } edges.set(k, (edges.get(k) || 0) + 1); };
    const pt = new Map();
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (key(a) === key(b)) continue; pt.set(key(a), a); pt.set(key(b), b); add(a, b); }
    // 残った辺を始点ごとにまとめて、輪にたどる
    const from = new Map();
    for (const [k, cnt] of edges) { const [a, b] = k.split('>'); for (let c = 0; c < cnt; c++) { if (!from.has(a)) from.set(a, []); from.get(a).push(b); } }
    const loops = [];
    for (const [k0] of from) {
      while (from.get(k0) && from.get(k0).length) {
        const loop = [pt.get(k0)]; let cur = from.get(k0).pop(), guard = 0;
        while (cur !== k0 && guard++ < 1e6) { loop.push(pt.get(cur)); const nx = from.get(cur); if (!nx || !nx.length) break; cur = nx.pop(); }
        if (loop.length >= 3) loops.push(dropCollinear(loop));
      }
    }
    return loops.filter((l) => l.length >= 3 && Math.abs(G.ringArea(l)) > 1);
  }
  // 一直線上の点を間引く（軸の上に並んだ点など）
  function dropCollinear(r) {
    const out = [];
    for (let i = 0; i < r.length; i++) { const a = r[(i - 1 + r.length) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(cr) > 1e-6 * (1 + G.dist(a, b) * G.dist(b, c))) out.push(b); }
    return out.length >= 3 ? out : r;
  }

  // 軸から tol 以内の点を、軸の上へ寄せる（モデリングソフトの「結合」。寄せた点は写しの点と同じ位置になり、辺が打ち消し合ってつながる）
  function weldRings(rings, dom, tol) {
    if (!tol || !dom) return rings;
    return rings.map((r) => r.map((q) => { let p = q; for (const h of dom) { const d = sideOf(h, p); if (Math.abs(d) <= tol) p = [p[0] - h.n[0] * d, p[1] - h.n[1] * d]; } return p; }));
  }
  // 軸に辺がぴったり乗っているか（寄せたあと、軸の上に2点以上ある輪）
  const touches = (rings, dom) => rings.some((r) => dom.some((h) => r.filter((q) => Math.abs(sideOf(h, q)) < 0.5).length >= 2));
  // ---- 面：対称を反映した輪（形を切って写し、軸の上で合わせる）。軸をまたがず触れてもいないときは null（縫い目ごと写す） ----
  function symRings(rings0, s) {
    if (!s || s.type === 'radial') return null;
    const dom0 = domain(s, s.type === 'mirror' ? majorSide(rings0, s) : 1), rings = weldRings(rings0, dom0, tolOf(s));
    if (!crosses(rings, dom0) && !touches(rings, dom0)) return null;
    const pieces = rings.map((r) => clipDomain(r, dom0)).filter(Boolean);
    const all = [];
    for (const t of transforms(s)) for (const r of pieces) { let m = r.map(t.f); if (t.mirrored) m = m.reverse(); all.push(m); }
    return unionByEdges(all);
  }

  // 軸をまたぐ形を、元の側だけに切った形（またがなければ null）
  function domainPieces(rings0, s) {
    if (!s || s.type === 'radial') return null;
    const dom0 = domain(s, s.type === 'mirror' ? majorSide(rings0, s) : 1), rings = weldRings(rings0, dom0, tolOf(s));
    if (!crosses(rings, dom0) && !touches(rings, dom0)) return null;
    const pieces = rings.map((r) => clipDomain(r, dom0)).filter(Boolean);
    return pieces.length ? pieces : null;
  }
  // 形を写した輪をすべて（裏返る写しは向きをそろえる）
  function copyRings(rings, s) { const out = []; for (const t of transforms(s)) for (const r of rings) { let m = r.map(t.f); if (t.mirrored) m = m.reverse(); out.push(m); } return out; }

  // ---- 線・柱：写した線のうち、軸に端が触れているものはつないで1本に（ひらいた線のミラーの結合） ----
  function distToAxis(p, s) { const t = rad(s.a); return Math.abs((p[0] - s.c[0]) * -Math.sin(t) + (p[1] - s.c[1]) * Math.cos(t)); }
  function snapToAxis(p, s) { const t = rad(s.a), dx = Math.cos(t), dy = Math.sin(t), u = (p[0] - s.c[0]) * dx + (p[1] - s.c[1]) * dy; return [s.c[0] + dx * u, s.c[1] + dy * u]; }
  function mapPath(p, f) { const q = JSON.parse(JSON.stringify(p)); G.transformPath(q, f); return q; }
  function symPaths(paths, s, tol = Math.max(tolOf(s), 1)) {
    if (!s) return paths;
    if (s.type !== 'mirror') {
      // 回転・万華鏡は写しを並べる
      const out = []; for (const t of transforms(s)) for (const p of paths) { const q = mapPath(p, t.f); if (t.mirrored) G.reversePath(q); out.push(q); } return out;
    }
    const m = reflectFn(s.c, s.a), out = [];
    for (const p0 of paths) {
      if (p0.closed || p0.nodes.length < 2) { out.push(p0, mapPath(p0, m)); continue; }
      const p = JSON.parse(JSON.stringify(p0)), N = p.nodes.length, a = p.nodes[0], z = p.nodes[N - 1];
      const ta = distToAxis([a.x, a.y], s) <= tol, tz = distToAxis([z.x, z.y], s) <= tol;
      if (!ta && !tz) { out.push(p, mapPath(p, m)); continue; }
      // 端を軸にぴったり合わせる（ハンドルも一緒に動かす）
      const snapNode = (n) => { const q = snapToAxis([n.x, n.y], s), dx = q[0] - n.x, dy = q[1] - n.y; n.x += dx; n.y += dy; n.ix += dx; n.iy += dy; n.ox += dx; n.oy += dy; };
      if (ta) snapNode(a); if (tz) snapNode(z);
      if (!tz) G.reversePath(p);   // 軸に触れている端を終点に
      const mp = mapPath(p, m); G.reversePath(mp);   // 写した線を逆向きにして、終点（軸の上）から続ける
      const end = p.nodes[p.nodes.length - 1], st = mp.nodes[0];
      end.ox = st.ox; end.oy = st.oy; end.smooth = Math.abs(end.ix - end.x) + Math.abs(end.iy - end.y) > 0.01;
      const joined = { closed: false, nodes: p.nodes.concat(mp.nodes.slice(1)) };
      // 両端とも軸の上なら閉じる
      if (ta && tz) { const f = joined.nodes[0], l = joined.nodes[joined.nodes.length - 1]; if (G.dist([f.x, f.y], [l.x, l.y]) < 1) { f.ix = l.ix; f.iy = l.iy; joined.nodes.pop(); } joined.closed = true; }
      out.push(joined);
    }
    return out;
  }

  // ---- 帯（マニュアルパンチ）：左右のふちの線を、それぞれ軸でつないで1本の帯にする ----
  // 両方のふちの同じ側の端が軸に触れているときだけ。つなげないときは null（帯ごと写す）
  function symPunch(paths, s) {
    if (!s || s.type !== 'mirror' || !paths || paths.length < 2) return null;
    const [L, R] = paths; if (!L || !R || L.closed || R.closed || L.nodes.length !== R.nodes.length || L.nodes.length < 2) return null;
    const tol = Math.max(tolOf(s), 1), n = L.nodes.length, on = (m) => distToAxis([m.x, m.y], s) <= tol;
    const endOn = on(L.nodes[n - 1]) && on(R.nodes[n - 1]), startOn = on(L.nodes[0]) && on(R.nodes[0]);
    if (endOn === startOn) return null;
    const jl = symPaths([L], s, tol), jr = symPaths([R], s, tol);
    if (jl.length !== 1 || jr.length !== 1 || jl[0].closed || jr[0].closed || jl[0].nodes.length !== jr[0].nodes.length) return null;
    return [jl[0], jr[0]];
  }

  // ---- 縫い目（run の配列）を写す ----
  function symRuns(runs, s) {
    if (!s) return runs; const out = [];
    for (const t of transforms(s)) for (const r of runs) out.push(r.map(t.f));
    return out;
  }
  // 画面に出す、対称の写しのパス（d 文字列）
  ES.sym = { symPunch, tolOf, majorSide, weldRings, domainPieces, copyRings, transforms, reflectFn, rotateFn, domain, clipDomain, crosses, symRings, symPaths, symRuns, unionByEdges, distToAxis, snapToAxis };
})(typeof window !== 'undefined' ? window : globalThis);
