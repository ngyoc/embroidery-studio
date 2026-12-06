// 仕上がり表示（表示の「仕上がり」）：縫い目を canvas に本物の糸らしく描く
// ・SVG（#cv）のすぐ後ろに canvas を置き、viewBox と同じ写し方（xMidYMid meet）で描く。
//   SVG のほうは生地・下絵・縫い目を隠し、枠・選択・番号などの重ね表示だけを出す
// ・糸1本を太さのある円柱として描く：幅方向の陰影、撚りの斜めの筋、針穴に沈む端、下に落ちる影、光の向きで変わるつや
// ・速さのため、糸の絵（長さ別のスプライト）を表示の細かさと糸の太さごとに一度だけ作り、針目ごとに drawImage で伸ばして置く
// ・パン・ズームの間は今の絵を CSS で動かしておき、止まってから描き直す。針が多いときは数フレームに分けて裏で描き、できたら差し替える
'use strict';
const RV = (() => {
  const LIGHT = [-Math.SQRT1_2, -Math.SQRT1_2];   // 光の来る向き（画面の左上）
  const LR = 1.18, NB = 30;                        // 糸の絵の長さの段：1単位（0.1mm）から 1.18 倍ずつ 30 段（約 12.5mm まで）
  const BL = Array.from({ length: NB }, (_, i) => Math.pow(LR, i));
  const S_LEVELS = [0.75, 1, 1.5, 2, 3, 4, 6, 8, 12];  // 糸の絵の細かさ（1単位あたりの画素）。12 より拡大したときは少し伸ばして使う
  const SHADOW_A = 0.16;                           // 糸の影の濃さ（下の糸に落ちる影。濃いと、タタミの針目の端ごとに丸い影が並んで点線の模様になる）
  const AO_A = 0.07;                               // 縫った所の生地の陰（糸が生地から浮いている分。重なるほど暗い）
  const FAB_DEF = '#f3efe6';

  const front = document.createElement('canvas'), back = document.createElement('canvas');
  front.id = 'rv'; front.setAttribute('aria-hidden', 'true');
  $('#stage').insertBefore(front, cv);
  const fctx = front.getContext('2d'), bctx = back.getContext('2d');
  const ok = !!(fctx && bctx);

  let on = false;          // 仕上がり表示で canvas を使っているか
  let fmap = null;         // front にいま描いてある写し方
  let scene = null, sceneSig = null, simScene = null, simSrc = null;
  let simV = null, simDrawn = 0;   // 縫いの再生：いま何針目まで描いてあるか
  let job = null, timer = 0, raf = 0, needScene = true;
  const st = { slices: 0, ms: 0, segs: 0, drawn: 0, renders: 0, photo: false, base: 0, mode: 'full', atlasMs: 0 };

  // ---- 写し方：SVG の viewBox（xMidYMid meet）と同じ ----
  function curMap() {
    const v = S.vb, cw = cv.clientWidth, ch = cv.clientHeight; if (!v || !cw || !ch) return null;
    const k = Math.min(cw / v.w, ch / v.h);
    let dpr = window.devicePixelRatio || 1; if (cw * ch * dpr * dpr > 9e6) dpr = Math.sqrt(9e6 / (cw * ch));   // 大きすぎる画面は画素を間引く
    return { k, ox: (cw - v.w * k) / 2 - v.x * k, oy: (ch - v.h * k) / 2 - v.y * k, dpr, cw, ch };
  }
  // 縫った糸は上から押されて平たく広がるので、見た目の幅は糸の太さの 1.2 倍にする（0.4mm 間隔のタタミで生地が透けないのが本物）
  const FLAT = 1.2;
  const thw = () => { const v = parseFloat(cv.style.getPropertyValue('--thw')); return (v > 0 ? v : 3.5) * FLAT; };
  const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const hash = (i) => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
  const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };

  // ---- 糸の絵（スプライト）----
  // 長さの段ごとに1本ずつ、横向きの糸を描いて1枚の画像に棚づめする。共通の3枚（明るさと形・つや・影）を作り、色ごとに2枚（糸・つや）を合成する
  let atl = null;
  function atlas(K, w) {
    let s = S_LEVELS[S_LEVELS.length - 1]; for (const x of S_LEVELS) if (x >= K * 0.95) { s = x; break; }
    const key = s + ':' + w; if (atl && atl.key === key) return atl;
    const t0 = performance.now();
    const m = w * 0.8, hh = w;                       // 端の余白（針穴に沈む所と影のぼけ）・高さの半分（影のぼけを含む）
    const H = Math.ceil(hh * 2 * s) + 2, W = 2048, rects = [];
    let x = 1, y = 1;
    for (const L of BL) { const pw = Math.min(W - 2, Math.ceil((L + 2 * m) * s)); if (x + pw + 1 > W) { x = 1; y += H + 2; } rects.push({ x, y, w: pw, h: H, L, uw: pw / s, vh: H / s }); x += pw + 2; }   // uw・vh：絵の幅と高さ（単位）
    const AH = y + H + 1, AW = rects.reduce((a, r) => Math.max(a, r.x + r.w + 1), 0);
    const mk = () => { const c = document.createElement('canvas'); c.width = AW; c.height = AH; return c; };
    const lum = new ImageData(AW, AH), shn = new ImageData(AW, AH), sdw = new ImageData(AW, AH);
    const P = w * 0.62, TA = 0.82, TB = 0.57;        // 撚りの筋：ピッチ（糸の太さくらい）と傾き（約35°）
    const sR = 0.4 * w, sSig = 0.2 * w;              // 影の芯の太さとぼけ（糸のすき間の生地が暗く見える程度に広め）
    rects.forEach((r, ri) => {
      const L = r.L;                                // 絵の中の長さ（単位）
      const ph0 = hash(ri * 7 + 3);
      for (let py = 0; py < H; py++) {
        const a = (py + 0.5 - H / 2) / s;            // 幅方向の位置（単位）。＋は光と反対の側
        for (let px = 0; px < r.w; px++) {
          const u = (px + 0.5) / s - m;              // 長さ方向の位置（単位）。0〜L が針から針まで
          const dEnd = Math.min(u, L - u), i = ((r.y + py) * AW + r.x + px) * 4;
          // 糸の幅の半分：針穴の手前で少し細り、穴の中へ楕円で沈む
          // （細り・暗さを強くすると、同じ穴でつながる針目の間がすき間に見えて、タタミが点線の模様になる。本物はほとんど途切れない）
          let hw, e = 0;
          if (dEnd < 0) { const t = -dEnd / (w * 0.45); hw = t >= 1 ? 0 : 0.5 * w * 0.92 * Math.sqrt(1 - t * t); }
          else { e = smooth(dEnd / (0.5 * w)); hw = 0.5 * w * (0.92 + 0.08 * e); }
          const al = Math.max(0, Math.min(1, (hw - Math.abs(a)) * s + 0.5));
          // 影：糸の芯からのぼけ
          // 針穴より先へは影をほとんど伸ばさない（端の丸い影が隣の行に落ちて目立つため）
          const dx = u < 0 ? -u : u > L ? u - L : 0, dd = Math.hypot(dx * 3, a) - sR;
          sdw.data[i + 3] = (dd <= 0 ? 1 : Math.exp(-(dd * dd) / (2 * sSig * sSig))) * 255;
          if (al <= 0) continue;
          const n = Math.max(-1, Math.min(1, a / Math.max(hw, 1e-3))), cyl = Math.sqrt(1 - n * n);
          const ph = (u * TA + a * TB) / P + ph0, f = ph - Math.floor(ph), ply = Math.sin(Math.PI * f);
          // 明るさ：円柱の陰影 × 撚り × 端の暗さ × 光と反対の側を少し暗く
          const lv = Math.min(1, (0.66 + 0.46 * Math.pow(cyl, 0.35)) * (0.86 + 0.14 * ply) * (0.92 + 0.08 * e) * (1 - 0.1 * Math.max(0, n)));
          const g = Math.max(0, Math.min(255, lv * 255));
          lum.data[i] = lum.data[i + 1] = lum.data[i + 2] = g; lum.data[i + 3] = al * 255;
          // つや：光の側に寄った帯。撚りで途切れる
          const sh = (0.5 * Math.exp(-(((n + 0.22) / 0.5) ** 2)) + 0.55 * Math.exp(-(((n + 0.18) / 0.24) ** 2)) * (0.3 + 0.7 * ply)) * (0.4 + 0.6 * Math.pow(e, 1.3));
          shn.data[i] = shn.data[i + 1] = shn.data[i + 2] = 255; shn.data[i + 3] = Math.min(1, sh) * al * 255;
        }
      }
    });
    const put = (d) => { const c = mk(); c.getContext('2d').putImageData(d, 0, 0); return c; };
    atl = { key, s, w, m, hh, rects, lum: put(lum), sheen: put(shn), shadow: put(sdw), cols: new Map(), AW, AH };
    st.atlasMs = performance.now() - t0;
    return atl;
  }
  // 色ごとの糸とつや（合成だけなので速い）
  function colorSprites(hex) {
    let c = atl.cols.get(hex); if (c) return c;
    const mk = () => { const x = document.createElement('canvas'); x.width = atl.AW; x.height = atl.AH; return x; };
    const body = mk(), b = body.getContext('2d');
    b.drawImage(atl.lum, 0, 0); b.globalCompositeOperation = 'multiply'; b.fillStyle = hex; b.fillRect(0, 0, atl.AW, atl.AH);
    b.globalCompositeOperation = 'destination-in'; b.drawImage(atl.lum, 0, 0);
    const sheen = mk(), q = sheen.getContext('2d'), [r, g, bl] = rgbOf(hex);
    // つやの色：糸の色を明るくし、少し白に寄せる（濃い色でも色味の残るつや）
    const hi = (v) => Math.round(Math.min(255, Math.min(255, v * 1.25 + 45) * 0.86 + 255 * 0.14));
    q.drawImage(atl.sheen, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = `rgb(${hi(r)},${hi(g)},${hi(bl)})`; q.fillRect(0, 0, atl.AW, atl.AH);
    c = { body, sheen }; atl.cols.set(hex, c); return c;
  }

  // ---- 生地：生地の色に平織りの目 ----
  let fabTile = null;
  function fabricPattern(ctx, sp, hex) {
    const key = sp + hex;
    if (!fabTile || fabTile.key !== key) {
      const T = 16, yw = 2, N = Math.max(4, Math.round(T * sp)), d = new ImageData(N, N), [r, g, b] = rgbOf(hex);
      const amp = Math.min(1, sp * yw / 3);          // 縮小したときは目を弱く（細かい縞のちらつきを防ぐ）
      for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
        const u = (px + 0.5) / N * T, v = (py + 0.5) / N * T, i = Math.floor(u / yw), j = Math.floor(v / yw), fu = u / yw - i, fv = v / yw - j;
        const warp = (i + j) % 2 === 0, ac = warp ? fu : fv, al = warp ? fv : fu, yid = warp ? i : 100 + j;
        let lv = (0.9 + 0.1 * Math.sin(Math.PI * ac)) * (0.95 + 0.05 * Math.sin(Math.PI * al)) * (0.97 + 0.06 * hash(yid));
        lv *= 0.985 + 0.03 * hash(px * 131 + py * 7919);
        lv = 1 + (lv / 0.955 - 1) * amp;              // 平均が生地の色になるように
        const o = (py * N + px) * 4; d.data[o] = Math.min(255, r * lv); d.data[o + 1] = Math.min(255, g * lv); d.data[o + 2] = Math.min(255, b * lv); d.data[o + 3] = 255;
      }
      const c = document.createElement('canvas'); c.width = c.height = N; c.getContext('2d').putImageData(d, 0, 0);
      fabTile = { key, c, N, T };
    }
    const pat = ctx.createPattern(fabTile.c, 'repeat');
    if (pat.setTransform) pat.setTransform(new DOMMatrix([fabTile.T / fabTile.N, 0, 0, fabTile.T / fabTile.N, 0, 0]));
    return pat;
  }

  // ---- 描くものの並び（縫う順）----
  // 1本ずつの針目を Float32Array に：始点 x,y・向き cos,sin・長さ・長さの段・つやの強さ
  const STRIDE = 7;
  function pushRuns(out, runs, ci, needle0) {
    let nd = needle0;
    for (const r of runs) {
      for (let j = 0; j < r.length; j++, nd++) {
        if (!j) continue;
        let x0 = r[j - 1][0], y0 = r[j - 1][1], dx = r[j][0] - x0, dy = r[j][1] - y0; const len = Math.hypot(dx, dy); if (len < 0.3) continue;
        let cs = dx / len, sn = dy / len;
        // 糸の絵の「光の側」が画面の左上を向くように、向きをそろえる（逆向きなら始点と終点を入れかえる）
        if (-sn * LIGHT[0] + cs * LIGHT[1] > 0) { x0 += dx; y0 += dy; cs = -cs; sn = -sn; }
        const b = Math.max(0, Math.min(NB - 1, Math.round(Math.log(len) / Math.log(LR))));
        // つや：糸が光の向きと直角に近いほど強い（サテンの面で向きの違う所の明るさが変わる）。1本ごとに少しむらを付ける
        const f = Math.abs(cs * LIGHT[1] - sn * LIGHT[0]), jit = hash(out.n + 17);
        const sa = Math.min(1, (0.14 + 0.86 * Math.pow(f, 2.2)) * (0.78 + 0.4 * jit));
        out.push(x0, y0, cs, sn, len, b, sa, ci, nd);
      }
    }
    return nd;
  }
  function mkOut() {
    const o = { a: [], c: [], nd: [], n: 0 };
    o.push = (x0, y0, cs, sn, len, b, sa, ci, nd) => { o.a.push(x0, y0, cs, sn, len, b, sa); o.c.push(ci); o.nd.push(nd); o.n++; };
    return o;
  }
  const done = (o, extra) => ({ a: new Float32Array(o.a), c: o.c, nd: o.nd, n: o.n, ...extra });
  // ふだんの仕上がり：ブロックごとの上糸（下縫いは上糸に隠れて見えないので描かない）を縫う順に
  function buildScene() {
    const out = mkOut(), colors = [], cidx = new Map(), bases = [];
    const ci = (c) => { const h = hexOf(c); if (!cidx.has(h)) { cidx.set(h, colors.length); colors.push(h); } return cidx.get(h); };
    for (const it of sewList()) {
      const par = it.edgeOf ? byId(it.edgeOf) : it; if (!par || !par.vis || par.hidden) continue;
      const p = S.per && S.per[it.id]; if (!p || !p.top || !p.top.length) continue;
      if (!it.edgeOf) bases.push({ at: out.n, id: par.id });
      pushRuns(out, p.top, ci(it.c), 0);
    }
    return done(out, { colors, bases });
  }
  // 縫いの再生：色ごとの針の並び（下縫いも縫う順のとおり。あとから上糸が覆う）
  function buildSimScene(parts) {
    const out = mkOut(), colors = [], cidx = new Map(); let nd = 0;
    for (const part of parts) { const h = hexOf(part.c); if (!cidx.has(h)) { cidx.set(h, colors.length); colors.push(h); } nd = pushRuns(out, part.runs, cidx.get(h), part.from); }
    return done(out, { colors, bases: [] });
  }
  // 中身が変わったか（同じ計算結果なら描き直さない）
  function sig() {
    const a = [];
    for (const it of sewList()) { const par = it.edgeOf ? byId(it.edgeOf) : it, p = S.per && S.per[it.id]; a.push(it.id, it.c, p && p.top, par && par.vis && !par.hidden); }
    return a;
  }
  const sameSig = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);

  // ---- 下地（糸のすき間に暗めの塗り）：縫い目の SVG にある .base の形をそのまま使う ----
  const p2d = new WeakMap();
  function drawBase(ctx, id) {
    const g = L.stitch.querySelector(`g[data-b="${id}"]`); if (!g) return 0; let n = 0;
    for (const e of g.querySelectorAll('path.base')) {
      let p = p2d.get(e); if (!p || p.d !== e.getAttribute('d')) { p = { d: e.getAttribute('d'), path: new Path2D(e.getAttribute('d') || '') }; p2d.set(e, p); }
      const fill = e.getAttribute('fill'), stroke = e.getAttribute('stroke');
      if (fill && fill !== 'none') { ctx.fillStyle = fill; ctx.fill(p.path, 'evenodd'); n++; }
      if (stroke && stroke !== 'none') { ctx.strokeStyle = stroke; ctx.lineWidth = +e.getAttribute('stroke-width') || 1; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.stroke(p.path); n++; }   // 線の端は SVG の既定と同じ
    }
    return n;
  }

  // ---- 下絵 ----
  let img = null, imgSrc = null;
  function photoImg() {
    const u = P.underlay; if (!u || !u.src) return null;
    if (u.src !== imgSrc) { imgSrc = u.src; img = new Image(); img.onload = () => mark(true); img.src = u.src; }
    return img.complete && img.naturalWidth ? img : null;
  }
  const photoOn = () => $('#chkPhoto').checked && P.underlay && P.underlay.visible !== false;
  const baseOn = () => $('#chkBase').checked;

  // ---- 描く ----
  // 背景（生地・下絵）。rect は描く範囲（単位）
  function drawGround(ctx, mp, rect) {
    const K = mp.k * mp.dpr; ctx.setTransform(K, 0, 0, K, mp.ox * mp.dpr, mp.oy * mp.dpr); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = fabricPattern(ctx, Math.min(K, 8), P.fabColor || FAB_DEF); ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    st.photo = false;
    if (photoOn()) { const im = photoImg(), u = P.underlay; if (im) { ctx.globalAlpha = u.opacity != null ? u.opacity : 1; ctx.drawImage(im, u.x, u.y, u.w, u.h); ctx.globalAlpha = 1; st.photo = true; } }
  }
  // 針目 from〜to を描く。lim があればその針の番号より前だけ（縫いの再生）
  function drawSegs(ctx, mp, sc, from, to, lim, view) {
    const K = mp.k * mp.dpr, X = mp.ox * mp.dpr, Y = mp.oy * mp.dpr, A = atl, m = A.m, hh = A.hh, w = A.w, a = sc.a;
    const sox = 0.1 * w, soy = 0.16 * w;             // 影のずれ（右下へ）
    const spr = sc.colors.map((h) => colorSprites(h)); let bi = 0, n = 0;
    while (bi < sc.bases.length && sc.bases[bi].at < from) bi++;
    for (let i = from; i < to; i++) {
      if (lim != null && sc.nd[i] >= lim) break;
      if (sc.withBase) while (bi < sc.bases.length && sc.bases[bi].at === i) { ctx.setTransform(K, 0, 0, K, X, Y); ctx.globalAlpha = 1; st.base += drawBase(ctx, sc.bases[bi].id); bi++; }
      const o = i * STRIDE, x0 = a[o], y0 = a[o + 1], cs = a[o + 2], sn = a[o + 3], len = a[o + 4];
      if (view) { const x1 = x0 + cs * len, y1 = y0 + sn * len; if (Math.max(x0, x1) < view.x0 || Math.min(x0, x1) > view.x1 || Math.max(y0, y1) < view.y0 || Math.min(y0, y1) > view.y1) continue; }
      // 絵の針から針まで（長さ r.L）を、この針目の長さ len に合わせて伸ばす
      const r = A.rects[a[o + 5]], sp = spr[sc.c[i]], f = len / r.L, dx = -m * f, dw = r.uw * f, dy = -r.vh / 2, dh = r.vh;
      ctx.setTransform(cs * K, sn * K, -sn * K, cs * K, X + x0 * K, Y + y0 * K);
      ctx.globalAlpha = SHADOW_A; ctx.drawImage(A.shadow, r.x, r.y, r.w, r.h, dx + sox * cs + soy * sn, dy - sox * sn + soy * cs, dw, dh);
      ctx.globalAlpha = 1; ctx.drawImage(sp.body, r.x, r.y, r.w, r.h, dx, dy, dw, dh);
      ctx.globalAlpha = a[o + 6]; ctx.drawImage(sp.sheen, r.x, r.y, r.w, r.h, dx, dy, dw, dh);
      n++;
    }
    ctx.globalAlpha = 1;
    return n;
  }
  // 生地の陰：糸の下の生地を、ぼかした影でうっすら暗くする（すき間の生地が明るく浮かないように。刺繍のまわりにも柔らかい陰）
  function drawAO(ctx, mp, sc, from, to, lim, view) {
    const K = mp.k * mp.dpr, X = mp.ox * mp.dpr, Y = mp.oy * mp.dpr, A = atl, m = A.m, hh = A.hh, a = sc.a;
    ctx.globalAlpha = AO_A;
    for (let i = from; i < to; i++) {
      if (lim != null && sc.nd[i] >= lim) break;
      const o = i * STRIDE, x0 = a[o], y0 = a[o + 1], cs = a[o + 2], sn = a[o + 3], len = a[o + 4];
      if (view) { const x1 = x0 + cs * len, y1 = y0 + sn * len; if (Math.max(x0, x1) < view.x0 || Math.min(x0, x1) > view.x1 || Math.max(y0, y1) < view.y0 || Math.min(y0, y1) > view.y1) continue; }
      const r = A.rects[a[o + 5]], f = len / r.L, ex = 0.6 * m;   // 少し大きく広げてぼかす
      ctx.setTransform(cs * K, sn * K, -sn * K, cs * K, X + x0 * K, Y + y0 * K);
      ctx.drawImage(A.shadow, r.x, r.y, r.w, r.h, -m * f - ex, -r.vh * 0.85, r.uw * f + 2 * ex, r.vh * 1.7);
    }
    ctx.globalAlpha = 1;
  }
  function viewRect(mp, pad) { return { x0: -mp.ox / mp.k - pad, y0: -mp.oy / mp.k - pad, x1: (mp.cw - mp.ox) / mp.k + pad, y1: (mp.ch - mp.oy) / mp.k + pad }; }
  function hoopRect() { const h = hoopOf(), W = h.w * MM / 2, H = h.h * MM / 2; return { x: -W, y: -H, w: W * 2, h: H * 2 }; }

  // 全体を描き直す（裏の canvas に描いて、できたら表へ）
  function render() {
    raf = 0; clearTimeout(timer); timer = 0;
    if (!on) return;
    const mp = curMap(); if (!mp) return;
    if (job) { job.cancel = true; job = null; }
    const t0 = performance.now();
    if (needScene || !scene) { const s2 = sig(); if (!scene || !sameSig(s2, sceneSig)) { scene = buildScene(); sceneSig = s2; } needScene = false; }
    let sc = scene, lim = null;
    // 縫いの再生の途中（縫い順の画面を出たら使わない）
    if (simV != null && S.ws === 3 && S.simV != null && simParts) { if (simSrc !== simParts) { simScene = buildSimScene(simParts); simSrc = simParts; } sc = simScene; lim = simV; }
    sc.withBase = sc === scene && baseOn();
    const W = Math.round(mp.cw * mp.dpr), H = Math.round(mp.ch * mp.dpr);
    if (back.width !== W || back.height !== H) { back.width = W; back.height = H; }
    atlas(mp.k * mp.dpr, thw());
    bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.clearRect(0, 0, W, H);
    drawGround(bctx, mp, hoopRect());
    st.base = 0;
    const view = viewRect(mp, atl.w * 2), j = { cancel: false, i: 0, a: 0 }; job = j; st.slices = 1;
    st.mode = lim != null ? 'sim' : 'full';
    const step = (budget) => {
      if (j.cancel) return;
      const ts = performance.now();
      // 先に生地の陰（j.a まで）、次に糸（j.i まで）。どちらも 400本ずつ、時間を見ながら
      while (j.a < sc.n && performance.now() - ts < budget) { const to = Math.min(sc.n, j.a + 400); drawAO(bctx, mp, sc, j.a, to, lim, view); j.a = to; if (lim != null && j.a < sc.n && sc.nd[j.a] >= lim) j.a = sc.n; }
      while (j.a >= sc.n && j.i < sc.n && performance.now() - ts < budget) { const to = Math.min(sc.n, j.i + 400); drawSegs(bctx, mp, sc, j.i, to, lim, view); j.i = to; if (lim != null && j.i < sc.n && sc.nd[j.i] >= lim) j.i = sc.n; }
      if (j.i < sc.n) { st.slices++; requestAnimationFrame(() => step(14)); return; }
      // できあがり：表に写す
      if (front.width !== W || front.height !== H) { front.width = W; front.height = H; }
      fctx.setTransform(1, 0, 0, 1, 0, 0); fctx.globalAlpha = 1; fctx.clearRect(0, 0, W, H); fctx.drawImage(back, 0, 0);
      front.style.transform = ''; fmap = mp; job = null;
      simDrawn = lim != null ? lim : 0;
      st.ms = performance.now() - t0; st.segs = sc.n; st.renders++;
    };
    step(60);
  }
  // 描き直しの予約：速く描けるときは次のフレーム、重いときは操作が止まってから
  function schedule(delay) {
    if (!on) return;
    if (delay > 0) { if (raf) { cancelAnimationFrame(raf); raf = 0; } clearTimeout(timer); timer = setTimeout(() => { timer = 0; if (!raf) raf = requestAnimationFrame(render); }, delay); return; }
    if (!raf && !timer) raf = requestAnimationFrame(render);
  }
  // パン・ズーム：今の絵を CSS で動かして合わせ、描き直しを予約
  function view() {
    if (!on) return;
    const mp = curMap(); if (!mp) return;
    if (fmap && fmap.cw === mp.cw && fmap.ch === mp.ch) {
      const s = mp.k / fmap.k, tx = mp.ox - fmap.ox * s, ty = mp.oy - fmap.oy * s;
      front.style.transform = Math.abs(s - 1) < 1e-9 && Math.abs(tx) < 1e-6 && Math.abs(ty) < 1e-6 ? '' : `translate(${tx}px,${ty}px) scale(${s})`;
    }
    if (job) { job.cancel = true; job = null; }
    schedule(st.ms < 30 ? 0 : 150);
  }
  // 中身が変わった（force：生地・下絵・下地・糸の太さなど、縫い目以外の変化）
  function mark(force) { if (!on) return; needScene = true; if (force) sceneSig = null; schedule(0); }
  // 表示の切り替え
  function mode() {
    const want = ok && S.view === 'real';
    if (want === on) { if (on) mark(false); return; }
    on = want; cv.classList.toggle('rv-on', on); front.classList.toggle('on', on);
    if (!on) { if (job) job.cancel = true; job = null; clearTimeout(timer); timer = 0; if (raf) cancelAnimationFrame(raf); raf = 0; fmap = null; return; }
    front.style.transform = ''; needScene = true; sceneSig = null; render();
  }
  // 縫いの再生：v 針目まで（null は再生していない）。進むときは前の続きだけを表に描き足す
  function sim(v) {
    if (!on) { simV = v; return; }
    const prev = simV; simV = v;
    if (v == null) { if (prev != null) schedule(0); return; }
    const mp = curMap();
    const same = fmap && mp && !job && !raf && !timer && fmap.k === mp.k && fmap.ox === mp.ox && fmap.oy === mp.oy && fmap.cw === mp.cw && fmap.ch === mp.ch && !front.style.transform;
    if (same && prev != null && simSrc === simParts && simScene && v >= simDrawn) {
      const sc = simScene; let i0 = 0, lo = 0, hi = sc.n;
      while (lo < hi) { const md = (lo + hi) >> 1; if (sc.nd[md] < simDrawn) lo = md + 1; else hi = md; } i0 = lo;
      atlas(mp.k * mp.dpr, thw()); sc.withBase = false;
      drawSegs(fctx, mp, sc, i0, sc.n, v, viewRect(mp, atl.w * 2)); simDrawn = v; return;
    }
    schedule(0);
  }

  // ---- 仕上がりの画像（PNG）：原寸より細かく（1mm = 30画素、約 760dpi） ----
  function exportPNG(pxPerMM = 30) {
    if (!R) { toast('縫い目がありません'); return null; }
    const sc = buildScene(); if (!sc.n) { toast('縫い目がありません'); return null; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < sc.n; i++) { const o = i * STRIDE, a = sc.a, xa = a[o], ya = a[o + 1], xb = xa + a[o + 2] * a[o + 4], yb = ya + a[o + 3] * a[o + 4]; x0 = Math.min(x0, xa, xb); y0 = Math.min(y0, ya, yb); x1 = Math.max(x1, xa, xb); y1 = Math.max(y1, ya, yb); }
    const pad = 40; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    let k = pxPerMM / MM; const maxSide = 7000; if (Math.max(x1 - x0, y1 - y0) * k > maxSide) k = maxSide / Math.max(x1 - x0, y1 - y0);
    const W = Math.ceil((x1 - x0) * k), H = Math.ceil((y1 - y0) * k), c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'), mp = { k, ox: -x0 * k, oy: -y0 * k, dpr: 1, cw: W, ch: H };
    const keep = atl; atl = null; atlas(k, thw());
    drawGround(ctx, { ...mp }, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    sc.withBase = baseOn(); drawAO(ctx, mp, sc, 0, sc.n, null, null); drawSegs(ctx, mp, sc, 0, sc.n, null, null);
    atl = keep;
    return c;
  }
  function savePNG() {
    toast('仕上がりの画像を作っています…');
    setTimeout(() => savePNG2(), 30);   // 通知を出してから重い処理に入る
  }
  function savePNG2() {
    const c = exportPNG(); if (!c) return;
    c.toBlob((b) => { if (!b) { toast('画像を作れませんでした'); return; } ES.store.download(b, ES.store.safeName(P.name) + '_仕上がり.png', 'image/png'); toast(`仕上がりの画像を保存しました（${c.width}×${c.height}画素）`); }, 'image/png');
  }

  // 表示の切り替えバーの「下絵」「下地」「糸の太さ」で描き直す（それぞれの元の処理はそのまま）
  $('#chkPhoto').addEventListener('change', () => mark(true));
  $('#chkBase').addEventListener('change', () => mark(true));
  $('#thw').addEventListener('input', () => mark(true));
  window.addEventListener('resize', () => { if (on) { fmap = null; schedule(0); } });

  return { mode, view, mark, sim, render, exportPNG, savePNG, on: () => on, state: () => ({ ...st, on, fmap, simV, simDrawn, busy: !!(job || raf || timer), transform: front.style.transform, atlasKey: atl && atl.key }) };
})();
