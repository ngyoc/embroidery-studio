// 面の塗り方（その3）：ステム・ロング＆ショート・プログラムフィル（織り柄）・フィッシュボーン・フレイム（バルジェロ）・かご編み
// 各関数は (rings, opt, from) → runs（fills2.js と同じ形）。rings は多角形の輪の配列（偶奇規則、穴あり）、
// runs は続けて縫う針の位置 [x,y] の配列の配列。単位は 0.1mm（間隔・長さ）と度（角度）。from は直前の針の位置（null 可）。
// opt.maxLen（既定 70＝7mm）より長い針は分ける。DOM には触らない（Node でもテストできる）。
// 先に ES.geom（geom.js）と ES.fills2（fills2.js）を読み込むこと。
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom, F2 = ES.fills2;
  const { dist, lerp } = G;
  const DEG = Math.PI / 180;

  // ---- 共通の小道具 ----
  const val = (opt, k, d) => (opt && opt[k] != null && isFinite(opt[k]) ? +opt[k] : d);
  const add = (a, v, k = 1) => [a[0] + v[0] * k, a[1] + v[1] * k];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const mod = (a, n) => ((a % n) + n) % n;
  // 種と整数2つで決まる乱数（0〜1）。呼ぶ順番に左右されないので、同じ opt なら必ず同じ結果になる
  function hash01(seed, a, b) {
    let h = (Math.imul(Math.floor(seed) | 0, 0x9E3779B1) ^ Math.imul(a | 0, 0x85EBCA77) ^ Math.imul(b | 0, 0xC2B2AE3D)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7FEB352D); h = Math.imul(h ^ (h >>> 15), 0x846CA68B); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function ringInfo(r) { const cum = [0]; for (let i = 1; i <= r.length; i++) cum.push(cum[i - 1] + dist(r[i - 1], r[i % r.length])); return { r, cum, L: cum[r.length] }; }
  function ctxOf(rings, opt) {
    return { rings, edges: G.edgesOf(rings), isIn: F2.fastInside(rings), bb: G.bboxOfRings(rings), infos: rings.map(ringInfo), maxLen: Math.max(5, val(opt, 'maxLen', 70)) };
  }
  // 点が形の中か、ふちから 0.2mm 以内か（ふちの上の点を外と数えないため）
  const NEAR = 2;
  function nearIn(p, X) {
    const f = X.isIn;
    return f(p) || f([p[0] + NEAR, p[1]]) || f([p[0] - NEAR, p[1]]) || f([p[0], p[1] + NEAR]) || f([p[0], p[1] - NEAR]);
  }
  // 線分 a→b が形の外を通らないか（0.2mm おきに調べる）
  function segOk(a, b, X) {
    const n = Math.max(2, Math.ceil(dist(a, b) / 2));
    for (let k = 1; k < n; k++) if (!nearIn(lerp(a, b, k / n), X)) return false;
    return true;
  }
  // 折れ線の上を長さで歩く道具。at(s) → { p: 点, t: その場所の向き（単位ベクトル）}
  function walker(P) {
    const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + dist(P[i - 1], P[i]));
    const L = cum[cum.length - 1];
    const at = (s) => {
      s = Math.max(0, Math.min(L, s));
      let lo = 1, hi = P.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
      const a = P[lo - 1], b = P[lo], seg = cum[lo] - cum[lo - 1] || 1e-9;
      return { p: lerp(a, b, (s - cum[lo - 1]) / seg), t: unit(sub(b, a)) };
    };
    return { L, at };
  }

  // ---- 移動（形の内側だけを通ってつなぐ）----
  // 輪の上で点に一番近い位置：{ d: 距離, i: 辺の番号, q: 輪の上の点, s: 輪の始点からの長さ }
  function ringPos(ri, p) {
    const r = ri.r; let best = { d: Infinity, i: 0, q: r[0], s: 0 };
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)), q = [a[0] + dx * t, a[1] + dy * t], d = dist(p, q);
      if (d < best.d) best = { d, i, q, s: ri.cum[i] + Math.sqrt(l2) * t };
    }
    return best;
  }
  // 輪の上を pa から pb まで短いほうの向きにたどる点列（輪の頂点を全部通るので、へこんだ角でも外に出ない）
  function walkPts(ri, pa, pb) {
    const r = ri.r, n = r.length, L = ri.L, fwd = mod(pb.s - pa.s, L), pts = [pa.q];
    if (fwd <= L - fwd) { let k = mod(pb.i - pa.i, n); if (k === 0 && pb.s < pa.s) k = n; for (let i = (pa.i + 1) % n; k > 0; k--, i = (i + 1) % n) pts.push(r[i]); }
    else { let k = mod(pa.i - pb.i, n); if (k === 0 && pb.s > pa.s) k = n; for (let i = pa.i; k > 0; k--, i = mod(i - 1, n)) pts.push(r[i]); }
    pts.push(pb.q);
    return { pts, len: Math.min(fwd, L - fwd) };
  }
  // a から b への移動。{ pts: 両端を除く途中の点, len: 移動の長さ }。つなげないときは null（糸を切る）
  // まっすぐ形の内側を行ける（hop 以下）ならまっすぐ。だめなら、どれかの輪（ふち・穴のふち）までまっすぐ行き、輪の上をたどって b へ。
  // それもだめなら、輪の頂点を1つ経由する
  function trav(a, b, X, hop) {
    const L = dist(a, b), step = Math.min(X.maxLen, 30);
    if ((L <= 6 || L <= hop) && segOk(a, b, X)) return { pts: L > step ? G.resample([a, b], step, false).slice(1, -1) : [], len: L };
    let best = null;
    for (const ri of X.infos) {
      const pa = ringPos(ri, a), pb = ringPos(ri, b);
      if (best && pa.d + pb.d >= best.len) continue;
      if (pa.d > 4 && (pa.d > hop || !segOk(a, pa.q, X))) continue;
      if (pb.d > 4 && (pb.d > hop || !segOk(pb.q, b, X))) continue;
      const w = walkPts(ri, pa, pb), len = w.len + pa.d + pb.d;
      if (!best || len < best.len) best = { path: [a, ...w.pts, b], len };
    }
    // 輪をたどれないとき（両端がふちから遠い・別々の輪の近く）は、輪の頂点を1つ経由する折れ線（a → 頂点 → b）を試す
    // 縫った面の上を長く横切る線は目立つので、長さを 2 倍に見積もる（ふちをたどれるなら、そちらを選びやすくする）
    if (!best || best.len > L * 3) {
      const cand = [];
      for (const ri of X.infos) for (const v of ri.r) { const c = (dist(a, v) + dist(v, b)) * 2; if (!best || c < best.len) cand.push({ v, c }); }
      cand.sort((x, y) => x.c - y.c);
      for (const { v, c } of cand.slice(0, 40)) if (segOk(a, v, X) && segOk(v, b, X)) { best = { path: [a, v, b], len: c }; break; }
    }
    if (!best) return null;
    return { pts: G.resample(best.path, step, true).slice(1, -1), len: best.len };
  }

  // ---- 部分（piece）：ends(cur) が入り口の候補 [{ p: 入る点, make: () => 点列（p から始まる）}] を返す ----
  // 開いた点列。alts＝別の縫い方の候補で、どれも逆向きに縫ってよい
  function openPiece(alts) {
    return { ends: () => { const e = []; for (const a of alts) { e.push({ p: a[0], make: () => a }); e.push({ p: a[a.length - 1], make: () => a.slice().reverse() }); } return e; } };
  }
  // 部分を、今の針の位置から順につなぐ（近い候補 8 つの中で移動が一番短いもの。つなげないものは糸を切って別の run に）
  function link(pieces, from, X, o) {
    const left = pieces.slice(), runs = [];
    let run = null, cur = from, first = o.first, moved = 0;
    while (left.length) {
      let pick = null;
      if (first) { pick = { pc: first.piece, e: first.end }; first = null; }
      else if (!cur) pick = { pc: left[0], e: left[0].ends(null)[0] };
      else {
        const cands = [];
        for (const pc of left) for (const e of pc.ends(cur)) cands.push({ pc, e, d: dist(cur, e.p) });
        cands.sort((x, y) => x.d - y.d);
        const top = cands.slice(0, 8);
        for (let k = 0; k < top.length; k++) {
          const c = top[k];
          if (pick && pick.cost <= c.d) break;   // これより先は、まっすぐでも今の候補より長い
          c.tr = run ? trav(cur, c.e.p, X, o.hop) : null;
          c.cost = c.tr ? c.tr.len : c.d + 1e7;
          if (!pick || c.cost < pick.cost) pick = c;
        }
      }
      left.splice(left.indexOf(pick.pc), 1);
      const pts = pick.e.make();
      const tr = pick.tr !== undefined ? pick.tr : (run ? trav(cur, pts[0], X, o.hop) : null);
      if (tr) { run.push(...tr.pts, ...pts); moved += tr.len; } else { run = pts.slice(); runs.push(run); }
      cur = run[run.length - 1];
    }
    runs.moved = moved;
    return runs;
  }
  // 縫い始めの候補（from に近い入口 6 か所）ごとに並べてみて、糸切りが一番少ないもの（同じなら from に近く、移動が短いもの）を選ぶ
  function bestLink(pieces, from, X, o, post) {
    if (!pieces.length) return [];
    const entries = [];
    for (const pc of pieces) for (const e of pc.ends(from)) entries.push({ pc, e, d: from ? dist(from, e.p) : 0 });
    entries.sort((x, y) => x.d - y.d);
    let best = null;
    for (const en of entries.slice(0, from ? 6 : 1)) {
      let runs = link(pieces, from, X, Object.assign({}, o, { first: { piece: en.pc, end: en.e } }));
      const moved = runs.moved; if (post) runs = post(runs);
      const score = runs.length * 1000 + en.d + moved * 0.3;
      if (!best || score < best.score) best = { runs, score };
    }
    return best.runs;
  }
  // 取り残された run を、ほかの run の途中へ「寄り道」として差し込む（行って、縫って、同じ道を戻る）。糸切りを減らす
  function absorb(runs, X, o, limit) {
    let changed = true;
    while (changed && runs.length > 1) {
      changed = false;
      const order = runs.map((r, i) => i).sort((a, b) => runs[a].length - runs[b].length);
      for (const ri of order) {
        const R = runs[ri]; let best = null;
        for (const rv of [false, true]) {
          const S = rv ? R.slice().reverse() : R, a = S[0], z = S[S.length - 1], cand = [];
          runs.forEach((H, hi) => { if (hi !== ri) for (let qi = 0; qi < H.length; qi++) cand.push({ hi, qi, d: dist(H[qi], a) + dist(H[qi], z) }); });
          cand.sort((x, y) => x.d - y.d);
          for (const c of cand.slice(0, 10)) {
            if (best && c.d >= best.cost) break;
            const q = runs[c.hi][c.qi], go = trav(q, a, X, o.hop); if (!go) continue;
            const back = trav(z, q, X, o.hop); if (!back) continue;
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
  // 最後の点検：形の外を通る針を見つけたら、輪の上をたどる移動に置きかえる（できなければ糸を切る）
  function repair(runs, X) {
    const out = [];
    for (const r of runs) {
      let cur = [r[0]];
      for (let i = 1; i < r.length; i++) {
        const a = cur[cur.length - 1], b = r[i];
        if (dist(a, b) < 0.3 || segOk(a, b, X)) { cur.push(b); continue; }
        const t = trav(a, b, X, 0);
        if (t) cur.push(...t.pts, b); else { out.push(cur); cur = [b]; }
      }
      out.push(cur);
    }
    return out.filter((r) => r.length >= 2);
  }
  // 仕上げ：重なった点（0.3 以下）を省き、長い針を分ける。seed があれば、分ける位置を針ごとにずらす（分け目が一直線にそろわないように）
  function finish(runs, maxL, seed) {
    let idx = 0;
    return runs.map((r) => {
      const o = [];
      for (const p of r) if (!o.length || dist(o[o.length - 1], p) > 0.3) o.push([p[0], p[1]]);
      if (o.length < 2) return null;
      const out = [o[0]];
      for (let i = 1; i < o.length; i++) {
        const a = o[i - 1], b = o[i], L = dist(a, b);
        if (L > maxL) {
          if (seed == null) { const n = Math.ceil(L / maxL); for (let k = 1; k < n; k++) out.push(lerp(a, b, k / n)); }
          else {
            const n = Math.ceil(L / (maxL * 0.85)), base = L / n, room = Math.min(maxL - base, base * 0.35), dl = (hash01(seed, idx++, 7) * 2 - 1) * room;
            for (let k = 1; k < n; k++) out.push(lerp(a, b, (k * base + dl) / L));
          }
        }
        out.push(b);
      }
      return out;
    }).filter(Boolean);
  }
  // つなぎ・点検・仕上げをまとめて
  function assemble(pieces, from, X, o, seed) {
    const runs = bestLink(pieces, from, X, o, (r) => absorb(r, X, o, 800));
    return finish(repair(runs, X), X.maxLen, seed);
  }

  // ---- 平行な行 ----
  // 向き ang の座標：u＝行にそった向き、v＝行と直角の向き。P(u, v) で元の座標へ
  function frame(ang) {
    const d = [Math.cos(ang), Math.sin(ang)], n = [-d[1], d[0]];
    return { d, n, P: (u, v) => [d[0] * u + n[0] * v, d[1] * u + n[1] * v], U: (p) => dot(p, d), V: (p) => dot(p, n) };
  }
  // v＝(m＋phase)×h の行を形で切る。行の位置は枠の原点にそろう（ほかのブロックと行がそろう）。
  // 戻り値 rows[k] = { m, v, segs: [{ ua, ub }] }（形が無い行も空のまま入れる。段のまとまりを切るのに使う）
  function lineRows(X, fr, h, phase) {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const r of X.rings) for (const p of r) { const u = fr.U(p), v = fr.V(p); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const rows = [];
    for (let m = Math.ceil(v0 / h - phase); (m + phase) * h <= v1; m++) {
      const v = (m + phase) * h, segs = [];
      for (const pc of G.clipPolyline([fr.P(u0 - 5, v), fr.P(u1 + 5, v)], X.rings, X.edges)) {
        const a = fr.U(pc[0]), b = fr.U(pc[pc.length - 1]);
        if (Math.abs(b - a) > 1) segs.push({ ua: Math.min(a, b), ub: Math.max(a, b) });
      }
      rows.push({ m, v, segs });
    }
    return { rows, u0, u1 };
  }
  // ふちの上の点を、行にそって少しだけ内側へ（0.05mm）
  const inset = (lo, hi) => Math.min(0.5, (hi - lo) / 4);
  // 段のまとまりを蛇行で縫う点列（flip＝最初の段を逆向きから）
  function serp(ch, flip) {
    const out = [];
    ch.pieces.forEach((pc, i) => { out.push(...((i % 2 === 1) !== flip ? pc.pts.slice().reverse() : pc.pts)); });
    return out;
  }
  // サテン（行ったり来たり）：ps は隣どうしの行の区間 { a: 低い側の端, b: 高い側の端, m: 行の番号 }。
  // どちらの端に針を落とすかは行の番号 m の偶奇で決める（隣の帯と境目で針の位置が交互になり、かみ合う）。
  // 最初と最後の行は、行の全長を1針で縫う（端の行を取りこぼさない）
  function satinSeq(ps) {
    if (ps.length === 1) return [ps[0].a, ps[0].b];
    const side = (pc) => (mod(pc.m, 2) ? pc.b : pc.a), other = (pc) => (mod(pc.m, 2) ? pc.a : pc.b);
    return [other(ps[0]), ...ps.map(side), other(ps[ps.length - 1])];
  }

  // ======== 1. ステムステッチ ========
  // 行（dir＝angle 方向の平行線、contour＝ふちから sp ずつ内側の輪）を、ステムステッチで縫う：
  // 前へ len 進み、len/2 戻って（行と直角に sp/4 ずらして）また前へ。針目が半分ずつ重なり、斜めにねじれたロープのように見える
  // off が 0 のときはバックステッチ（ねじれのない、針目がすき間なくつながる線）。マイナスならアウトライン（右へずらす）
  function stemAlong(P, len, off, X) {
    const W = walker(P), L = W.L;
    if (L < len * 0.75) return [P[0], P[P.length - 1]];
    if (!off) { const n = Math.max(1, Math.round(L / len)), out = []; for (let k = 0; k <= n; k++) out.push(W.at(k * L / n).p); return out; }
    // 針目の数 n（どれも同じ長さ 2h、半分ずつ重なる）。最後の針目がちょうど終わりに届くように h を決める
    const n = Math.max(1, Math.round(2 * L / len - 1)), h = L / (n + 1), out = [P[0]];
    for (let k = 0; k < n; k++) {
      out.push(W.at((k + 2) * h).p);
      if (k < n - 1) {
        const w = W.at((k + 1) * h), q = add(w.p, [-w.t[1], w.t[0]], off);   // 進む向きの左へずらす（どの行でもねじれの向きがそろう）
        out.push(X.isIn(q) ? q : F2.pullIn(q, w.p, X.isIn));
      }
    }
    return out;
  }
  // 形のふちからの距離の格子（内側は＋、外側は −1）を作り、等しい距離の線（マーチングスクエア）を輪にして返す
  function contourLoops(X, sp) {
    const g = Math.max(1.5, Math.min(6, sp / 3)), bb = X.bb, x0 = bb.x0 - g, y0 = bb.y0 - g;
    const nx = Math.ceil(bb.w / g) + 3, ny = Math.ceil(bb.h / g) + 3, D = new Float32Array(nx * ny);
    const E = [];
    for (const r of X.rings) { const s = r.length > 8 ? G.simplifyRing(r, 0.3) : r; for (let i = 0; i < s.length; i++) { const a = s[i], b = s[(i + 1) % s.length]; E.push([a[0], a[1], b[0] - a[0], b[1] - a[1]]); } }
    let dmax = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const px = x0 + i * g, py = y0 + j * g;
      if (!X.isIn([px, py])) { D[j * nx + i] = -1; continue; }
      let m = Infinity;
      for (const [ax, ay, dx, dy] of E) {
        const l2 = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)), ex = ax + dx * t - px, ey = ay + dy * t - py, d2 = ex * ex + ey * ey;
        if (d2 < m) m = d2;
      }
      const d = Math.sqrt(m); D[j * nx + i] = d; if (d > dmax) dmax = d;
    }
    const loops = [];
    for (let lam = sp / 2; lam < dmax; lam += sp) loops.push(...isoLoops(D, nx, ny, x0, y0, g, lam));
    return loops.map((l) => G.simplifyRing(l, 0.3)).filter((l) => l.length >= 3 && G.polyLen(l.concat([l[0]])) > sp);
  }
  // マーチングスクエア：D − lam = 0 の線を閉じた輪の配列で返す。点は格子の辺の上（横の辺 id＝j*nx+i、縦の辺 id＝nx*ny＋j*nx+i）
  function isoLoops(D, nx, ny, x0, y0, g, lam) {
    const pt = new Map(), adj = new Map(), V = (i, j) => D[j * nx + i] - lam;
    const ep = (id, i0, j0, i1, j1) => {
      if (!pt.has(id)) { const a = V(i0, j0), b = V(i1, j1), t = a / (a - b); pt.set(id, [x0 + (i0 + (i1 - i0) * t) * g, y0 + (j0 + (j1 - j0) * t) * g]); }
      return id;
    };
    const join = (p, q) => { if (!adj.has(p)) adj.set(p, []); if (!adj.has(q)) adj.set(q, []); adj.get(p).push(q); adj.get(q).push(p); };
    const NV = nx * ny;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1);
      const code = (a >= 0 ? 8 : 0) | (b >= 0 ? 4 : 0) | (c >= 0 ? 2 : 0) | (d >= 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = (a >= 0) !== (b >= 0) ? ep(j * nx + i, i, j, i + 1, j) : null, R = (b >= 0) !== (c >= 0) ? ep(NV + j * nx + i + 1, i + 1, j, i + 1, j + 1) : null;
      const B = (d >= 0) !== (c >= 0) ? ep((j + 1) * nx + i, i, j + 1, i + 1, j + 1) : null, L = (a >= 0) !== (d >= 0) ? ep(NV + j * nx + i, i, j, i, j + 1) : null;
      if (code === 5 || code === 10) {   // 鞍点：真ん中の値で、つながり方を決める
        const ctr = (a + b + c + d) / 4 >= 0;
        if ((code === 10) === ctr) { join(T, R); join(B, L); } else { join(T, L); join(R, B); }
        continue;
      }
      const e = [T, R, B, L].filter((x) => x != null);
      if (e.length === 2) join(e[0], e[1]);
    }
    const seen = new Set(), loops = [];
    for (const s of adj.keys()) {
      if (seen.has(s)) continue;
      const loop = []; let prev = -1, cur = s;
      for (let guard = 0; guard < adj.size + 2; guard++) {
        seen.add(cur); loop.push(pt.get(cur));
        const n = adj.get(cur), nx2 = n[0] === prev ? n[1] : n[0];
        if (nx2 == null || nx2 === s) break;
        prev = cur; cur = nx2;
        if (seen.has(cur)) break;
      }
      if (loop.length >= 3) loops.push(loop);
    }
    return loops;
  }
  // 閉じた輪のステム。今の針に一番近い点から入り、ひと回りして同じ点で終わる
  function loopPiece(loop, len, off, X) {
    return { ends: (cur) => {
      let bi = 0;
      if (cur) { let bd = Infinity; loop.forEach((p, i) => { const d = dist(p, cur); if (d < bd) { bd = d; bi = i; } }); }
      return [{ p: loop[bi], make: () => stemAlong(loop.slice(bi).concat(loop.slice(0, bi + 1)), len, off, X) }];
    } };
  }
  function stem(rings, opt, from) {
    if (!rings || !rings.length) return [];
    // opt.style：'stem'（左へずらす）／'outline'（右へずらす。ねじれが逆）／'back'（ずらさない＝バックステッチ）
    const sp = Math.max(2, val(opt, 'sp', 10)), len = Math.max(4, val(opt, 'len', 25)), X = ctxOf(rings, opt), st = opt && opt.style, off = st === 'back' ? 0 : sp * 0.25 * (st === 'outline' ? -1 : 1);
    let pieces;
    if (opt && opt.follow === 'contour') pieces = contourLoops(X, sp).map((l) => loopPiece(l, len, off, X));
    else {
      const fr = frame(val(opt, 'angle', 45) * DEG), { rows } = lineRows(X, fr, sp, 0.5);
      const rws = rows.map((row) => row.segs.map((s) => { const e = inset(s.ua, s.ub); return { lo: s.ua, hi: s.ub, a: fr.P(s.ua + e, row.v), b: fr.P(s.ub - e, row.v) }; }));
      // 行のまとまりを蛇行で。行ごとに進む向きでステムを作る（逆向きの行も、左へずらすのでねじれの向きはそろう）
      const seq = (ch, flip) => { const out = []; ch.pieces.forEach((pc, j) => out.push(...stemAlong((j % 2 === 1) !== flip ? [pc.b, pc.a] : [pc.a, pc.b], len, off, X))); return out; };
      pieces = F2.chainsOf(rws, false).map((ch) => openPiece([seq(ch, false), seq(ch, true)]));
    }
    return assemble(pieces, from, X, { hop: Math.max(len * 2, sp * 3) });
  }

  // ======== 2・5. 帯ごとのサテン（ロング＆ショート、フレイム）========
  // 糸は angle 方向。間隔 sp の行（糸の通り道）を形で切り、行にそった位置 u を帯の境目で区切る。
  // 帯 k の行 m の区間は [st(k, m, v), en(k+1, m, v)]（st を省けば en と同じ＝境目を共有）。
  // 帯 k の中は、隣どうしの行の区間をサテンで行ったり来たり
  function bandPieces(X, fr, sp, len, en, spread, st) {
    const { rows, u0, u1 } = lineRows(X, fr, sp, 0.5), pieces = [];
    const k0 = Math.floor((u0 - spread) / len) - 1, k1 = Math.ceil((u1 + spread) / len) + 1;
    for (let k = k0; k <= k1; k++) {
      const rk = rows.map((row) => {
        const B0 = (st || en)(k, row.m, row.v), B1 = en(k + 1, row.m, row.v), out = [];
        for (const s of row.segs) {
          let lo = Math.max(s.ua, B0), hi = Math.min(s.ub, B1);
          if (hi - lo < 1.5) continue;
          const e = inset(lo, hi); if (lo === s.ua) lo += e; if (hi === s.ub) hi -= e;
          out.push({ lo, hi, m: row.m, a: fr.P(lo, row.v), b: fr.P(hi, row.v) });
        }
        return out;
      });
      for (const ch of F2.chainsOf(rk, false)) pieces.push(openPiece([satinSeq(ch.pieces)]));
    }
    return pieces;
  }
  // ロング＆ショート：帯の終わり en を、4 行ずつ長（len）と短（len*0.6）で交互にし、種つきのばらつきを足す。
  // 次の帯の始まり st は、その行と両隣の行の終わりのうち一番手前から、さらに len/10 手前（前の帯へ食い込ませる。手刺しで前の段の糸を割って刺すのと同じ）。
  // サテンは偶数の行で始まり側、奇数の行で終わり側に針を落とすので、すき間なく、境目は長短の歯が櫛のようにかみ合う
  function longShort(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(1, val(opt, 'sp', 3.5)), len = Math.max(6, val(opt, 'len', 60)), jit = Math.max(0, Math.min(1, val(opt, 'jitter', 0.35))), seed = val(opt, 'seed', 1);
    const X = ctxOf(rings, opt), S = len * 0.4, J = jit * len * 0.3, ov = len * 0.1;
    const en = (k, m) => k * len - (mod(Math.floor(m / 4), 2) ? S : 0) + (hash01(seed, k, m) * 2 - 1) * J;
    const st = (k, m) => Math.min(en(k, m - 1), en(k, m), en(k, m + 1)) - ov;
    const pieces = bandPieces(X, frame(val(opt, 'angle', 45) * DEG), sp, len, en, S + J + ov, st);
    return assemble(pieces, from, X, { hop: len * 2.5 }, seed);
  }
  // フレイム（バルジェロ）：帯の境目を、糸と直角の向きに進む三角波（高さ amp、幅 wave）にする。どの境目も同じ波なので、山形の縞が平行に並ぶ
  function flame(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(1, val(opt, 'sp', 3.5)), len = Math.max(6, val(opt, 'len', 50)), amp = Math.max(0, val(opt, 'amp', 25)), wave = Math.max(4, val(opt, 'wave', 60));
    const X = ctxOf(rings, opt);
    const bfn = (k, m, v) => k * len + amp * Math.abs(mod(v / wave, 1) * 2 - 1);
    const pieces = bandPieces(X, frame(val(opt, 'angle', 90) * DEG), sp, len, bfn, amp);
    return assemble(pieces, from, X, { hop: len * 2.5 }, val(opt, 'seed', 1));
  }

  // ======== 3. プログラムフィル（織り柄）========
  // タタミの行の中で、針を柄の線と行の交点に落とす。針穴の並びで柄が浮き出る。柄は回転させず枠の座標で決める（ほかのブロックとそろう）
  // 線の族 dot(p, w) = 整数 と線分 a→b の交点：[{ t, k: 何本目の線か }]
  function famCross(a, b, w) {
    const fa = dot(a, w), fb = dot(b, w), out = [];
    if (Math.abs(fb - fa) < 1e-12) return out;
    for (let k = Math.ceil(Math.min(fa, fb)); k <= Math.max(fa, fb); k++) { const t = (k - fa) / (fb - fa); if (t > 0 && t < 1) out.push({ t, k }); }
    return out;
  }
  // 値 f が整数をまたぐ所（なめらかな曲線の族）。st おきに調べて、間は直線で補う
  function numCross(f, a, b, st) {
    const n = Math.max(2, Math.ceil(dist(a, b) / st)), out = [];
    let fp = f(a);
    for (let i = 1; i <= n; i++) {
      const fv = f(lerp(a, b, i / n)), k0 = Math.floor(fp), k1 = Math.floor(fv);
      if (k0 !== k1) for (let k = Math.min(k0, k1) + 1; k <= Math.max(k0, k1); k++) out.push((i - 1 + (k - fp) / (fv - fp)) / n);
      fp = fv;
    }
    return out;
  }
  // 柄：大きさ s を受け取り、線分 a→b と柄の線の交点 t の配列を返す関数を作る
  const PATTERNS = {
    // ひし形：横の対角線 s、縦の対角線 s*0.4 の平たいひし形を敷きつめる（2方向の斜めの線、水平から ±22°）。
    // 縦横同じ比（±45°）だと、既定の 45° の行と片方の線が平行になり、柄が見えなくなるため
    diamond: (s) => { const w1 = [1 / s, 1 / (s * 0.4)], w2 = [1 / s, -1 / (s * 0.4)]; return (a, b) => famCross(a, b, w1).concat(famCross(a, b, w2)).map((o) => o.t); },
    // 波：間隔 s/2 の横の波線（振れ幅 s*0.22、波長 s）
    wave: (s) => { const A = s * 0.22, f = (p) => (p[1] - A * Math.sin(2 * Math.PI * p[0] / s)) / (s / 2); return (a, b) => numCross(f, a, b, 2); },
    // れんが：高さ s/2 の段と、段ごとに半分ずれた縦の目地（幅 s）
    brick: (s) => {
      const hc = s / 2, wy = [0, 1 / hc], wx = [1 / s, 0];
      return (a, b) => {
        const ty = famCross(a, b, wy).map((o) => o.t), cuts = [0].concat(ty.slice().sort((x, y) => x - y), [1]), out = ty.slice();
        for (let i = 1; i < cuts.length; i++) {
          const t0 = cuts[i - 1], t1 = cuts[i]; if (t1 - t0 < 1e-9) continue;
          const course = Math.floor(lerp(a, b, (t0 + t1) / 2)[1] / hc), sh = [mod(course, 2) ? s / 2 : 0, 0];
          for (const o of famCross(sub(a, sh), sub(b, sh), wx)) if (o.t > t0 && o.t < t1) out.push(o.t);
        }
        return out;
      };
    },
    // 市松：s 角のマスの線。黒マス（i+j が奇数）だけ、s/4 おきの縦の線を足す（針目が短くなり、光り方が変わる）
    check: (s) => {
      const wx = [4 / s, 0], wy = [0, 1 / s];
      return (a, b) => {
        const out = famCross(a, b, wy).map((o) => o.t);
        for (const o of famCross(a, b, wx)) {
          if (mod(o.k, 4) === 0) { out.push(o.t); continue; }
          const p = lerp(a, b, o.t); if (mod(Math.floor(p[0] / s) + Math.floor(p[1] / s), 2) === 1) out.push(o.t);
        }
        return out;
      };
    },
    // うろこ：半径 s/2 の下半円を、段（高さ s/2）ごとに半分ずらして並べる
    scale: (s) => {
      const r = s / 2;
      return (a, b) => {
        const out = [], dx = b[0] - a[0], dy = b[1] - a[1], A = dx * dx + dy * dy; if (A < 1e-9) return out;
        const ky0 = Math.floor(Math.min(a[1], b[1]) / r) - 1, ky1 = Math.ceil(Math.max(a[1], b[1]) / r);
        for (let k = ky0; k <= ky1; k++) {
          const cy = k * r;
          // この段（cy〜cy+r）にかかる線分の範囲
          let t0 = 0, t1 = 1;
          if (Math.abs(dy) > 1e-9) { const ta = (cy - a[1]) / dy, tb = (cy + r - a[1]) / dy; t0 = Math.max(0, Math.min(ta, tb)); t1 = Math.min(1, Math.max(ta, tb)); }
          else if (a[1] < cy || a[1] > cy + r) continue;
          if (t1 < t0) continue;
          const xa = a[0] + dx * t0, xb = a[0] + dx * t1, off = mod(k, 2) ? r : 0;
          for (let j = Math.floor((Math.min(xa, xb) - r - off) / s); j <= Math.ceil((Math.max(xa, xb) + r - off) / s); j++) {
            const cx = j * s + off, fx = a[0] - cx, fy = a[1] - cy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - r * r, disc = B * B - 4 * A * C;
            if (disc < 0) continue;
            const sq = Math.sqrt(disc);
            for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) if (t > 0 && t < 1 && a[1] + dy * t >= cy) out.push(t);
          }
        }
        return out;
      };
    },
  };
  function program(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(1.5, val(opt, 'sp', 4)), len = Math.max(6, val(opt, 'len', 40)), size = Math.max(8, val(opt, 'size', 60));
    const X = ctxOf(rings, opt), fr = frame(val(opt, 'angle', 45) * DEG), { rows } = lineRows(X, fr, sp, 0.5);
    const cr = (PATTERNS[opt && opt.pattern] || PATTERNS.diamond)(size);
    const ex = Math.min(len * 0.25, 10), PH = [0, 0.5, 0.25, 0.75], MIN = 3;
    const rws = rows.map((row) => row.segs.map((s) => {
      const A = fr.P(s.ua, row.v), B = fr.P(s.ub, row.v), Ls = s.ub - s.ua;
      // 柄の点（ふちの近く・近すぎる点は省く）
      const us = cr(A, B).map((t) => s.ua + t * Ls).filter((u) => u > s.ua + MIN && u < s.ub - MIN).sort((x, y) => x - y), anc = [s.ua];
      for (const u of us) if (u - anc[anc.length - 1] >= MIN) anc.push(u);
      anc.push(s.ub);
      // 柄の点の間が len より長いときは、len おきの点で埋める（行ごとに 0, 1/2, 1/4, 3/4 ずらす）
      const ph = PH[mod(row.m, 4)], pos = [anc[0]];
      for (let i = 1; i < anc.length; i++) {
        const a = anc[i - 1], b = anc[i];
        if (b - a > len) {
          let any = false;
          for (let g = Math.ceil((a + ex) / len - ph); (g + ph) * len < b - ex; g++) { pos.push((g + ph) * len); any = true; }
          if (!any) pos.push((a + b) / 2);
        }
        pos.push(b);
      }
      const e = inset(s.ua, s.ub); pos[0] += e; pos[pos.length - 1] -= e;
      return { lo: s.ua, hi: s.ub, pts: pos.map((u) => fr.P(u, row.v)) };
    }));
    const pieces = F2.chainsOf(rws, false).map((ch) => openPiece([serp(ch, false), serp(ch, true)]));
    return assemble(pieces, from, X, { hop: Math.max(len * 2, sp * 6) });
  }

  // ======== 4. フィッシュボーン ========
  // 背骨にそって sp ずつ進み、各位置で背骨から左右へ、進む向きに 25° 傾けた線（く の字）を引いて形で切る。
  // 偶数番目は「左のふち → 背骨を cross だけ右へ越えた点」、奇数番目は「右のふち → 背骨を左へ越えた点」。斜めの針が中央で交差して葉脈のように見える。
  // 背骨から外れた所（穴や凹みの向こう、背骨の先）は、同じ傾きの線にそってサテンで埋める
  function fishbone(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const sp = Math.max(1.5, val(opt, 'sp', 4)), cross = Math.max(0, val(opt, 'cross', 10)), X = ctxOf(rings, opt);
    const BIG = Math.hypot(X.bb.w, X.bb.h) + 20, lean = 25 * DEG;
    let sp0 = opt && Array.isArray(opt.spine) ? opt.spine.filter((p) => p && isFinite(p[0]) && isFinite(p[1])).map((p) => [+p[0], +p[1]]) : [];
    sp0 = sp0.filter((p, i) => i === 0 || dist(p, sp0[i - 1]) > 0.5);
    let spine;
    if (sp0.length >= 2) {
      // 背骨の両端を、端の向きのまま形の外まで伸ばす
      const n = sp0.length;
      spine = [add(sp0[0], unit(sub(sp0[0], sp0[1])), BIG)].concat(sp0, [add(sp0[n - 1], unit(sub(sp0[n - 1], sp0[n - 2])), BIG)]);
    } else {
      const c = F2.centerOf(rings, X.isIn), a = val(opt, 'angle', 90) * DEG, d = [Math.cos(a), Math.sin(a)];
      spine = [add(c, d, -BIG), add(c, d, BIG)];
    }
    const W = walker(spine), rows = [];
    for (let s = sp / 2, r = 0; s < W.L; s += sp, r++) {
      const S = W.at(s).p, t = unit(sub(W.at(s + sp * 2).p, W.at(s - sp * 2).p)), n = [-t[1], t[0]];
      const lv = add([n[0] * Math.cos(lean), n[1] * Math.cos(lean)], t, Math.sin(lean)), rv = add([-n[0] * Math.cos(lean), -n[1] * Math.cos(lean)], t, Math.sin(lean));
      const row = [];
      for (const pc of G.clipPolyline([add(S, lv, BIG), S, add(S, rv, BIG)], X.rings, X.edges)) {
        const hasS = pc.some((q) => dist(q, S) < 1e-6), ws = pc.map((q) => dot(sub(q, S), n));
        let a = pc[0], b = pc[pc.length - 1], c;
        if (hasS) c = S; else { const w = walker(pc); c = w.at(w.L / 2).p; }   // c は端を内側へ寄せる向きにだけ使う
        a = lerp(a, c, Math.min(0.25, 1 / (dist(a, c) || 1))); b = lerp(b, c, Math.min(0.25, 1 / (dist(b, c) || 1)));   // ふちから 0.1mm 内側へ
        row.push({ r, a, b, c, hasS, lo: Math.min(...ws), hi: Math.max(...ws) });
      }
      rows.push(row);
    }
    // 背骨を含む区間は「ふち → 背骨を越えた点」。背骨を含まない区間（背骨が形の外にある所・穴の向こう）は、
    // 片側だけの区間なので、同じ傾きの線の上をサテンのように行ったり来たりする（偽の中心線を作らない）
    const fishSeq = (ps) => {
      const out = [];
      ps.forEach((pc, j) => {
        const left = pc.r % 2 === 0;
        if (!pc.hasS) {
          if (j === 0) out.push(left ? pc.b : pc.a);
          out.push(left ? pc.a : pc.b);
          if (j === ps.length - 1) out.push(left ? pc.b : pc.a);
          return;
        }
        const e = left ? pc.a : pc.b, o = left ? pc.b : pc.a, dO = dist(pc.c, o);
        const x = dO > 0.5 ? add(pc.c, unit(sub(o, pc.c)), Math.min(cross, dO * 0.6)) : pc.c;
        out.push(e, x);
      });
      return out;
    };
    const pieces = F2.chainsOf(rows, false).map((ch) => openPiece([fishSeq(ch.pieces)]));
    // 長い針を分ける位置は針ごとにずらす（等分だと、分け目の点が平行な線の上に並んで筋になる）
    return assemble(pieces, from, X, { hop: Math.max(sp * 8, 40) }, val(opt, 'seed', 1));
  }

  // ======== 6. かご編み ========
  // angle で回した size 角の市松のマス。偶数マスは横向き、奇数マスは縦向きの短いサテンで埋める。
  // マスの並び（行ごとに蛇行）にそって縫い、各マスの入り方（4通り）は、前のマスの終わりから次のマスの始まりまでが一番短くなるように選ぶ。
  // するとマスからマスへの移動は、境目の角をまたぐ短い1針になり、次に縫うマスの下に隠れる
  function basket(rings, opt, from) {
    if (!rings || !rings.length) return [];
    const size = Math.max(6, val(opt, 'size', 40)), sp = Math.max(1.5, val(opt, 'sp', 4)), X = ctxOf(rings, opt), fr = frame(val(opt, 'angle', 0) * DEG);
    const rr = X.rings.map((r) => r.map((p) => [fr.U(p), fr.V(p)])), E = G.edgesOf(rr), bb = G.bboxOfRings(rr), toW = (p) => fr.P(p[0], p[1]);
    const Q = Math.max(2, Math.round(size / sp)), h = size / Q;
    const i0 = Math.floor(bb.x0 / size), i1 = Math.floor(bb.x1 / size), j0 = Math.floor(bb.y0 / size), j1 = Math.floor(bb.y1 / size);
    // マスのサテン（入り方 4 通り）。ps はマスの中の行（区間）の並び
    const variants = (ps) => {
      const mk = (list, s) => {
        if (list.length === 1) return s ? [list[0].b, list[0].a] : [list[0].a, list[0].b];
        const side = (pc, j) => ((j + s) % 2 ? pc.b : pc.a), oth = (pc, j) => ((j + s) % 2 ? pc.a : pc.b), n = list.length;
        return [oth(list[0], 0)].concat(list.map(side), [oth(list[n - 1], n - 1)]);
      };
      const rev = ps.slice().reverse();
      return [mk(ps, 0), mk(ps, 1), mk(rev, 0), mk(rev, 1)].map((seq) => { const w = seq.map(toW); return { seq: w, s: w[0], e: w[w.length - 1] }; });
    };
    const rowsC = [];
    for (let j = j0; j <= j1; j++) {
      const groups = []; let g = null;
      for (let i = i0; i <= i1; i++) {
        const horiz = mod(i + j, 2) === 0, lines = [];
        for (let q = 0; q < Q; q++) {
          const c = (q + 0.5) * h, ax = horiz ? 0 : 1;
          const line = horiz ? [[i * size, j * size + c], [(i + 1) * size, j * size + c]] : [[i * size + c, j * size], [i * size + c, (j + 1) * size]];
          const segs = [];
          for (const pc of G.clipPolyline(line, rr, E)) {
            let lo = pc[0][ax], hi = pc[pc.length - 1][ax]; if (hi - lo < 1.5) continue;
            const e = inset(lo, hi), cut = (lo2) => (horiz ? [lo2, line[0][1]] : [line[0][0], lo2]);
            if (lo > (horiz ? i : j) * size + 0.01) lo += e;   // ふちで切れた端だけ少し内側へ
            if (hi < ((horiz ? i : j) + 1) * size - 0.01) hi -= e;
            segs.push({ lo, hi, a: cut(lo), b: cut(hi) });
          }
          lines.push(segs);
        }
        const units = F2.chainsOf(lines, false).map((ch) => variants(ch.pieces));
        if (!units.length) { g = null; continue; }
        if (!g) { g = { lo: i, hi: i + 1, units: [] }; groups.push(g); }
        g.hi = i + 1; g.units.push(...units);
      }
      rowsC.push(groups);
    }
    // 並んだマスの入り方を、つなぎの針が一番短くなるように選ぶ（動的計画法）
    const sequence = (units) => {
      const n = units.length, cost = [units[0].map(() => 0)], back = [];
      for (let i = 1; i < n; i++) {
        cost.push([]); back.push([]);
        units[i].forEach((v) => {
          let bc = Infinity, bw = 0;
          units[i - 1].forEach((w, wi) => { const c = cost[i - 1][wi] + dist(w.e, v.s); if (c < bc) { bc = c; bw = wi; } });
          cost[i].push(bc); back[i - 1].push(bw);
        });
      }
      let vi = cost[n - 1].indexOf(Math.min(...cost[n - 1])); const pick = [vi];
      for (let i = n - 1; i > 0; i--) { vi = back[i - 1][vi]; pick.unshift(vi); }
      const out = []; pick.forEach((v, i) => out.push(...units[i][v].seq));
      return out;
    };
    const pieces = F2.chainsOf(rowsC, false).map((ch) => openPiece([false, true].map((flip) => {
      const units = [];
      ch.pieces.forEach((gp, k) => units.push(...((k % 2 === 1) !== flip ? gp.units.slice().reverse() : gp.units)));
      return sequence(units);
    })));
    return assemble(pieces, from, X, { hop: size * 2 });
  }

  ES.fills3 = { stem, longShort, program, fishbone, flame, basket, programPatterns: Object.keys(PATTERNS) };
})(typeof window !== 'undefined' ? window : globalThis);
