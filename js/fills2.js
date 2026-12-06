// 面の新しい塗り方：メアンダー・クロスステッチ・同心円・ジグザグ・あみ目
// 各関数は (rings, opt, from) → runs。rings は多角形の輪の配列（偶奇規則）、runs は続けて縫う針の位置 [x,y] の配列の配列。
// 単位は 0.1mm（間隔・長さ）と度（角度）。from は直前の針の位置（null 可）で、そこに近い所から縫い始める。
// opt.maxLen（既定 70＝7mm）より長い針は分ける。DOM には触らない（Node でもテストできる）。ES.geom（geom.js）を先に読み込むこと。
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;
  const { dist, lerp } = G;

  // ---- 共通の小道具 ----
  const val = (opt, k, d) => (opt && opt[k] != null && isFinite(opt[k]) ? +opt[k] : d);
  // 種つきの乱数（mulberry32）。同じ seed なら同じ縫い目になる
  function rng(seed) {
    let a = (Math.floor(Math.abs(seed)) * 2654435761 + 1) >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // 速い内外判定（G.inside と同じ偶奇規則）。辺を y の帯ごとに分けておき、点の高さの帯にある辺だけを調べる
  function fastInside(rings) {
    const bb = G.bboxOfRings(rings), E = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) E.push([r[i], r[j]]);
    const N = Math.max(8, Math.min(1024, Math.ceil(E.length / 3))), h = (bb.h || 1) / N, bands = Array.from({ length: N }, () => []);
    for (const e of E) {
      const y0 = Math.min(e[0][1], e[1][1]), y1 = Math.max(e[0][1], e[1][1]);
      for (let k = Math.max(0, Math.floor((y0 - bb.y0) / h)); k <= Math.min(N - 1, Math.floor((y1 - bb.y0) / h)); k++) bands[k].push(e);
    }
    return (pt) => {
      const [x, y] = pt; if (!(x >= bb.x0 && x <= bb.x1 && y >= bb.y0 && y <= bb.y1)) return false;
      let c = false; const list = bands[Math.min(N - 1, Math.floor((y - bb.y0) / h))];
      for (const [a, b] of list) if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
      return c;
    };
  }
  function ctxOf(rings, opt) {
    return { rings, edges: G.edgesOf(rings), isIn: fastInside(rings), infos: rings.map(ringInfo), maxLen: Math.max(5, val(opt, 'maxLen', 70)) };
  }
  const rotPts = (pts, a) => { const c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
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
  // 仕上げ：重なった点を省き、長い針を分け、点が1つしかない run を捨てる
  function finish(runs, maxL) {
    return runs.map((r) => {
      const out = [];
      for (const p of r) if (!out.length || dist(out[out.length - 1], p) > 0.3) out.push([p[0], p[1]]);
      return out.length >= 2 ? splitLong(out, maxL) : null;
    }).filter(Boolean);
  }
  // 外の点 p を、内側の点 anchor に向けて、形の中に入る所まで引き戻す
  function pullIn(p, anchor, isIn) {
    if (isIn(p)) return p;
    let a = anchor, b = p;
    for (let k = 0; k < 14; k++) { const m = lerp(a, b, 0.5); if (isIn(m)) a = m; else b = m; }
    return a;
  }
  // 形の中の点を格子で拾う（重心や向きを求めるのに使う）
  function samplesOf(rings, isIn, n = 80) {
    const bb = G.bboxOfRings(rings), st = Math.max(bb.w, bb.h) / n || 1, out = [];
    for (let y = bb.y0 + st / 2; y < bb.y1; y += st) for (let x = bb.x0 + st / 2; x < bb.x1; x += st) if (isIn([x, y])) out.push([x, y]);
    return out;
  }
  // 形の重心（穴も考える）
  function centerOf(rings, isIn) {
    const s = samplesOf(rings, isIn); if (!s.length) { const bb = G.bboxOfRings(rings); return [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2]; }
    return [s.reduce((a, p) => a + p[0], 0) / s.length, s.reduce((a, p) => a + p[1], 0) / s.length];
  }
  // 形の長い向き（主軸、ラジアン）
  function mainAxis(rings, isIn) {
    const s = samplesOf(rings, isIn, 60); if (s.length < 3) return 0;
    const c = [s.reduce((a, p) => a + p[0], 0) / s.length, s.reduce((a, p) => a + p[1], 0) / s.length];
    let xx = 0, yy = 0, xy = 0; for (const p of s) { const dx = p[0] - c[0], dy = p[1] - c[1]; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
    return 0.5 * Math.atan2(2 * xy, xx - yy);
  }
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

  // ---- 移動（離れた部分どうしを、形の内側を通ってつなぐ）----
  function ringInfo(r) { const cum = [0]; for (let i = 1; i <= r.length; i++) cum.push(cum[i - 1] + dist(r[i - 1], r[i % r.length])); return { r, cum, L: cum[r.length] }; }
  // 輪の上で点に一番近い位置（始点からの長さ）と、その距離
  function ringPos(ri, p) {
    let best = { d: Infinity, s: 0 }; const r = ri.r;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)), d = dist(p, [a[0] + dx * t, a[1] + dy * t]);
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
  // 線分 a→b がまるごと形の内側にあるか（端はふちの上にあることが多いので、少し内側に寄せて調べる）
  function segInside(a, b, ctx) {
    const L = dist(a, b); if (L < 1e-6) return true;
    if (L < 6) return ctx.isIn(lerp(a, b, 0.5));
    const k = Math.min(0.49, 2 / L), a2 = lerp(a, b, k), b2 = lerp(b, a, k);
    const pcs = G.clipPolyline([a2, b2], ctx.rings, ctx.edges);
    return pcs.length === 1 && Math.abs(G.polyLen(pcs[0]) - dist(a2, b2)) < 0.5;
  }
  // a から b への移動。{ pts: 両端を除く途中の点, len: 移動の長さ }。つなげないときは null（糸を切る）
  // まっすぐ形の内側を行ける（hop 以下）ならまっすぐ、だめなら同じ輪（ふち・穴のふち）の上をたどる（walkMax 以下）
  function travel(a, b, ctx, o) {
    const L = dist(a, b), step = Math.min(ctx.maxLen, 30);
    if (L <= 8) return { pts: [], len: L };   // ふちに沿った短い送りはそのまま1針で
    if (L <= o.hop && segInside(a, b, ctx)) return { pts: G.resample([a, b], step, false).slice(1, -1), len: L };
    let best = null;
    for (const ri of ctx.infos) {
      const pa = ringPos(ri, a), pb = ringPos(ri, b);
      if (pa.d > 4 || pb.d > 4) continue;
      const w = walkRing(ri, pa.s, pb.s), len = w.len + pa.d + pb.d;
      if (len > (o.walkMax != null ? o.walkMax : Infinity) || (best && best.len <= len)) continue;
      best = { pts: G.resample([a, ...w.pts, b], step, false).slice(1, -1), len };
    }
    return best;
  }

  // ---- 部分（piece）：ends(cur) が入り口の候補 [{ p: 入る点, make: () => 点列（p から始まる） }] を返す ----
  // 開いた点列。alts＝別の縫い方の候補で、どれも逆向きに縫ってよい
  function openPiece(alts) {
    return { ends: () => { const e = []; for (const a of alts) { e.push({ p: a[0], make: () => a }); e.push({ p: a[a.length - 1], make: () => a.slice().reverse() }); } return e; } };
  }
  // 閉じた輪。今の針に一番近い輪の上の点から入り、ひと回りして、入った点の手前の点で終わる（最後の1針で始点に戻らない）
  function ringPiece(pts) {
    return { ends: (cur) => {
      if (!cur) return [{ p: pts[0], make: () => pts.slice() }];
      let bi = 0, bt = 0, bd = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
        const t = Math.max(0, Math.min(1, ((cur[0] - a[0]) * dx + (cur[1] - a[1]) * dy) / l2)), d = Math.hypot(a[0] + dx * t - cur[0], a[1] + dy * t - cur[1]);
        if (d < bd) { bd = d; bi = i; bt = t; }
      }
      const q = lerp(pts[bi], pts[(bi + 1) % pts.length], bt);
      return [{ p: q, make: () => [q].concat(pts.slice(bi + 1), pts.slice(0, bi + 1)) }];
    } };
  }
  // 部分を、今の針の位置から順につなぐ。次に縫う部分は、近い候補（8つ）の中で移動が一番短いもの（つなげないものは後回し）。
  // o: { hop, walkMax, join(false でつながない), runs(続きに足す run の配列), first: { piece, end }(最初に縫う部分と入口), last(最後に縫う部分) }
  function link(pieces, from, ctx, o) {
    const left = pieces.slice(), runs = o.runs || [];
    let run = runs.length ? runs[runs.length - 1] : null, cur = run ? run[run.length - 1] : from, first = o.first, moved = 0;
    while (left.length) {
      let pick;
      if (first) { pick = { pc: first.piece, e: first.end }; first = null; }
      else {
        const pool = o.last && left.length > 1 ? left.filter((p) => p !== o.last) : left;
        if (!cur) pick = { pc: pool[0], e: pool[0].ends(null)[0] };
        else {
          const cands = [];
          for (const pc of pool) for (const e of pc.ends(cur)) cands.push({ pc, e, d: dist(cur, e.p) });
          cands.sort((x, y) => x.d - y.d);
          for (const c of cands.slice(0, 8)) {
            c.tr = run && o.join !== false ? travel(cur, c.e.p, ctx, o) : null;
            c.cost = c.tr ? c.tr.len : c.d + 1e7;
            if (!pick || c.cost < pick.cost) pick = c;
          }
        }
      }
      left.splice(left.indexOf(pick.pc), 1);
      const pts = pick.e.make();
      const tr = pick.tr !== undefined ? pick.tr : (run && o.join !== false ? travel(cur, pts[0], ctx, o) : null);
      if (tr) { run.push(...tr.pts, ...pts); moved += tr.len; } else { run = pts.slice(); runs.push(run); }
      cur = run[run.length - 1];
    }
    runs.moved = moved;
    return runs;
  }
  // 縫い始めの候補（from に近い入口 8 か所）ごとに link で並べてみて、糸切りが一番少ないもの（同じなら from に近く、移動が短いもの）を選ぶ。
  // post があれば、並べたあとの仕上げ（absorb など）をしてから比べる
  function bestLink(pieces, from, ctx, o, post) {
    if (!pieces.length) return o.runs || [];
    const base = o.runs ? o.runs.length : 0, entries = [];
    const ref = o.runs && o.runs.length ? o.runs[o.runs.length - 1][o.runs[o.runs.length - 1].length - 1] : from;
    for (const pc of pieces) for (const e of pc.ends(ref)) entries.push({ pc, e, d: ref ? dist(ref, e.p) : 0 });
    entries.sort((x, y) => x.d - y.d);
    let best = null;
    for (const en of entries.slice(0, 8)) {
      let runs = link(pieces, from, ctx, Object.assign({}, o, { first: { piece: en.pc, end: en.e }, runs: o.runs ? o.runs.map((r) => r.slice()) : undefined }));
      const moved = runs.moved; if (post) runs = post(runs); runs.moved = moved;
      const score = (runs.length - base) * 1000 + en.d + runs.moved * 0.3;
      if (!best || score < best.score) best = { runs, score };
    }
    return best.runs;
  }
  // 取り残された小さな run を、ほかの run の途中へ「寄り道」として差し込む（行って、縫って、同じ道を戻る）。糸切りを減らす
  // 差し込めるのは、行きと帰りの移動がどちらもつなげて、合計が limit 以下のときだけ
  function absorb(runs, ctx, o, limit) {
    let changed = true;
    while (changed && runs.length > 1) {
      changed = false;
      const order = runs.map((r, i) => i).sort((a, b) => runs[a].length - runs[b].length);
      for (const ri of order) {
        const R = runs[ri]; let best = null;
        for (const rv of [false, true]) {
          const S = rv ? R.slice().reverse() : R, a = S[0], z = S[S.length - 1], cand = [];
          runs.forEach((H, hi) => { if (hi !== ri) H.forEach((q, qi) => cand.push({ hi, qi, d: dist(q, a) + dist(q, z) })); });
          cand.sort((x, y) => x.d - y.d);
          for (const c of cand.slice(0, 10)) {
            if (best && c.d >= best.cost) break;
            const q = runs[c.hi][c.qi], go = travel(q, a, ctx, o); if (!go) continue;
            const back = travel(z, q, ctx, o); if (!back) continue;
            const cost = go.len + back.len;
            if (cost <= limit && (!best || cost < best.cost)) best = { ...c, S, go, back, cost };
          }
        }
        if (!best) continue;
        const H = runs[best.hi], q = H[best.qi];
        runs[best.hi] = H.slice(0, best.qi + 1).concat(best.go.pts, best.S, best.back.pts, [q], H.slice(best.qi + 1));
        runs.splice(ri, 1); changed = true; break;
      }
    }
    return runs;
  }
  // 段（row）ごとの部分を、蛇行でつなげられるまとまり（チェーン）に分ける。
  // rows: 段の順に [{ pts, lo, hi, full }]。lo〜hi は隣の段と重なるかを調べる区間（wrap＝角度なので 2π で一周）。
  // 前の段のまとまりと1対1で重なるときだけ続ける。枝分かれ・合流する所では新しいまとまりにする
  function chainsOf(rows, wrap) {
    const ov = (a, b) => {
      const f = (s) => Math.min(a.hi, b.hi + s) - Math.max(a.lo, b.lo + s) > 1e-9;
      return a.full || b.full || f(0) || (wrap && (f(2 * Math.PI) || f(-2 * Math.PI)));
    };
    const chains = []; let active = [];
    for (const pieces of rows) {
      const next = [];
      for (const pc of pieces) {
        const cand = active.filter((ch) => ov(ch.last, pc));
        const ch = cand.length === 1 && !!cand[0].last.full === !!pc.full && !next.includes(cand[0]) && pieces.filter((q) => ov(cand[0].last, q)).length === 1 ? cand[0] : null;
        if (ch) { ch.pieces.push(pc); ch.last = pc; next.push(ch); }
        else { const nc = { pieces: [pc], last: pc }; chains.push(nc); next.push(nc); }
      }
      active = next;
    }
    return chains;
  }
  // まとまりを蛇行で縫う点列（flip＝最初の段を逆向きから）
  function serp(ch, flip) {
    const out = [];
    ch.pieces.forEach((pc, i) => { out.push(...((i % 2 === 1) !== flip ? pc.pts.slice().reverse() : pc.pts)); });
    return out;
  }
  const chainPiece = (ch) => openPiece([serp(ch, false), serp(ch, true)]);

  // ======== 1. メアンダー（スティップル）========
  // 粗い格子（マス＝2sp）の上に乱数で木（最小全域木）を作り、その周りをなぞる（Spanning Tree Coverage）。
  // 木の周りの線は1本の閉じた線で、自分と交差しない。線どうしの間隔は sp。
  // 各マスの4つの小マスの中心（なぞる点）は、マスの中心へ向けて少し乱数で寄せる（揺らぎ）。ふちに近いマスは、点を中心へ寄せて形の中に収める。
  // 点はそれぞれ自分の対角線の上だけを動き、中心まで行かない（75% まで）ので、なぞった線は交差しないまま。角を丸め（Chaikin 3回）、
  // 最後に全体をなめらかにゆがめて（warpOf）格子っぽさを消す。
  // 格子の向きは、形の長い向きと 0〜75°（15°おき）を試して、入るマスが一番多いものにする（opt.angle で固定もできる）
  const QD = [[-1, -1], [1, -1], [1, 1], [-1, 1]];   // 小マス 0=左上 1=右上 2=右下 3=左下（y は下向き）
  // 辺ごとの [dx, dy, その辺の2点, 隣のマスとの橋（自分の点, 隣の点）]
  const SIDES = [
    [0, -1, [0, 1], [[0, 3], [1, 2]]],
    [1, 0, [1, 2], [[1, 0], [2, 3]]],
    [0, 1, [2, 3], [[2, 1], [3, 0]]],
    [-1, 0, [3, 0], [[3, 2], [0, 1]]],
  ];
  const JIT = 0.15;   // 小マスごとの揺らぎ（中心へ寄せる割合の最大）。大きなうねりは warpOf で付ける
  function meanderCells(rings, sp, isIn) {
    const C = sp * 2, m = Math.min(3, sp * 0.15);
    const inM = (p) => isIn(p) && isIn([p[0] + m, p[1]]) && isIn([p[0] - m, p[1]]) && isIn([p[0], p[1] + m]) && isIn([p[0], p[1] - m]);
    const bb = G.bboxOfRings(rings);
    // 格子の置き方（ずらし）を何通りか試して、入るマスが一番多いものにする
    const build = (ox, oy) => {
      const cells = [];
      const i0 = Math.floor((bb.x0 - ox) / C) - 1, i1 = Math.ceil((bb.x1 - ox) / C) + 1, j0 = Math.floor((bb.y0 - oy) / C) - 1, j1 = Math.ceil((bb.y1 - oy) / C) + 1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = [ox + (i + 0.5) * C, oy + (j + 0.5) * C]; if (!inM(c)) continue;
        // tmin: 小マスの点を中心へ寄せる最小の割合（0＝そのまま、1＝中心）
        const tmin = QD.map(([qx, qy]) => {
          const s = [c[0] + qx * sp / 2, c[1] + qy * sp / 2]; if (inM(s)) return 0;
          let lo = 0, hi = 1; for (let k = 0; k < 10; k++) { const t = (lo + hi) / 2; if (inM(lerp(s, c, t))) hi = t; else lo = t; }
          return hi;
        });
        if (tmin.every((t) => t <= 0.75)) cells.push({ i, j, c, tmin });
      }
      return cells;
    };
    let best = null;
    for (const fy of [0, 0.25, 0.5, 0.75]) for (const fx of [0, 0.25, 0.5, 0.75]) { const cs = build(bb.x0 + fx * C, bb.y0 + fy * C); if (!best || cs.length > best.length) best = cs; }
    return best;
  }
  function meanderLoopsInFrame(rings, sp, rand, cells) {
    const isIn = fastInside(rings);
    // 点の位置を決める（揺らぎ＋ふち対策）。マスの中の4辺の中点が外に出るなら、もっと中心へ寄せる
    const pt = (cl, q, t) => lerp([cl.c[0] + QD[q][0] * sp / 2, cl.c[1] + QD[q][1] * sp / 2], cl.c, t);
    cells = cells.filter((cl) => {
      cl.t = cl.tmin.map((t) => Math.min(0.75, Math.max(t, rand() * JIT)));
      for (let k = 0; k < 6; k++) {
        cl.p = cl.t.map((t, q) => pt(cl, q, t));
        const bad = SIDES.filter((s) => !isIn(lerp(cl.p[s[2][0]], cl.p[s[2][1]], 0.5)));
        if (!bad.length) return true;
        bad.forEach((s) => s[2].forEach((q) => { cl.t[q] = Math.min(0.75, cl.t[q] + 0.15); }));
      }
      return false;
    });
    const idx = new Map(cells.map((cl, n) => [cl.i + ',' + cl.j, n]));
    // 隣どうしのマスをつなぐ候補（橋の線が形の内側にあるときだけ）。重みは乱数
    const cand = [];
    cells.forEach((A, a) => {
      for (const s of SIDES.slice(1, 3)) {   // 右と下だけ見れば全部の組が出る
        const b = idx.get((A.i + s[0]) + ',' + (A.j + s[1])); if (b == null) continue;
        const B = cells[b], ok = s[3].every(([qa, qb]) => [0.25, 0.5, 0.75].every((t) => isIn(lerp(A.p[qa], B.p[qb], t))));
        if (ok && isIn(lerp(A.c, B.c, 0.5))) cand.push({ a, b, w: rand() });
      }
    });
    // 最小全域木（クラスカル法）
    cand.sort((x, y) => x.w - y.w);
    const par = cells.map((_, n) => n), find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const tree = new Set();
    for (const e of cand) { const ra = find(e.a), rb = find(e.b); if (ra === rb) continue; par[ra] = rb; tree.add(e.a + '-' + e.b); tree.add(e.b + '-' + e.a); }
    const groups = new Map(); cells.forEach((_, n) => { const r = find(n); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(n); });
    // 木の周りをなぞる：各小マスの点はちょうど2本の線につながる
    const big = Math.max(0, ...[...groups.values()].map((g) => g.length)), loops = [];
    for (const g of groups.values()) {
      if (g.length < 3 && g.length < big) continue;   // 取り残された1〜2マスの島は縫わない（糸切りが増えるだけなので）
      const nb = new Map(), add = (u, v) => { if (!nb.has(u)) nb.set(u, []); if (!nb.has(v)) nb.set(v, []); nb.get(u).push(v); nb.get(v).push(u); };
      for (const a of g) {
        const A = cells[a];
        SIDES.forEach((s, si) => {
          const b = idx.get((A.i + s[0]) + ',' + (A.j + s[1])), edge = b != null && tree.has(a + '-' + b);
          if (!edge) add(a * 4 + s[2][0], a * 4 + s[2][1]);
          else if (si === 1 || si === 2) for (const [qa, qb] of s[3]) add(a * 4 + qa, b * 4 + qb);
        });
      }
      const v0 = g[0] * 4, loop = []; let v = v0, prev = -1;
      for (let guard = 0; guard < g.length * 4 + 2; guard++) {
        loop.push(cells[v >> 2].p[v & 3]);
        const n = nb.get(v), nx = n[0] === prev ? n[1] : n[0]; prev = v; v = nx;
        if (v === v0) break;
      }
      loops.push(chaikin(loop, 3));
    }
    return loops;
  }
  // メアンダーの輪（閉じた折れ線の配列）。テストやプレビュー用にも使える
  function meanderLoops(rings, opt) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(4, val(opt, 'sp', 20)), isIn = fastInside(rings);
    const angs = opt && opt.angle != null ? [opt.angle * Math.PI / 180] : [mainAxis(rings, isIn)].concat([0, 15, 30, 45, 60, 75].map((d) => d * Math.PI / 180));
    let best = null;
    for (const a of angs) {
      const rr = rings.map((r) => rotPts(r, -a)), cells = meanderCells(rr, sp, fastInside(rr));
      if (!best || cells.length > best.cells.length * 1.02) best = { a, rr, cells };
    }
    const rand = rng(val(opt, 'seed', 1)), loops = meanderLoopsInFrame(best.rr, sp, rand, best.cells), warp = warpOf(sp, rand, rings);
    return loops.map((l) => G.resample(rotPts(l, best.a).concat([rotPts([l[0]], best.a)[0]]), Math.min(sp / 4, val(opt, 'len', 20) / 2), false).slice(0, -1).map(warp));
  }
  // なめらかなゆがみ：波長 6〜9sp の正弦波3つを足した変位 d。ふち（穴のふちも）から D 以内では、ふちまでの距離に比例して弱める。
  // 変位の傾きは「波 0.6 ＋ 弱め方 0.3」で 1 未満なので、ゆがめても点の並びは入れ替わらない（交差しない線は交差しないまま、線の間隔は最小でも 1 割）。
  // 動く量はふちまでの距離の 3 割以下なので、形の外にも出ない
  function warpOf(sp, rand, rings) {
    const n = 3, waves = [];
    for (let i = 0; i < n; i++) {
      const th = rand() * 2 * Math.PI, lam = sp * (6 + rand() * 3), k = 2 * Math.PI / lam;
      waves.push({ kx: Math.cos(th) * k, ky: Math.sin(th) * k, a: 0.6 / (n * k * Math.SQRT2), p1: rand() * 2 * Math.PI, p2: rand() * 2 * Math.PI });
    }
    const dmax = waves.reduce((t, w) => t + w.a * Math.SQRT2, 0), D = dmax / 0.3;
    // ふちの辺を D 角の格子に入れて、近くの辺だけでふちまでの距離を測る（D 以上なら D）
    const grid = new Map(), key = (i, j) => i + ',' + j;
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      for (let x = Math.floor(Math.min(a[0], b[0]) / D); x <= Math.floor(Math.max(a[0], b[0]) / D); x++)
        for (let y = Math.floor(Math.min(a[1], b[1]) / D); y <= Math.floor(Math.max(a[1], b[1]) / D); y++) { const k = key(x, y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([a, b]); }
    }
    const edgeDist = (p) => {
      let d = D; const i = Math.floor(p[0] / D), j = Math.floor(p[1] / D);
      for (let x = i - 1; x <= i + 1; x++) for (let y = j - 1; y <= j + 1; y++) for (const [a, b] of grid.get(key(x, y)) || []) {
        const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
        d = Math.min(d, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]));
      }
      return d;
    };
    return (p) => {
      const f = edgeDist(p) / D; if (f <= 0) return p;
      let dx = 0, dy = 0; for (const w of waves) { const s = w.kx * p[0] + w.ky * p[1]; dx += w.a * Math.sin(s + w.p1); dy += w.a * Math.sin(s + w.p2); }
      return [p[0] + dx * f, p[1] + dy * f];
    };
  }
  // 細かい折れ線を針に変える：針は len 以下で、間の点が針の線から tol 以上ずれないようにする（直線では長く、カーブでは細かく）
  function fitStitches(pts, len, tol) {
    const out = [pts[0]]; let s = 0;
    for (let i = 2; i < pts.length; i++) {
      const a = pts[s], b = pts[i], L = dist(a, b);
      let ok = L <= len;
      for (let k = s + 1; ok && k < i; k++) {
        const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((pts[k][0] - a[0]) * dx + (pts[k][1] - a[1]) * dy) / l2));
        if (Math.hypot(a[0] + dx * t - pts[k][0], a[1] + dy * t - pts[k][1]) > tol) ok = false;
      }
      if (!ok) { out.push(pts[i - 1]); s = i - 1; }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  // 閉じた折れ線の角を丸める（Chaikin。辺の 1/4 と 3/4 の点で角を落とす）
  function chaikin(pts, it) {
    for (let k = 0; k < it; k++) {
      const out = [];
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; out.push(lerp(p, q, 0.25), lerp(p, q, 0.75)); }
      pts = out;
    }
    return pts;
  }
  function meander(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const len = Math.max(4, val(opt, 'len', 20)), ctx = ctxOf(rings, opt);
    // 輪は好きな所から縫い始められる。島が複数あるときは、近い順に別の run にする（移動の線で交差させない）
    const loops = meanderLoops(rings, opt).map((l) => ringPiece(fitStitches(l.concat([l[0]]), Math.min(len, ctx.maxLen), 1.2).slice(0, -1)));
    return finish(link(loops, from, ctx, { join: false }), ctx.maxLen);
  }

  // ======== 2. クロスステッチ ========
  // マス（size 角、opt.origin（既定 [0,0]）にそろえた格子）の中心が内側、または半分以上が内側なら X を縫う。
  // 外に出る角は内側へ引き戻す（ふちのマスは 3/4 クロスのような形になる）。
  // 1行（続いたマスの並び）を、行きは「＼／＼／…」のジグザグで、端で縦に1針つないで、帰りは残りの対角線で戻る。
  // どのマスも2本の対角線を1回ずつ縫い（往復しない）、マスのふちを縫う針は行の端の1本だけ。左上から入ると左下で終わるので、次の行（下）へそのまま進める。
  function crossRow(cs) {
    const n = cs.length, out = [], add = (p) => { if (!out.length || dist(out[out.length - 1], p) > 0.3) out.push(p); };
    // マス i の角：line 0＝上・1＝下、x＝i（左）か i+1（右）
    const P = (line, x, i) => cs[i][line === 0 ? (x === i ? 0 : 1) : (x === i ? 3 : 2)];
    for (let i = 0; i < n; i++) { const la = i % 2; add(P(la, i, i)); add(P(1 - la, i + 1, i)); }
    const Ln = n % 2; add(P(Ln, n, n - 1)); add(P(1 - Ln, n, n - 1));
    for (let i = n - 1; i >= 0; i--) { add(P(1 - (i + 1) % 2, i + 1, i)); add(P(1 - i % 2, i, i)); }
    return out;
  }
  function cross(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const s = Math.max(5, val(opt, 'size', 25)), ctx = ctxOf(rings, opt), isIn = ctx.isIn, org = (opt && opt.origin) || [0, 0];
    const bb = G.bboxOfRings(rings), i0 = Math.floor((bb.x0 - org[0]) / s), i1 = Math.ceil((bb.x1 - org[0]) / s), j0 = Math.floor((bb.y0 - org[1]) / s), j1 = Math.ceil((bb.y1 - org[1]) / s);
    const rows = [];
    for (let j = j0; j < j1; j++) {
      let row = [], start = 0;
      const segs = [];
      const flush = () => {
        if (!row.length) return;
        const mir = row.slice().reverse().map((c) => [c[1], c[0], c[3], c[2]]);   // 右から縫う場合（左右を入れ替える）
        segs.push({ L: crossRow(row), R: crossRow(mir), lo: start, hi: start + row.length }); row = [];
      };
      for (let i = i0; i < i1; i++) {
        if (!row.length) start = i;
        const x0 = org[0] + i * s, y0 = org[1] + j * s, ctr = [x0 + s / 2, y0 + s / 2], ins = [];
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const p = [x0 + (a + 0.5) * s / 4, y0 + (b + 0.5) * s / 4]; if (isIn(p)) ins.push(p); }
        const cIn = isIn(ctr);
        if (!cIn && ins.length < 8) { flush(); continue; }
        let anc = ctr;
        if (!cIn) { const mx = ins.reduce((q, p) => [q[0] + p[0] / ins.length, q[1] + p[1] / ins.length], [0, 0]); anc = isIn(mx) ? mx : ins[0]; }
        row.push([[x0, y0], [x0 + s, y0], [x0 + s, y0 + s], [x0, y0 + s]].map((p) => pullIn(p, anc, isIn)));
      }
      flush();
      if (segs.length) rows.push(segs);
    }
    // 上下に1対1でつながる行の並び（チェーン）ごとに、上から順に縫う。各行は左右どちらから入るかを、前の行の終わりに近いほうで選ぶ
    const chainPts = (ch, startR) => {
      const out = [];
      ch.pieces.forEach((sg, k) => {
        const end = out[out.length - 1];
        const useR = k === 0 ? startR : dist(end, sg.R[0]) < dist(end, sg.L[0]);
        out.push(...(useR ? sg.R : sg.L));
      });
      return out;
    };
    const pieces = chainsOf(rows, false).map((ch) => openPiece([chainPts(ch, false), chainPts(ch, true)]));
    // 部分どうしの移動は、マス3つ分までのまっすぐな線だけ（ふちの上は縫わない）
    return finish(bestLink(pieces, from, ctx, { hop: s * 3, walkMax: 0 }), ctx.maxLen);
  }

  // ======== 3. 同心円 ========
  // 中心から sp おきの円を形で切った円弧を、段のまとまり（チェーン）にして蛇行で縫う。形で切られない円が続く所は、らせん状に1周ずつ外へ（内へ）進む。
  // 縫う順は「一番内側から外へ」で組み立て、from が外側に近ければ全体を逆にして「外から内へ」にする（枝分かれした形でも糸切りが増えにくい）
  function circleArcs(rings, c, r, isIn) {
    const ang = [];
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dy = b[1] - a[1], fx = a[0] - c[0], fy = a[1] - c[1];
      const A = dx * dx + dy * dy; if (A < 1e-12) continue;
      const B = 2 * (fx * dx + fy * dy), Cc = fx * fx + fy * fy - r * r, disc = B * B - 4 * A * Cc; if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) if (t >= 0 && t < 1) { let th = Math.atan2(fy + dy * t, fx + dx * t); if (th < 0) th += 2 * Math.PI; ang.push(th); }
    }
    const at = (th) => [c[0] + Math.cos(th) * r, c[1] + Math.sin(th) * r];
    if (!ang.length) return isIn(at(0)) ? [{ a0: 0, a1: 2 * Math.PI, full: true }] : [];
    ang.sort((x, y) => x - y);
    const arcs = [];
    for (let i = 0; i < ang.length; i++) {
      const a0 = ang[i], a1 = i + 1 < ang.length ? ang[i + 1] : ang[0] + 2 * Math.PI;
      if (a1 - a0 < 1e-7) continue;
      if (isIn(at((a0 + a1) / 2))) arcs.push({ a0, a1 });
    }
    return arcs;
  }
  // opt.spAt(r, Rmax)：中心からの距離 r（0.1mm）での円の間隔（0.1mm）を返す関数。あれば円の間隔を場所で変える（密度のグラデーション）。
  // Rmax は中心から形の一番遠い点までの距離。間隔は 0.2mm（2）未満にしない
  // 島（つながった形）に分ける。1つの島＝[外側の輪, その中の穴…]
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
  // 島が2つ以上あるときは、島ごとに縫う（円の中心と間隔は形全体で共通）。島から島へは糸を切る（別の run）。
  // 1つの形のまま縫うと、島と島の間で円が途切れた所を段のまとまりが飛び越えて、布の上に長い糸が渡るため
  function concentricCircles(rings, opt, from) {
    if (!rings || !rings.length) return [];
    if (!(opt && opt._one)) {
      const isl = islandsOf(rings);
      if (isl.length > 1) {
        const c = opt && Array.isArray(opt.center) ? opt.center : centerOf(rings, fastInside(rings));
        let Rmax = 0; for (const r of rings) for (const p of r) Rmax = Math.max(Rmax, dist(p, c));
        const o2 = Object.assign({}, opt, { center: c, _one: true, _Rmax: Rmax }), left = isl.slice(), runs = []; let cur = from;
        while (left.length) {
          let bi = 0, bd = Infinity;
          if (cur) left.forEach((x, i) => { for (const r of x) for (const p of r) { const d = dist(cur, p); if (d < bd) { bd = d; bi = i; } } });
          const got = concentricCircles(left.splice(bi, 1)[0], o2, cur);
          if (got.length) { runs.push(...got); const lr = got[got.length - 1]; cur = lr[lr.length - 1]; }
        }
        return runs;
      }
    }
    const sp = Math.max(1.5, val(opt, 'sp', 4)), len = Math.max(4, val(opt, 'len', 25)), ctx = ctxOf(rings, opt), isIn = ctx.isIn;
    const c = opt && Array.isArray(opt.center) ? opt.center : centerOf(rings, isIn);
    let Rmax = 0; for (const r of rings) for (const p of r) Rmax = Math.max(Rmax, dist(p, c));
    // 島ごとに縫うときも、間隔のグラデーションは形全体の一番遠い点で決める
    const RG = opt && opt._Rmax ? opt._Rmax : Rmax;
    const spAt = opt && typeof opt.spAt === 'function' ? (r) => Math.max(2, +opt.spAt(r, RG) || sp) : null;
    // 針目：len 以下で、弦が円から（その場所の間隔）/2 以上ずれない長さ（中心近くの小さい円が角ばらないように）
    const stepOf = spAt ? (r) => Math.min(len, Math.max(3, Math.sqrt(4 * r * spAt(r)))) : (r) => Math.min(len, Math.max(3, Math.sqrt(4 * r * sp)));
    const arcPts = (r, a0, a1) => { const n = Math.max(1, Math.ceil(r * (a1 - a0) / stepOf(r))), pts = []; for (let k = 0; k <= n; k++) { const th = a0 + (a1 - a0) * k / n; pts.push([c[0] + Math.cos(th) * r, c[1] + Math.sin(th) * r]); } return pts; };
    // 円の半径の並び。グラデーションのときは、今の円と次の円の真ん中の間隔で次へ進む（間隔がなめらかに変わる）
    const radii = [];
    // 島ごとのときは、中心から島までの円を飛ばす（半径の並びは形全体と同じ）
    let rMin = 0; if (opt && opt._one) { rMin = Infinity; for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12, t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2)); rMin = Math.min(rMin, Math.hypot(c[0] - a[0] - dx * t, c[1] - a[1] - dy * t)); } if (isIn(c)) rMin = 0; }
    if (!spAt) for (let r = sp / 2; r <= Rmax + sp; r += sp) { if (r >= rMin - sp) radii.push(r); }
    else for (let r = spAt(0) / 2, n = 0; r <= Rmax + spAt(r) && n < 20000; n++) { radii.push(r); const h = spAt(r); r += spAt(r + h / 2); }
    const rows = [];
    for (const r of radii) {
      const row = [];
      for (const arc of circleArcs(rings, c, r, isIn)) {
        if (arc.full) row.push({ r, full: true, lo: 0, hi: 2 * Math.PI });
        else if (r * (arc.a1 - arc.a0) >= 1) row.push({ r, lo: arc.a0, hi: arc.a1, pts: arcPts(r, arc.a0, arc.a1) });
      }
      if (row.length) rows.push(row);
    }
    // 形で切られない円の続き：角度 th から入って1周ずつ進み、次の円へは最後の1針で斜めに移る（継ぎ目が目立たない）
    const spiral = (rs, th) => {
      const out = [];
      rs.forEach((r, k) => { const pts = arcPts(r, th, th + 2 * Math.PI); out.push(...(k === rs.length - 1 ? pts : pts.slice(0, -1))); });
      return out;
    };
    const spiralPiece = (ch) => {
      const rs = ch.pieces.map((p) => p.r), at = (r, th) => [c[0] + Math.cos(th) * r, c[1] + Math.sin(th) * r];
      const piece = { rs, ends: (cur) => {
        const th = cur ? Math.atan2(cur[1] - c[1], cur[0] - c[0]) : piece.th0 || 0, out = [];
        const r0 = rs[0], r1 = rs[rs.length - 1];
        out.push({ p: at(r0, th), make: () => spiral(rs, th) });
        out.push({ p: at(r1, th), make: () => spiral(rs.slice().reverse(), th) });
        return out;
      } };
      return piece;
    };
    const chains = chainsOf(rows, true), pieces = chains.map((ch) => (ch.pieces[0].full ? spiralPiece(ch) : chainPiece(ch)));
    if (!pieces.length) return [];
    // 最初＝一番内側のまとまり。らせんなら、外の端が次のまとまりに近い向きから入る
    const p0 = pieces[0];
    if (p0.rs) {
      const rOut = p0.rs[p0.rs.length - 1]; let bd = Infinity;
      p0.th0 = from ? Math.atan2(from[1] - c[1], from[0] - c[0]) : 0;
      for (const pc of pieces.slice(1)) for (const e of pc.ends(null)) { const d = Math.abs(dist(e.p, c) - rOut); if (d < bd) { bd = d; p0.th0 = Math.atan2(e.p[1] - c[1], e.p[0] - c[0]); } }
    }
    // from に一番近いまとまりは最後に回す（逆にしたとき、そこから縫い始められるように）
    let last = null;
    if (from && pieces.length > 1) { let bd = Infinity; for (const pc of pieces.slice(1)) for (const e of pc.ends(null)) { const d = dist(e.p, from); if (d < bd) { bd = d; last = pc; } } }
    const o = { hop: Math.max(len * 2, sp * 6), first: { piece: p0, end: p0.ends(null)[0] }, last };
    let runs = link(pieces, null, ctx, o);
    if (from) {
      const a = runs[0][0], z = runs[runs.length - 1][runs[runs.length - 1].length - 1];
      if (dist(from, z) < dist(from, a)) runs = runs.reverse().map((r) => r.slice().reverse());
    }
    return finish(absorb(runs, ctx, o, 800), ctx.maxLen);
  }

  // ======== 4. ジグザグの塗り ========
  // 角度 angle の向きに、波長 wave・高さ amp の三角波の段を並べる。段はどれも同じ波を平行にずらしたものなので交差しない。
  // 段の送りは、糸と直角に測った間隔が sp になるように広げる（波の傾きのぶん）。針は波の山と谷に必ず落とす（弦で角を切ると隣の段に触れるため）
  function zigzagRows(rings, opt) {
    const sp = Math.max(1.5, val(opt, 'sp', 4)), amp = Math.max(0, val(opt, 'amp', 15)), wave = Math.max(4, val(opt, 'wave', 60)), a = val(opt, 'angle', 0) * Math.PI / 180;
    const bb = G.bboxOfRings(rings), c = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], R = Math.hypot(bb.w, bb.h) / 2 + amp + wave;
    const du = [Math.cos(a), Math.sin(a)], dv = [-Math.sin(a), Math.cos(a)], half = wave / 2, slope = amp > 0 ? 2 * amp / half : 0;
    const step = sp * Math.sqrt(1 + slope * slope), edges = G.edgesOf(rings), rows = [];
    const k0 = Math.floor(-R / half), k1 = Math.ceil(R / half);
    for (let v = -R; v <= R; v += step) {
      const line = [];
      for (let k = k0; k <= k1; k++) { const u = k * half, w = v + (amp > 0 ? (k % 2 ? amp : -amp) : 0); line.push([c[0] + du[0] * u + dv[0] * w, c[1] + du[1] * u + dv[1] * w]); }
      const pcs = G.clipPolyline(line, rings, edges);
      if (pcs.length) rows.push(pcs.map((pc) => { const us = pc.map((p) => p[0] * du[0] + p[1] * du[1]); return Object.assign(pc, { lo: Math.min(...us), hi: Math.max(...us) }); }));
    }
    return rows;
  }
  function zigzagFill(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(1.5, val(opt, 'sp', 4)), len = Math.max(4, val(opt, 'len', 30)), ctx = ctxOf(rings, opt);
    const rows = zigzagRows(rings, opt).map((row) => row.map((pc) => {
      // 折れ線の各辺を len 以下の等しい長さに分ける（山・谷の点はそのまま残る）
      const pts = [pc[0]];
      for (let i = 1; i < pc.length; i++) { const L = dist(pc[i - 1], pc[i]), n = Math.max(1, Math.ceil(L / len)); for (let k = 1; k <= n; k++) pts.push(lerp(pc[i - 1], pc[i], k / n)); }
      return { pts, lo: pc.lo, hi: pc.hi };
    }));
    const o = { hop: Math.max(len * 2, sp * 6) };
    return finish(bestLink(chainsOf(rows, false).map(chainPiece), from, ctx, o, (r) => absorb(r, ctx, o, 800)), ctx.maxLen);
  }

  // ======== 5. あみ目（2方向のタタミを重ねた軽い塗り）========
  // angle と angle+90° の2回、間隔 sp のまっすぐな段で縫う。針の位置は段ごとに len/3 ずつずらす
  function hatchRows(rings, edges, ang, sp, len) {
    const bb = G.bboxOfRings(rings), c = [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], R = Math.hypot(bb.w, bb.h) / 2 + 10;
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, rows = [];
    let r = 0;
    for (let s = -R; s <= R; s += sp, r++) {
      const o = [c[0] + nx * s, c[1] + ny * s], line = [[o[0] - dx * R, o[1] - dy * R], [o[0] + dx * R, o[1] + dy * R]], row = [];
      for (const pc of G.clipPolyline(line, rings, edges)) {
        const L = G.polyLen(pc), u0 = pc.u0 || 0, off = (r % 3) * len / 3, pos = [0];
        for (let t = Math.ceil((u0 + off) / len) * len - (u0 + off); t < L - 2; t += len) if (t > 2) pos.push(t);
        pos.push(L); row.push({ pts: pointsAt(pc, pos), lo: u0, hi: u0 + L });
      }
      if (row.length) rows.push(row);
    }
    return rows;
  }
  function crossHatch(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(1.5, val(opt, 'sp', 15)), len = Math.max(4, val(opt, 'len', 30)), a = val(opt, 'angle', 45) * Math.PI / 180, ctx = ctxOf(rings, opt);
    const o = { hop: Math.max(len * 2, sp * 4) };
    let A = chainsOf(hatchRows(rings, ctx.edges, a, sp, len), false).map(chainPiece), B = chainsOf(hatchRows(rings, ctx.edges, a + Math.PI / 2, sp, len), false).map(chainPiece);
    // 入口が from に近いほうの向きから縫う
    if (from) { const near = (ps) => Math.min(...ps.map((p) => Math.min(...p.ends(from).map((e) => dist(e.p, from))))); if (near(B) < near(A)) [A, B] = [B, A]; }
    o.runs = bestLink(A, from, ctx, o);   // 2回目は1回目の続きから
    return finish(bestLink(B, from, ctx, o, (r) => absorb(r, ctx, o, 800)), ctx.maxLen);
  }

  ES.fills2 = { meander, cross, concentricCircles, zigzagFill, crossHatch, zigzagRows, meanderLoops, fastInside, chainsOf, centerOf, pullIn };
})(typeof window !== 'undefined' ? window : globalThis);
