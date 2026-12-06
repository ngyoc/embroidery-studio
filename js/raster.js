// 画像（ピクセル）まわり：下絵の色で範囲を選ぶ、文字を形にする、範囲の輪郭をたどってパスにする
'use strict';
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;

  // ---- 下絵のピクセルを取り出す（長辺 maxSide ピクセルに縮める） ----
  const cache = { id: null, data: null };
  function underlayPixels(u, maxSide = 1000) {
    if (cache.id === u.id && cache.data) return Promise.resolve(cache.data);
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        const data = { w, h, px: x.getImageData(0, 0, w, h).data };
        cache.id = u.id; cache.data = data; resolve(data);
      };
      img.onerror = () => reject(new Error('下絵の画像を読めませんでした'));
      img.src = u.src;
    });
  }
  // 作品の座標 ↔ 下絵のピクセル
  const toPx = (u, d, p) => [(p[0] - u.x) / u.w * d.w, (p[1] - u.y) / u.h * d.h];
  const fromPx = (u, d) => (p) => [u.x + p[0] / d.w * u.w, u.y + p[1] / d.h * u.h];

  // 色の近さ（Lab の距離。人の目の感じ方に近い）
  function toLab(r, g, b) {
    const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
    const R = f(r), Gg = f(g), B = f(b);
    let x = (R * 0.4124 + Gg * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + Gg * 0.7152 + B * 0.0722, z = (R * 0.0193 + Gg * 0.1192 + B * 0.9505) / 1.08883;
    const t = (v) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116; x = t(x); y = t(y); z = t(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // クリックした色に近いピクセルの範囲（contiguous=true ならつながった所だけ）
  function colorMask(d, sx, sy, tol, contiguous) {
    const { w, h, px } = d, N = w * h, mask = new Uint8Array(N);
    sx = Math.max(0, Math.min(w - 1, Math.round(sx))); sy = Math.max(0, Math.min(h - 1, Math.round(sy)));
    const i0 = (sy * w + sx) * 4, ref = toLab(px[i0], px[i0 + 1], px[i0 + 2]);
    const labs = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const l = toLab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]); labs[i * 3] = l[0]; labs[i * 3 + 1] = l[1]; labs[i * 3 + 2] = l[2]; }
    const near = (i) => { const a = labs[i * 3] - ref[0], b = labs[i * 3 + 1] - ref[1], c = labs[i * 3 + 2] - ref[2]; return a * a + b * b + c * c <= tol * tol; };
    if (!contiguous) { for (let i = 0; i < N; i++) if (near(i)) mask[i] = 1; }
    else {
      const st = [sy * w + sx]; mask[st[0]] = 1;
      while (st.length) {
        const i = st.pop(), x = i % w, y = (i - x) / w;
        const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
        for (const j of nb) if (j >= 0 && !mask[j] && near(j)) { mask[j] = 1; st.push(j); }
      }
    }
    return mask;
  }
  function avgColor(d, mask) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < mask.length; i++) if (mask[i]) { r += d.px[i * 4]; g += d.px[i * 4 + 1]; b += d.px[i * 4 + 2]; n++; }
    return n ? [r / n, g / n, b / n] : [0, 0, 0];
  }
  // 範囲の整理：穴を埋める・小さいかけらを消す・ごま塩を均す
  function cleanMask(mask, w, h, opt = {}) {
    let m = mask;
    if (opt.smooth) { // 多数決（3x3）を1回
      const o = new Uint8Array(m.length);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) s += m[Y * w + X]; } o[y * w + x] = s >= 5 ? 1 : 0; }
      m = o;
    }
    const comps = (val) => { // val のピクセルのつながりごとに処理
      const seen = new Uint8Array(m.length), out = [];
      for (let i = 0; i < m.length; i++) {
        if (m[i] !== val || seen[i]) continue;
        const st = [i], list = []; seen[i] = 1; let edge = false;
        while (st.length) { const k = st.pop(); list.push(k); const x = k % w, y = (k - x) / w; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
          for (const j of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, y > 0 ? k - w : -1, y < h - 1 ? k + w : -1]) if (j >= 0 && !seen[j] && m[j] === val) { seen[j] = 1; st.push(j); } }
        out.push({ list, edge });
      }
      return out;
    };
    if (opt.minArea) for (const c of comps(1)) if (c.list.length < opt.minArea) c.list.forEach((k) => { m[k] = 0; });
    if (opt.fillHoles) for (const c of comps(0)) if (!c.edge && (opt.fillHoles === true || c.list.length < opt.fillHoles)) c.list.forEach((k) => { m[k] = 1; });
    return m;
  }

  // ---- 範囲の輪郭をたどる ----
  // ピクセルの境目の辺を、内側が左になる向きでつなぎ、閉じた折れ線（ピクセルの角の座標）を返す
  function traceMask(m, w, h) {
    const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h) ? m[y * w + x] : 0;
    const out = new Map(); // "x,y" → [次の点…]
    const add = (x1, y1, x2, y2) => { const k = x1 + ',' + y1; if (!out.has(k)) out.set(k, []); out.get(k).push([x2, y2]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      if (!at(x, y - 1)) add(x, y, x + 1, y);           // 上の辺（右向き）
      if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);   // 右の辺（下向き）
      if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);   // 下の辺（左向き）
      if (!at(x - 1, y)) add(x, y + 1, x, y);           // 左の辺（上向き）
    }
    const loops = [];
    for (const [k0, list0] of out) {
      while (list0.length) {
        const start = k0.split(',').map(Number), loop = [start];
        let prev = start, cur = list0.pop(), guard = 0;
        while (guard++ < 4e6) {
          const k = cur[0] + ',' + cur[1];
          if (k === k0) break;
          loop.push(cur);
          const nx = out.get(k); if (!nx || !nx.length) break;
          // 分かれ道（斜めにだけ接する所）では右に曲がる方を選び、別の輪に分ける
          let pick = 0;
          if (nx.length > 1) { const dx = cur[0] - prev[0], dy = cur[1] - prev[1];
            pick = nx.findIndex((q) => (q[0] - cur[0]) === -dy && (q[1] - cur[1]) === dx); if (pick < 0) pick = 0; }
          prev = cur; cur = nx.splice(pick, 1)[0];
        }
        if (loop.length >= 4) loops.push(loop);
      }
    }
    return loops;
  }
  // 輪郭（ピクセル座標）を作品のパスに：直線の並びを間引き、なめらかにする
  function loopsToPaths(loops, map, tolPx, smooth, minAreaPx = 6) {
    const paths = [];
    for (const lp of loops) {
      if (Math.abs(G.ringArea(lp)) < minAreaPx) continue;
      // 階段状のギザギザを均してから間引く
      const N = lp.length, avg = lp.map((p, i) => { const a = lp[(i - 1 + N) % N], b = lp[(i + 1) % N]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
      let pts = G.simplifyRing(avg, tolPx);
      if (pts.length < 3) continue;
      pts = pts.map(map);
      paths.push(smooth ? G.smoothPath(pts, true, smooth) : { closed: true, nodes: pts.map(([x, y]) => G.mkNode(x, y)) });
    }
    return paths;
  }

  // ---- 文字を形にする（ブラウザで描いて輪郭をたどる。日本語や PC のフォントも使える） ----
  // 円に沿わせる（arc: 'top' 円の上側を左から右へ・文字は外向き ／ 'bottom' 円の下側を左から右へ・文字は内向き）
  // x, y は文字の並びの真ん中の、ベースライン上の点。radius は円の半径（mm）
  function arcTextPaths(t) {
    const fontPx = 240, text = String(t.text || '').replace(/\n/g, ' ');
    const font = `${t.bold ? 'bold ' : ''}${t.italic ? 'italic ' : ''}${fontPx}px ${quoteFont(t.font)}`;
    const k = t.size * 10 / fontPx, sp = (t.spacing || 0) * 10, R = Math.max(5, t.radius || 30) * 10, top = t.arc !== 'bottom';
    const mc = document.createElement('canvas').getContext('2d'); mc.font = font;
    const chars = [...text], ws = chars.map((ch) => mc.measureText(ch).width * k), L = ws.reduce((a, w) => a + w, 0) + sp * Math.max(0, chars.length - 1);
    const C = top ? [t.x, t.y + R] : [t.x, t.y - R], out = [], S2 = Math.ceil(fontPx * 1.6), base = Math.round(fontPx * 1.2), left = Math.round(fontPx * 0.3);
    let s = -L / 2;
    chars.forEach((ch, i) => {
      const w = ws[i], sc = s + w / 2; s += w + sp; if (!ch.trim()) return;
      const c = document.createElement('canvas'); c.width = S2; c.height = S2;
      const x = c.getContext('2d', { willReadFrequently: true }); x.font = font; x.fillStyle = '#000'; x.textBaseline = 'alphabetic'; x.fillText(ch, left, base);
      const d = x.getImageData(0, 0, S2, S2).data, m = new Uint8Array(S2 * S2); for (let j = 0; j < m.length; j++) m[j] = d[j * 4 + 3] > 127 ? 1 : 0;
      const a = sc / R, cw = w / k;
      // u：文字の中心からの横のずれ、v：ベースラインからの高さ（上がマイナス）
      const map = top
        ? ([px, py]) => { const u = (px - left - cw / 2) * k, v = (py - base) * k, n = [Math.sin(a), -Math.cos(a)], tg = [Math.cos(a), Math.sin(a)]; return [C[0] + n[0] * (R - v) + tg[0] * u, C[1] + n[1] * (R - v) + tg[1] * u]; }
        : ([px, py]) => { const u = (px - left - cw / 2) * k, v = (py - base) * k, n = [Math.sin(a), Math.cos(a)], tg = [Math.cos(a), -Math.sin(a)]; return [C[0] + n[0] * (R + v) + tg[0] * u, C[1] + n[1] * (R + v) + tg[1] * u]; };
      out.push(...loopsToPaths(traceMask(m, S2, S2), map, 0.9, 0.6, 20));
    });
    return out;
  }
  function textPaths(t) {
    if (t.arc === 'top' || t.arc === 'bottom') return arcTextPaths(t);
    const fontPx = 240, lines = String(t.text || '').split('\n');
    const font = `${t.bold ? 'bold ' : ''}${t.italic ? 'italic ' : ''}${fontPx}px ${quoteFont(t.font)}`;
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); x.font = font;
    const sp = (t.spacing || 0) / Math.max(0.1, t.size) * fontPx; // 字間（mm）をピクセルに
    const widthOf = (s) => [...s].reduce((a, ch) => a + x.measureText(ch).width + sp, -sp);
    const lineH = fontPx * (t.lineHeight || 1.25), W = Math.ceil(Math.max(1, ...lines.map(widthOf)) + fontPx * 0.4), H = Math.ceil(lineH * lines.length + fontPx * 0.4);
    if (W * H > 12e6) throw new Error('文字が多すぎます');
    c.width = W; c.height = H; x.font = font; x.fillStyle = '#000'; x.textBaseline = 'alphabetic';
    if (t.vertical) {
      // 縦書き：1行を1列にして、右の列から左へ。文字は上から下へ（1文字の高さ＝フォントの大きさ）
      const colW = fontPx * (t.lineHeight || 1.25), rowH = fontPx * 1.0 + sp, n = Math.max(1, ...lines.map((s) => [...s].length));
      c.width = Math.ceil(colW * lines.length + fontPx * 0.4); c.height = Math.ceil(rowH * n + fontPx * 0.4);
      if (c.width * c.height > 12e6) throw new Error('文字が多すぎます');
      x.font = font; x.fillStyle = '#000'; x.textBaseline = 'alphabetic'; x.textAlign = 'center';
      lines.forEach((s, li) => { const cx = c.width - fontPx * 0.2 - colW * (li + 0.5); [...s].forEach((ch, ci) => x.fillText(ch, cx, fontPx * 0.2 + fontPx * 0.88 + ci * rowH)); });
    } else
    lines.forEach((s, li) => { let px = fontPx * 0.2 + (t.align === 'left' ? 0 : t.align === 'right' ? (W - fontPx * 0.4 - widthOf(s)) : (W - fontPx * 0.4 - widthOf(s)) / 2);
      for (const ch of s) { x.fillText(ch, px, fontPx * 0.2 + fontPx * 0.95 + li * lineH); px += x.measureText(ch).width + sp; } });
    const W2 = c.width, H2 = c.height;
    const d = x.getImageData(0, 0, W2, H2).data, m = new Uint8Array(W2 * H2);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    const k = t.size * 10 / fontPx; // 1ピクセル = k（0.1mm）。size は文字の大きさ（mm）
    const map = ([px2, py]) => [t.x + (px2 - W2 / 2) * k, t.y + (py - H2 / 2) * k];
    return loopsToPaths(traceMask(m, W2, H2), map, 0.9, 0.6, 20);
  }
  const quoteFont = (f) => (f || 'sans-serif').split(',').map((s) => s.trim()).map((s) => /^["']|^(serif|sans-serif|monospace|cursive)$/.test(s) ? s : `"${s}"`).join(',');

  // ---- このPCで使えるフォントの一覧（見つからなければ代表的なもの） ----
  const CANDIDATES = ['Hiragino Maru Gothic ProN', 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Hiragino Mincho ProN', 'YuGothic', 'Yu Gothic', 'YuMincho', 'Meiryo', 'MS Gothic',
    'Noto Sans JP', 'Klee', 'Toppan Bunkyu Mincho', 'Arial', 'Arial Rounded MT Bold', 'Helvetica', 'Helvetica Neue', 'Avenir', 'Avenir Next', 'Futura', 'Gill Sans', 'Georgia',
    'Times New Roman', 'Baskerville', 'Didot', 'Optima', 'Verdana', 'Trebuchet MS', 'Courier New', 'American Typewriter', 'Marker Felt', 'Chalkboard SE', 'Comic Sans MS', 'Copperplate', 'Impact', 'Snell Roundhand', 'Brush Script MT'];
  function availableFonts() {
    const c = document.createElement('canvas').getContext('2d'), sample = 'mmmmmmmmmmlliあいう漢字WQ', base = {};
    for (const f of ['monospace', 'serif', 'sans-serif']) { c.font = `40px ${f}`; base[f] = c.measureText(sample).width; }
    return CANDIDATES.filter((f) => ['monospace', 'serif', 'sans-serif'].some((g) => { c.font = `40px "${f}",${g}`; return c.measureText(sample).width !== base[g]; }));
  }

  ES.raster = { underlayPixels, toPx, fromPx, colorMask, avgColor, cleanMask, traceMask, loopsToPaths, textPaths, availableFonts, quoteFont };
})(typeof window !== 'undefined' ? window : globalThis);
