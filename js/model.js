// データの形・初期値・見本データ・作業データの読み書き
// 座標は 0.1mm 単位で、刺繍枠の中心が (0, 0)。
(function (root) {
  const ES = root.ES = root.ES || {};
  const G = ES.geom;

  const FORMAT = 'embroidery-studio';
  const FORMAT_VERSION = 1;

  // 縫い方ごとの初期値（調査資料 03 第9章の推奨値）
  const DEF = {
    fill: { type: 'tatami', density: 0.20, len: 4.0, stagger: '1/4', satinFlow: 'dirs' },   // v0.25.1：面のサテンは「向き線どおり」から始める（形に沿うサテンは作り直し中。ユーザーの決定 2026-11-17）   // v0.21：間隔 0.40 → 0.20（ブラザー系の配布データは 0.17〜0.20mm。ユーザーの決定 2026-11-13）
    column: { type: 'satin', density: 0.40, width: 3.0, len: 2.5 },
    line: { type: 'run', len: 2.5, reps: 3, width: 2.0 },
    punch: { type: 'tatami', density: 0.20, len: 4.0, stagger: '1/4' },
    feed: { type: 'feed' },
    stitch: { type: 'stitch' },   // 読み込んだ縫い目（PES など）。st に針の点の並び（run の配列）
    text: { type: 'satin', density: 0.40, len: 2.0, text: 'Text', font: 'Hiragino Maru Gothic ProN', size: 10, spacing: 0.3, bold: true, align: 'center', x: 0, y: 0 },
  };
  const COMMON = { symStitch: 'auto', motif: 'm-diamond', motifSize: 6, motifGap: 1, overlap: false, pull: 0, ul: 'auto', ulInset: 0.3, tieIn: true, tieOut: true, trim: 'auto', start: 'auto', maxLen: 7, minLen: 0.3, shorten: 15, pin: null, vis: true };
  let seq = 1;
  const newId = () => 'b' + Date.now().toString(36) + (seq++).toString(36);
  function makeBlock(kind, props = {}) {
    return { id: newId(), nm: '', kind, c: '209', paths: [], dirs: null, pins: null, ...COMMON, ...DEF[kind], ...props };
  }

  // 簡易の SVG パス文字列（M L C Z のみ・絶対座標）→ サブパス
  function parseD(d) {
    const tk = d.match(/[MLCZ]|-?\d*\.?\d+/gi), out = []; let i = 0, cmd = '', cur = null;
    const n = () => +tk[i++];
    while (i < tk.length) {
      if (/[A-Za-z]/.test(tk[i])) { cmd = tk[i++].toUpperCase(); if (cmd === 'Z') { if (cur) { cur.closed = true; const a = cur.nodes[0], z = cur.nodes[cur.nodes.length - 1]; if (cur.nodes.length > 1 && Math.hypot(a.x - z.x, a.y - z.y) < 0.01) { a.ix = z.ix; a.iy = z.iy; cur.nodes.pop(); } } continue; } }
      if (cmd === 'M') { cur = { closed: false, nodes: [G.mkNode(n(), n())] }; out.push(cur); cmd = 'L'; }
      else if (cmd === 'L') cur.nodes.push(G.mkNode(n(), n()));
      else if (cmd === 'C') { const x1 = n(), y1 = n(), x2 = n(), y2 = n(), x = n(), y = n(), last = cur.nodes[cur.nodes.length - 1];
        last.ox = x1; last.oy = y1; const nd = G.mkNode(x, y); nd.ix = x2; nd.iy = y2; cur.nodes.push(nd); }
      else i++;
    }
    return out;
  }
  const move = (paths, dx, dy) => { paths.forEach((p) => G.transformPath(p, ([x, y]) => [x + dx, y + dy])); return paths; };
  const P = (d) => move(parseD(d), -500, -500);
  const D = (arr) => arr.map((g) => g.map(([x, y]) => [x - 500, y - 500]));
  const circle = (cx, cy, r) => [G.ellipsePath(cx - 500, cy - 500, r, r)];

  // 見本：鳥のワッペン（8cm）。面のサテンは「向き線どおり」（v0.23 で初期値が「形に沿う」になったが、マニュアルの写真と見た目をそろえる）
  function sampleBird() {
    const B = (kind, props) => makeBlock(kind, props);
    return [
      B('fill', { nm: '背景', c: '843', paths: circle(500, 500, 400), dirs: D([[[200, 800], [350, 650], [650, 350], [800, 200]]]) }),
      B('column', { nm: '枝', c: '323', paths: P('M190,640 C330,600 560,650 800,590'), width: 3.0 }),
      B('fill', { nm: '葉（左）', type: 'satin', satinFlow: 'dirs', c: '509', paths: P('M340,628 C303,675 316,724 360,744 C382,706 380,662 340,628Z'), dirs: D([[[300, 650], [330, 660], [360, 690], [390, 700]]]) }),
      B('fill', { nm: '葉（右）', type: 'satin', satinFlow: 'dirs', c: '509', paths: P('M650,622 C694,644 728,690 714,738 C672,722 648,682 650,622Z'), dirs: D([[[640, 700], [670, 690], [700, 665], [730, 650]]]) }),
      B('line', { nm: '足', type: 'triple', c: '323', paths: P('M500,606 L494,638 M566,600 L568,632') }),
      B('fill', { nm: '体', c: '209', paths: P('M350,470 C350,390 420,340 490,345 C570,350 620,400 650,450 L790,410 L745,500 C710,580 620,612 520,612 C420,612 352,560 350,470Z'),
        dirs: D([[[316, 404], [430, 282], [640, 316], [812, 388]], [[318, 566], [470, 690], [680, 650], [812, 476]]]) }),
      B('fill', { nm: 'おなか', c: '010', paths: P('M378,540 C420,594 520,606 606,580 C556,560 470,552 378,540Z'), dirs: D([[[360, 520], [447, 540], [533, 560], [620, 580]]]) }),
      B('fill', { nm: '羽', type: 'satin', satinFlow: 'dirs', c: '337', paths: P('M478,440 C540,418 622,440 672,490 C622,522 540,526 480,500 C458,482 460,452 478,440Z'), dirs: D([[[520, 380], [540, 447], [560, 513], [580, 580]]]) }),
      B('fill', { nm: 'くちばし', type: 'satin', satinFlow: 'dirs', c: '214', paths: P('M358,438 L292,462 L360,488Z'), dirs: D([[[325, 420], [325, 450], [325, 480], [325, 510]]]) }),
      B('fill', { nm: '目', c: '900', paths: circle(414, 428, 16), len: 2.0, dirs: D([[[390, 428], [406, 428], [422, 428], [438, 428]]]) }),
      B('column', { nm: 'ふち', c: '007', paths: circle(500, 500, 400), width: 3.6, pin: 'last' }),
    ];
  }

  // 組み込みの「模様の元」。幅1・高さ1の箱（中心が 0,0）に入る折れ線。線の模様は左端(-0.5,0)から右端(0.5,0)へつながるように作る
  const arc = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const MOTIFS = [
    { id: 'm-diamond', nm: 'ひし形', builtin: true, lines: [[[-0.5, 0], [0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]]] },
    { id: 'm-scale', nm: 'うろこ', builtin: true, lines: [arc(16, (t) => [-0.5 + t, -Math.sin(t * Math.PI) * 0.5 + 0.25])] },
    { id: 'm-wave', nm: '波', builtin: true, lines: [arc(24, (t) => [-0.5 + t, -Math.sin(t * Math.PI * 2) * 0.35])] },
    { id: 'm-zigzag', nm: 'ジグザグ', builtin: true, lines: [[[-0.5, 0], [-0.25, -0.4], [0.25, 0.4], [0.5, 0]]] },
    { id: 'm-star', nm: '星', builtin: true, lines: [arc(10, (t) => { const a = -Math.PI / 2 + t * Math.PI * 2, r = Math.round(t * 10) % 2 ? 0.2 : 0.5; return [Math.cos(a) * r, Math.sin(a) * r]; })] },
    { id: 'm-heart', nm: 'ハート', builtin: true, lines: [arc(32, (t) => { const a = t * Math.PI * 2, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); return [x / 34, -y / 34 - 0.05]; })] },
    { id: 'm-leaf', nm: '葉', builtin: true, lines: [arc(20, (t) => { const a = t * Math.PI * 2; return [-Math.cos(a) * 0.5, Math.sin(a) * 0.22 * (1 - Math.cos(a) ** 2) * 2]; }), [[-0.5, 0], [0.5, 0]]] },
    { id: 'm-cross', nm: '十字', builtin: true, lines: [[[-0.4, 0], [0.4, 0]], [[0, -0.4], [0, 0.4]]] },
  ];
  function newProject(opts = {}) {
    return { format: FORMAT, version: FORMAT_VERSION, name: opts.name || 'DESIGN', fabric: opts.fabric || 'cotton', hoop: opts.hoop || '100',
      underlay: null, blocks: opts.blocks || [], syms: opts.syms || [], guides: opts.guides || [], motifs: opts.motifs || [], symAuto: null,
      hideUnder: opts.hideUnder != null ? opts.hideUnder : true, underMargin: opts.underMargin != null ? opts.underMargin : 0.5,   // 見えている形のとおりに縫う（重なった下は縫わない）・境目を重ねる幅 mm
      autoSatin: opts.autoSatin != null ? !!opts.autoSatin : false,   // v0.25.1：初めはオフ（形に沿うサテンを作り直すまで）
      autoSatinW: opts.autoSatinW > 0 ? opts.autoSatinW : 9,   // v0.25：細い面はサテンで作る（これから作る面にだけ効く）・幅の上限 mm
      minLen03: true, updated: Date.now() };
  }
  // 作業データの検査（読み込み時）。足りない項目は初期値で埋める
  function normalizeProject(p) {
    if (!p || p.format !== FORMAT) throw new Error('刺繍スタジオの作業データではありません');
    if (p.version > FORMAT_VERSION) throw new Error('新しい版のツールで保存された作業データです。ツールを最新にしてください');
    const out = newProject(p);
    out.underlay = p.underlay || null; out.syms = p.syms || []; out.guides = p.guides || []; out.symAuto = p.symAuto || null; out.motifs = p.motifs || [];
    // v0.15：前の版の作業データも「見えている形のとおりに縫う」をオン（ユーザーの決定 2026-10-13）
    out.fabColor = p.fabColor || null; out.sewOrder = Array.isArray(p.sewOrder) ? p.sewOrder : null; out.hideUnder = p.hideUnder != null ? p.hideUnder : true; out.ghostCover = p.ghostCover != null ? p.ghostCover : true; out.underMargin = p.underMargin != null ? p.underMargin : 0.5;
    // v0.22：satinFlow の無い前の作業データの面は 'dirs'（向き線どおり）にして、縫い目を変えない
    out.blocks = (p.blocks || []).map((b) => ({ ...COMMON, ...DEF[b.kind], ...(b.kind === 'fill' && b.satinFlow == null ? { satinFlow: 'dirs' } : null), ...b }));
    // v0.20：「短い針を省く」の初期値を 0.1mm → 0.3mm に（配布されている業務用データには 0.25mm 未満の針が無い）。前の初期値のままのブロックだけ直す（1回だけ）
    if (!p.minLen03) out.blocks.forEach((b) => { if (b.minLen === 0.1) b.minLen = 0.3; });
    out.minLen03 = true;
    // v0.14：縫い方は対称ごとの設定に。前の版でブロックごとに入れていた値が全部同じなら、対称の設定へ移す
    out.syms.forEach((s) => { if (s.stitch) return; const ms = [...new Set(out.blocks.filter((b) => b.sym === s.id).map((b) => b.symStitch || 'auto'))]; if (ms.length === 1 && ms[0] !== 'auto') s.stitch = ms[0]; });
    return out;
  }

  ES.model = { MOTIFS, FORMAT, FORMAT_VERSION, DEF, COMMON, makeBlock, newId, parseD, sampleBird, newProject, normalizeProject };
})(typeof window !== 'undefined' ? window : globalThis);
