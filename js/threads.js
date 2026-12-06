// ブラザー刺繍糸（家庭用）の色表
// 糸番号と和名：ブラザー公式「糸色情報」（Artspira 向け、61色）
// PEC 番号：PEC パレットの英名と公式一覧の英名の一致で対応づけ（調査資料 03 の 7-6）
// RGB：PEC パレット（js/pes.js の PEC_PALETTE）の値を使う。307 リネンだけは PEC に無いので近い色の番号にする
(function (root) {
  const ES = root.ES = root.ES || {};
  // [糸番号, 和名, PEC番号]
  const LIST = [
    ['001', 'シロ', 29], ['005', 'ギン', 16], ['007', 'アイイロ', 1], ['010', 'クリームイロ', 18], ['017', 'ミズイロ', 53],
    ['019', 'ソライロ', 32], ['027', 'ワカバイロ', 61], ['030', 'シュイロ', 28], ['058', 'コイコゲチャ', 24], ['070', 'アオムラサキ', 4],
    ['079', 'サーモンピンク', 27], ['085', 'ピンク', 43], ['086', 'コイピンク', 25], ['107', 'マゼンダ', 51], ['124', 'モモイロ', 42],
    ['126', 'ダイダイイロ', 33], ['202', 'レモンイロ', 60], ['205', 'キイロ', 13], ['206', 'ヤマブキイロ', 58], ['208', 'オレンジ', 12],
    ['209', 'マンダリン', 52], ['214', 'オウドイロ', 11], ['307', 'ハダイロ', 0], ['323', 'コゲチャ', 26], ['328', 'チャキン', 15],
    ['330', 'クチバイロ', 17], ['333', 'ベニカバイロ', 49], ['337', 'アカチャイロ', 6], ['339', 'チャイロ', 36], ['348', 'ツチイロ', 35],
    ['399', 'ハイイロ', 40], ['405', 'アオ', 2], ['406', 'グンジョウイロ', 21], ['415', 'ナンドイロ', 38], ['420', 'ライトブルー', 59],
    ['502', 'エメラルドグリーン', 10], ['507', 'ミドリ', 54], ['509', 'トキワイロ', 37], ['513', 'キミドリ', 14], ['515', 'モスグリーン', 56],
    ['517', 'ハイミドリ', 41], ['519', 'マツバイロ', 50], ['534', 'アオミドリ', 3], ['542', 'セイジイロ', 31], ['607', 'フジムラサキ', 46],
    ['612', 'ウスムラサキ', 9], ['613', 'スミレイロ', 30], ['614', 'ムラサキ', 55], ['620', 'アカムラサキ', 7], ['704', 'グレー', 19],
    ['707', 'コイグレー', 23], ['804', 'フジイロ', 45], ['807', 'ベニイロ', 48], ['808', 'フカミドリ', 44], ['810', 'ウスアカムラサキ', 8],
    ['812', 'タマゴイロ', 34], ['817', 'ネズミイロ', 39], ['843', 'ベージュ', 47], ['869', 'コイアカムラサキ', 22], ['800', 'アカ', 5],
    ['900', 'クロ', 20],
  ];
  const LINEN_RGB = [253, 217, 222]; // 307 ハダイロ（PEC に無い。肌色系の近似）
  const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  function build() {
    const pal = ES.pes && ES.pes.PEC_PALETTE;
    const rgbOf = (pec) => { const p = pal && pal.find((x) => x.pec === pec); return p ? p.rgb.slice() : [128, 128, 128]; };
    return LIST.map(([no, nm, pec]) => {
      let rgb = pec ? rgbOf(pec) : LINEN_RGB.slice();
      if (!pec) pec = ES.pes ? ES.pes.nearestPec(rgb) : 1;
      return { no, nm, pec, rgb, hex: hex(rgb) };
    }).sort((a, b) => a.no.localeCompare(b.no));
  }
  const THREADS = build();
  // アップリケ用の特別色（刺しゅうPRO の［アップリケピース］［アップリケノイチ］［アップリケ］にあたる）
  // ミシンの画面に「アップリケ」と出る PEC 64。縫う前の確認で見分けやすいよう、画面の色だけ変えている
  THREADS.push({ no: 'APPP', nm: 'アップリケ：布の切り取り線', pec: 64, rgb: [255, 226, 160], hex: '#FFE2A0', special: true });
  THREADS.push({ no: 'APP', nm: 'アップリケ：置く位置', pec: 64, rgb: [255, 200, 200], hex: '#FFC8C8', special: true });
  THREADS.push({ no: 'APPT', nm: 'アップリケ：仮止め', pec: 64, rgb: [240, 160, 190], hex: '#F0A0BE', special: true });
  const TH = Object.fromEntries(THREADS.map((t) => [t.no, t]));
  // 色の近さは Lab の色差（人の目の感じ方に近い）で測る
  function toLab([r, g, b]) {
    const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
    const R = f(r), Gg = f(g), B = f(b);
    let x = (R * 0.4124 + Gg * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + Gg * 0.7152 + B * 0.0722, z = (R * 0.0193 + Gg * 0.1192 + B * 0.9505) / 1.08883;
    const t = (v) => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116; x = t(x); y = t(y); z = t(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // 色の差：CIEDE2000（人の目の感じ方にいちばん近いとされる式）。暗い紺や茶が、灰色ではなく色みの近い糸になる
  function de2000(l1, l2) {
    const [L1, a1, b1] = l1, [L2, a2, b2] = l2, rad = Math.PI / 180, deg = 180 / Math.PI;
    const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2, G7 = Cm ** 7 / (Cm ** 7 + 25 ** 7), Gf = 0.5 * (1 - Math.sqrt(G7));
    const a1p = a1 * (1 + Gf), a2p = a2 * (1 + Gf), C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const h = (a, b) => { if (!a && !b) return 0; const v = Math.atan2(b, a) * deg; return v < 0 ? v + 360 : v; };
    const h1p = h(a1p, b1), h2p = h(a2p, b2), dLp = L2 - L1, dCp = C2p - C1p;
    let dhp = 0; if (C1p * C2p) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(dhp / 2 * rad), Lm = (L1 + L2) / 2, Cmp = (C1p + C2p) / 2;
    let hm = h1p + h2p; if (C1p * C2p) { if (Math.abs(h1p - h2p) > 180) hm += hm < 360 ? 360 : -360; hm /= 2; }
    const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
    const SL = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cmp, SH = 1 + 0.015 * Cmp * T;
    const dTh = 30 * Math.exp(-(((hm - 275) / 25) ** 2)), RC = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7)), RT = -RC * Math.sin(2 * dTh * rad);
    return (dLp / SL) ** 2 + (dCp / SC) ** 2 + (dHp / SH) ** 2 + RT * (dCp / SC) * (dHp / SH);
  }
  // RGB から一番近い糸（アップリケ用の特別色は選ばない）
  function nearest(rgb) {
    const L = toLab(rgb); let best = null, bd = Infinity;
    for (const t of THREADS) { if (t.special) continue; if (!t.lab) t.lab = toLab(t.rgb); const d = de2000(L, t.lab); if (d < bd) { bd = d; best = t; } }
    return best;
  }
  ES.threads = { THREADS, TH, nearest, hex, toLab };
})(typeof window !== 'undefined' ? window : globalThis);
