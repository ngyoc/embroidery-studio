/*
 * pes.js : ブラザー PES（v1, #PES0001）+ PEC の書き出し
 *
 * 出典: pyembroidery（MIT License, https://github.com/EmbroidePy/pyembroidery ）からの移植。
 *   - PesWriter.py      : PES v1 ヘッダー、CEmbOne / CSewSeg ブロック
 *   - PecWriter.py      : PEC ヘッダー、縫い目コマンドの符号化
 *   - PecGraphics.py    : PEC サムネイル（48x38 の 1bit 画像）
 *   - EmbThreadPec.py   : PEC 64 色パレット
 *   - EmbThread.py      : 色の距離（red mean）、build_unique_palette
 *   - EmbEncoder.py     : 書き出し前の正規化（Transcoder）
 *   - EmbPattern.py     : bounds / get_as_command_blocks などの補助
 * pyembroidery 1.5.1 の write_pes（既定設定 = v1）とバイト単位で同じ出力になるように書いている。
 * 一致の確認は tests/pes/run.sh で行う。
 *
 * Copyright (c) 2018 Tatarize (pyembroidery), MIT License.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software
 * and associated documentation files, to deal in the Software without restriction, subject to
 * the above copyright notice and this permission notice being included in all copies.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 *
 * 座標は 0.1mm 単位、Y は下向き（画面と同じ）。PEC も Y 下向きのまま書く。
 *
 * 使い方:
 *   const bytes = ES.pes.write({ name: 'HELLO', colors: [ { rgb: [254,158,50], runs: [[[0,0],[30,0],[30,30]]] } ] });
 *   const list  = ES.pes.toStitchList(design);   // [[x, y, cmd], ...] cmd は ES.pes.CMD の値
 */
(function (root) {
  'use strict';
  const ES = root.ES = root.ES || {};

  // ------------------------------------------------------------------
  // 定数（EmbConstant.py / PesWriter.py / PecWriter.py）
  // ------------------------------------------------------------------
  const STITCH = 0;
  const JUMP = 1;
  const TRIM = 2;
  const STOP = 3;
  const END = 4;
  const COLOR_CHANGE = 5;
  const COMMAND_MASK = 0xFF;

  const MAX_JUMP_DISTANCE = 2047;
  const MAX_STITCH_DISTANCE = 2047;
  const NEEDLE_COUNT = 5; // Transcoder の既定値

  const MASK_07_BIT = 0x7F;
  const JUMP_CODE = 0x10;
  const TRIM_CODE = 0x20;
  const PEC_ICON_WIDTH = 48;
  const PEC_ICON_HEIGHT = 38;

  // ------------------------------------------------------------------
  // PEC 64 色パレット（EmbThreadPec.py の値そのまま）
  // ------------------------------------------------------------------
  const PEC_RAW = [
    [14, 31, 124, 'Prussian Blue'],
    [10, 85, 163, 'Blue'],
    [0, 135, 119, 'Teal Green'],
    [75, 107, 175, 'Cornflower Blue'],
    [237, 23, 31, 'Red'],
    [209, 92, 0, 'Reddish Brown'],
    [145, 54, 151, 'Magenta'],
    [228, 154, 203, 'Light Lilac'],
    [145, 95, 172, 'Lilac'],
    [158, 214, 125, 'Mint Green'],
    [232, 169, 0, 'Deep Gold'],
    [254, 186, 53, 'Orange'],
    [255, 255, 0, 'Yellow'],
    [112, 188, 31, 'Lime Green'],
    [186, 152, 0, 'Brass'],
    [168, 168, 168, 'Silver'],
    [125, 111, 0, 'Russet Brown'],
    [255, 255, 179, 'Cream Brown'],
    [79, 85, 86, 'Pewter'],
    [0, 0, 0, 'Black'],
    [11, 61, 145, 'Ultramarine'],
    [119, 1, 118, 'Royal Purple'],
    [41, 49, 51, 'Dark Gray'],
    [42, 19, 1, 'Dark Brown'],
    [246, 74, 138, 'Deep Rose'],
    [178, 118, 36, 'Light Brown'],
    [252, 187, 197, 'Salmon Pink'],
    [254, 55, 15, 'Vermilion'],
    [240, 240, 240, 'White'],
    [106, 28, 138, 'Violet'],
    [168, 221, 196, 'Seacrest'],
    [37, 132, 187, 'Sky Blue'],
    [254, 179, 67, 'Pumpkin'],
    [255, 243, 107, 'Cream Yellow'],
    [208, 166, 96, 'Khaki'],
    [209, 84, 0, 'Clay Brown'],
    [102, 186, 73, 'Leaf Green'],
    [19, 74, 70, 'Peacock Blue'],
    [135, 135, 135, 'Gray'],
    [216, 204, 198, 'Warm Gray'],
    [67, 86, 7, 'Dark Olive'],
    [253, 217, 222, 'Flesh Pink'],
    [249, 147, 188, 'Pink'],
    [0, 56, 34, 'Deep Green'],
    [178, 175, 212, 'Lavender'],
    [104, 106, 176, 'Wisteria Violet'],
    [239, 227, 185, 'Beige'],
    [247, 56, 102, 'Carmine'],
    [181, 75, 100, 'Amber Red'],
    [19, 43, 26, 'Olive Green'],
    [199, 1, 86, 'Dark Fuchsia'],
    [254, 158, 50, 'Tangerine'],
    [168, 222, 235, 'Light Blue'],
    [0, 103, 62, 'Emerald Green'],
    [78, 41, 144, 'Purple'],
    [47, 126, 32, 'Moss Green'],
    [255, 204, 204, 'Flesh Pink'],
    [255, 217, 17, 'Harvest Gold'],
    [9, 91, 166, 'Electric Blue'],
    [240, 249, 112, 'Lemon Yellow'],
    [227, 243, 91, 'Fresh Green'],
    [255, 153, 0, 'Orange'],
    [255, 240, 141, 'Cream Yellow'],
    [255, 200, 200, 'Applique'],
  ];

  // 公開用: [{ pec: 1..64, rgb: [r,g,b], name: '英名' }]
  const PEC_PALETTE = Object.freeze(PEC_RAW.map(function (c, i) {
    return Object.freeze({ pec: i + 1, rgb: Object.freeze([c[0], c[1], c[2]]), name: c[3] });
  }));

  // 内部用: get_thread_set() と同じ並び（0 番は None）。要素は 0xRRGGBB の整数
  function getThreadSet() {
    const set = [null];
    for (let i = 0; i < PEC_RAW.length; i++) set.push(colorRgb(PEC_RAW[i][0], PEC_RAW[i][1], PEC_RAW[i][2]));
    return set;
  }

  // ------------------------------------------------------------------
  // Python と同じ丸め
  // ------------------------------------------------------------------
  // C の round()（0.5 は 0 から遠い方へ）
  function cRound(x) {
    const t = Math.trunc(x);
    const d = x - t; // 小数部は浮動小数で正確に表せる
    if (d >= 0.5) return t + 1;
    if (d <= -0.5) return t - 1;
    return t;
  }
  // Python 3 の round(x)（ndigits なし。0.5 ちょうどは偶数へ。CPython float.__round__ と同じ手順）
  function pyRound(x) {
    if (!Number.isFinite(x)) throw new Error('pes: 丸められない数値です: ' + x);
    let r = cRound(x);
    if (Math.abs(x - r) === 0.5) r = 2.0 * cRound(x / 2.0);
    return r;
  }
  // Python の a % b（b > 0 で結果は 0 以上）
  function pyMod(a, b) {
    const m = a % b;
    return m < 0 ? m + b : m;
  }

  // ------------------------------------------------------------------
  // 色（EmbThread.py）
  // ------------------------------------------------------------------
  function colorRgb(r, g, b) {
    return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
  }

  function colorDistanceRedMean(r1, g1, b1, r2, g2, b2) {
    const redMean = pyRound((r1 + r2) / 2);
    const r = r1 - r2;
    const g = g1 - g2;
    const b = b1 - b2;
    // 値は 2^31 未満なので >> 8 で Python の >> と同じ
    return (((512 + redMean) * r * r) >> 8) + 4 * g * g + (((767 - redMean) * b * b) >> 8);
  }

  // find_nearest_color_index: values は 0xRRGGBB か null の配列。同点なら後ろを選ぶ（<=）
  function findNearestColorIndex(color, values) {
    const red = (color >> 16) & 0xFF;
    const green = (color >> 8) & 0xFF;
    const blue = color & 0xFF;
    let closestIndex = null;
    let closest = Infinity;
    for (let i = 0; i < values.length; i++) {
      const t = values[i];
      if (t === null) continue;
      const dist = colorDistanceRedMean(red, green, blue, (t >> 16) & 0xFF, (t >> 8) & 0xFF, t & 0xFF);
      if (dist <= closest) {
        closest = dist;
        closestIndex = i;
      }
    }
    return closestIndex;
  }

  // CPython の set(iterable) を作ったときの反復順を再現する。
  // build_unique_palette は set(threadlist) の順に PEC 番号を取り合うので、順番が出力に効く。
  // EmbThread.__hash__ は color & 0xFFFFFF、__eq__ は色と説明文などの一致。
  // ここでは色だけを持つ糸しか作らないので「同じ色 = 同じ要素」として扱う。
  // （setobject.c: set_add_entry / set_table_resize / set_insert_clean、LINEAR_PROBES = 9、PERTURB_SHIFT = 5）
  function pythonSetOrder(hashes) {
    const LINEAR_PROBES = 9;
    const PERTURB_SHIFT = 5;
    let table = new Array(8).fill(null);
    let mask = 7;
    let fill = 0;

    function findSlot(tbl, msk, h) {
      let perturb = h;
      let i = h & msk;
      for (;;) {
        const probes = (i + LINEAR_PROBES <= msk) ? LINEAR_PROBES : 0;
        for (let j = 0; j <= probes; j++) {
          const e = tbl[i + j];
          if (e === null || e === h) return i + j;
        }
        perturb = Math.floor(perturb / (1 << PERTURB_SHIFT));
        i = (i * 5 + 1 + perturb) & msk;
      }
    }

    for (let k = 0; k < hashes.length; k++) {
      const h = hashes[k];
      const slot = findSlot(table, mask, h);
      if (table[slot] === h) continue; // すでにある
      table[slot] = h;
      fill++;
      if (fill * 5 >= mask * 3) {
        const minused = fill > 50000 ? fill * 2 : fill * 4;
        let newsize = 8;
        while (newsize <= minused) newsize *= 2;
        const newTable = new Array(newsize).fill(null);
        const newMask = newsize - 1;
        for (let s = 0; s < table.length; s++) {
          if (table[s] !== null) newTable[findSlot(newTable, newMask, table[s])] = table[s];
        }
        table = newTable;
        mask = newMask;
      }
    }
    return table.filter(function (e) { return e !== null; });
  }

  // build_unique_palette(get_thread_set(), threadlist)
  function buildUniquePalette(threadColors) {
    const palette = getThreadSet();
    const chart = new Array(palette.length).fill(null);
    const order = pythonSetOrder(threadColors);
    for (let k = 0; k < order.length; k++) {
      const index = findNearestColorIndex(order[k], palette);
      if (index === null) break; // パレットを使い切った
      palette[index] = null;
      chart[index] = order[k];
    }
    return threadColors.map(function (c) { return findNearestColorIndex(c, chart); });
  }

  // 公開: 一番近い PEC 番号（1〜64）。pyembroidery の find_nearest_color_index と同じ計算
  function nearestPec(rgb) {
    const c = checkRgb(rgb, 'nearestPec');
    return findNearestColorIndex(colorRgb(c[0], c[1], c[2]), getThreadSet());
  }

  // ------------------------------------------------------------------
  // 入力の検査と整理
  // ------------------------------------------------------------------
  function checkRgb(rgb, where) {
    if (!Array.isArray(rgb) || rgb.length < 3) throw new Error('pes: ' + where + ' の rgb は [r,g,b] で指定してください');
    for (let i = 0; i < 3; i++) {
      const v = rgb[i];
      if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('pes: ' + where + ' の rgb は 0〜255 の整数で指定してください: ' + JSON.stringify(rgb));
    }
    return rgb;
  }

  // PEC ラベルは固定長の ASCII 欄。pyembroidery は UTF-8 のまま書くため、日本語などが入ると
  // 欄の長さがずれてしまう。ここでは表示できる ASCII（0x20〜0x7E）だけを残す。
  // 残らなかったとき、名前がないときは pyembroidery の既定と同じ 'Untitled'。
  function sanitizeName(name) {
    if (name === undefined || name === null) return 'Untitled';
    const s = String(name).replace(/[^\x20-\x7E]/g, '');
    return s.length ? s : 'Untitled';
  }

  // design を書き出し用の色ブロック列に整える。
  //  - 点が 0 個の run と、針が 1 つもない色は捨てる（pyembroidery では先頭の空の色替えが糸の対応をずらすため）
  //  - pec 指定あり: その番号。糸の色はその PEC 色の RGB（PES v1 は RGB を持たないので失うものはない）
  //  - pec 指定なし: 糸の色は rgb のまま。PEC 番号は pyembroidery と同じ規則で書き出し時に決まる
  //  - 隣り合う色ブロックが同じ色（rgb と pec がどちらも同じ）なら 1 つにまとめ、色替えではなく糸切りでつなぐ
  //  - ただし stop: true の色ブロックはまとめない（同じ色への色替え＝ミシンが止まる。pyembroidery の STOP の書き方と同じ）
  function prepare(design) {
    if (!design || typeof design !== 'object') throw new Error('pes: design がありません');
    const colors = design.colors || [];
    if (!Array.isArray(colors)) throw new Error('pes: design.colors は配列で指定してください');
    const blocks = [];
    for (let ci = 0; ci < colors.length; ci++) {
      const c = colors[ci];
      const where = 'colors[' + ci + ']';
      const rgb = checkRgb(c && c.rgb, where);
      let pec;
      let threadColor;
      if (c.pec !== undefined && c.pec !== null) {
        if (!Number.isInteger(c.pec) || c.pec < 1 || c.pec > 64) throw new Error('pes: ' + where + ' の pec は 1〜64 の整数で指定してください: ' + c.pec);
        pec = c.pec;
        const p = PEC_RAW[pec - 1];
        threadColor = colorRgb(p[0], p[1], p[2]);
      } else {
        pec = findNearestColorIndex(colorRgb(rgb[0], rgb[1], rgb[2]), getThreadSet());
        threadColor = colorRgb(rgb[0], rgb[1], rgb[2]);
      }
      const runs = [];
      const srcRuns = c.runs || [];
      if (!Array.isArray(srcRuns)) throw new Error('pes: ' + where + '.runs は配列で指定してください');
      for (let ri = 0; ri < srcRuns.length; ri++) {
        const run = srcRuns[ri];
        if (!Array.isArray(run)) throw new Error('pes: ' + where + '.runs[' + ri + '] は点の配列で指定してください');
        if (run.length === 0) continue;
        const pts = [];
        for (let pi = 0; pi < run.length; pi++) {
          const p = run[pi];
          if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
            throw new Error('pes: ' + where + '.runs[' + ri + '][' + pi + '] の座標が数値ではありません');
          }
          pts.push([p[0], p[1]]);
        }
        runs.push(pts);
      }
      if (runs.length === 0) continue;
      const prev = blocks[blocks.length - 1];
      if (prev && !c.stop && prev.pec === pec && prev.rgb[0] === rgb[0] && prev.rgb[1] === rgb[1] && prev.rgb[2] === rgb[2]) {
        for (let k = 0; k < runs.length; k++) prev.runs.push(runs[k]);
      } else {
        blocks.push({ rgb: [rgb[0], rgb[1], rgb[2]], pec: pec, threadColor: threadColor, runs: runs });
      }
    }
    return { name: sanitizeName(design.name), blocks: blocks };
  }

  // 整えた色ブロックから、pyembroidery に渡すのと同じ元パターンを作る。
  // 色ごとに add_thread、run の最初の点へ JUMP、run の点はすべて STITCH、run の間は TRIM、
  // 色の間は COLOR_CHANGE、最後に END。
  function buildRawPattern(prep) {
    const stitches = [];
    const threads = [];
    prep.blocks.forEach(function (b, bi) {
      threads.push(b.threadColor);
      if (bi > 0) stitches.push([0, 0, COLOR_CHANGE]);
      b.runs.forEach(function (run, ri) {
        if (ri > 0) stitches.push([0, 0, TRIM]);
        stitches.push([run[0][0], run[0][1], JUMP]);
        for (let k = 0; k < run.length; k++) stitches.push([run[k][0], run[k][1], STITCH]);
      });
    });
    stitches.push([0, 0, END]);
    return { stitches: stitches, threads: threads };
  }

  // ------------------------------------------------------------------
  // 正規化（EmbEncoder.py Transcoder の、ここで使うコマンドに関わる部分）
  // PES 書き出しの設定: max_jump = max_stitch = 2047、full_jump = True、round = True、
  // 糸替えは COLOR_CHANGE、explicit_trim = False、tie_on / tie_off なし、
  // 長い針目は CONTINGENCY_LONG_STITCH_JUMP_NEEDLE（途中にジャンプを入れる）。
  // ------------------------------------------------------------------
  function encodeThreadChange(command, thread, needle, order) {
    thread = (thread === null || thread === undefined) ? 0 : (thread & 0xFF) + 1;
    needle = (needle === null || needle === undefined) ? 0 : (needle & 0xFF) + 1;
    order = (order === null || order === undefined) ? 0 : (order & 0xFF) + 1;
    command &= COMMAND_MASK;
    // order << 24 は 32bit を超えうるので掛け算で作る（ここでは order は常に 0）
    return command + order * 0x1000000 + (needle << 16) + (thread << 8);
  }

  // build_thread_change_sequence（COLOR_CHANGE だけを含む元パターン用）
  function buildThreadChangeSequence(src, threadCount) {
    const seq = new Map();
    seq.set(0, [null, null, null, null]);
    let currentIndex = 0;
    for (let k = 0; k < src.length; k++) {
      const flags = src[k][2] & COMMAND_MASK;
      if (currentIndex === 0 && flags === STITCH) currentIndex = 1;
      if (flags === COLOR_CHANGE) {
        let current = seq.get(currentIndex);
        if (!current) {
          current = [null, null, null, null];
          seq.set(currentIndex, current);
        }
        current[0] = COLOR_CHANGE;
        currentIndex += 1;
      }
    }
    let threadIndex = 0;
    let needleIndex = 1;
    seq.forEach(function (s) {
      if (s[0] === null) s[0] = COLOR_CHANGE;
      if (s[1] === null) s[1] = threadIndex++;
      if (s[2] === null) {
        s[2] = needleIndex;
        if (s[2] > NEEDLE_COUNT) s[2] = ((s[2] - 1) % NEEDLE_COUNT) + 1;
        needleIndex++;
      }
      if (s[3] === null) {
        // get_thread_or_filler: 糸が足りないとランダムな糸になる（-1 で印をつける）。
        // 空のデザインでは作られるだけで使われない。使われたら nextChangeSequence でエラーにする
        s[3] = s[1] < threadCount ? s[1] : -1;
      }
    });
    return seq;
  }

  function transcode(raw) {
    const src = raw.stitches;
    const out = [];
    const threads = [];
    const seq = buildThreadChangeSequence(src, raw.threads.length);
    let needleX = 0;
    let needleY = 0;
    let trimmed = true;
    let orderIndex = -1;

    function add(flags, x, y) {
      out.push([x, y, flags]);
    }
    function updateNeedle(x, y) {
      needleX = x;
      needleY = y;
    }
    function nextChangeSequence() {
      orderIndex += 1;
      const change = seq.get(orderIndex);
      if (!change || change[3] < 0) throw new Error('pes: 内部エラー（色の数と色替えの数が合いません）');
      threads.push(raw.threads[change[3]]);
      if (orderIndex !== 0) out.push([needleX, needleY, encodeThreadChange(COLOR_CHANGE, change[1], change[2], null)]);
      trimmed = true;
    }
    function declareNotTrimmed() {
      if (orderIndex === -1) nextChangeSequence();
      trimmed = false;
    }
    function interpolateGapStitches(x0, y0, x1, y1, maxLength, data) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      if (Math.abs(dx) > maxLength || Math.abs(dy) > maxLength) {
        const stepsX = Math.ceil(Math.abs(dx / (maxLength * 1.0)));
        const stepsY = Math.ceil(Math.abs(dy / (maxLength * 1.0)));
        const steps = stepsX > stepsY ? stepsX : stepsY;
        const sx = dx / steps;
        const sy = dy / steps;
        let qx = x0;
        let qy = y0;
        for (let q = 1; q < Math.trunc(steps); q++) {
          qx += sx;
          qy += sy;
          out.push([qx, qy, data]);
          updateNeedle(qx, qy);
        }
      }
    }
    function jumpAt(x, y) {
      add(JUMP, x, y);
      updateNeedle(x, y);
    }
    function stitchAt(x, y) {
      add(STITCH, x, y);
      updateNeedle(x, y);
    }
    function jumpToWithinStitchrange(x, y) {
      interpolateGapStitches(needleX, needleY, x, y, MAX_JUMP_DISTANCE, JUMP);
      // full_jump = True
      if (needleX !== x || needleY !== y) jumpAt(x, y);
    }
    function jumpTo(x, y) {
      interpolateGapStitches(needleX, needleY, x, y, MAX_JUMP_DISTANCE, JUMP);
      jumpAt(x, y);
    }
    function needleTo(x, y) {
      interpolateGapStitches(needleX, needleY, x, y, MAX_STITCH_DISTANCE, JUMP);
      stitchAt(x, y);
    }

    let flags = -1;
    for (let k = 0; k < src.length; k++) {
      const s = src[k];
      const x = pyRound(s[0]); // round = True（行列は単位行列）
      const y = pyRound(s[1]);
      flags = s[2] & COMMAND_MASK;
      if (flags === STITCH) {
        if (trimmed) {
          declareNotTrimmed();
          jumpToWithinStitchrange(x, y);
          stitchAt(x, y);
        } else {
          needleTo(x, y); // stitch_with_contingency（JUMP_NEEDLE）
        }
      } else if (flags === TRIM) {
        if (!trimmed) {
          add(TRIM, needleX, needleY);
          trimmed = true;
        }
      } else if (flags === JUMP) {
        jumpTo(x, y); // state_jumping は STITCH_BREAK でしか立たないので常に jump_to
      } else if (flags === COLOR_CHANGE) {
        nextChangeSequence();
        trimmed = true;
      } else if (flags === STOP) {
        add(STOP, needleX, needleY);
        trimmed = true;
      } else if (flags === END) {
        add(END, needleX, needleY);
        trimmed = true;
        break;
      }
    }
    if (flags !== END) add(END, needleX, needleY);
    return { stitches: out, threads: threads };
  }

  function normalize(design) {
    const prep = prepare(design);
    const pattern = transcode(buildRawPattern(prep));
    pattern.name = prep.name;
    return pattern;
  }

  // ------------------------------------------------------------------
  // バイト列の書き込み（WriteHelper.py 相当。seek の代わりに位置を指定して書き戻す）
  // ------------------------------------------------------------------
  function ByteWriter() {
    this.b = [];
  }
  ByteWriter.prototype.tell = function () { return this.b.length; };
  ByteWriter.prototype.u8 = function (v) { this.b.push(v & 0xFF); };
  ByteWriter.prototype.u16le = function (v) { this.b.push(v & 0xFF, (v >> 8) & 0xFF); };
  ByteWriter.prototype.u24le = function (v) { this.b.push(v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF); };
  ByteWriter.prototype.u32le = function (v) { this.b.push(v & 0xFF, (v >> 8) & 0xFF, (v >> 16) & 0xFF, (v >>> 24) & 0xFF); };
  ByteWriter.prototype.f32le = function (v) {
    const dv = new DataView(new ArrayBuffer(4));
    dv.setFloat32(0, v, true);
    for (let i = 0; i < 4; i++) this.b.push(dv.getUint8(i));
  };
  ByteWriter.prototype.bytes = function (arr) { for (let i = 0; i < arr.length; i++) this.b.push(arr[i] & 0xFF); };
  ByteWriter.prototype.utf8 = function (s) { this.bytes(utf8Bytes(s)); };
  ByteWriter.prototype.patch16le = function (at, v) { this.b[at] = v & 0xFF; this.b[at + 1] = (v >> 8) & 0xFF; };
  ByteWriter.prototype.patch24le = function (at, v) { this.b[at] = v & 0xFF; this.b[at + 1] = (v >> 8) & 0xFF; this.b[at + 2] = (v >> 16) & 0xFF; };
  ByteWriter.prototype.patch32le = function (at, v) { this.patch16le(at, v & 0xFFFF); this.patch16le(at + 2, (v >>> 16) & 0xFFFF); };

  function utf8Bytes(s) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(s));
    const out = [];
    const e = unescape(encodeURIComponent(s));
    for (let i = 0; i < e.length; i++) out.push(e.charCodeAt(i));
    return out;
  }

  // ------------------------------------------------------------------
  // EmbPattern.py の補助
  // ------------------------------------------------------------------
  function bounds(stitches) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < stitches.length; i++) {
      const s = stitches[i];
      if (s[0] > maxX) maxX = s[0];
      if (s[0] < minX) minX = s[0];
      if (s[1] > maxY) maxY = s[1];
      if (s[1] < minY) minY = s[1];
    }
    return [minX, minY, maxX, maxY];
  }

  // get_as_command_blocks: 同じコマンドが続く区間ごとに分ける
  function getAsCommandBlocks(stitches) {
    const blocks = [];
    let lastPos = 0;
    let lastCommand = -1;
    for (let pos = 0; pos < stitches.length; pos++) {
      const command = stitches[pos][2] & COMMAND_MASK;
      if (command === lastCommand || lastCommand === -1) {
        lastCommand = command;
        continue;
      }
      lastCommand = command;
      blocks.push(stitches.slice(lastPos, pos));
      lastPos = pos;
    }
    blocks.push(stitches.slice(lastPos));
    return blocks;
  }

  // get_as_stitchblock: STITCH が続く区間
  function getAsStitchBlocks(stitches) {
    const blocks = [];
    let block = [];
    for (let i = 0; i < stitches.length; i++) {
      const s = stitches[i];
      if ((s[2] & COMMAND_MASK) === STITCH) {
        block.push(s);
      } else if (block.length > 0) {
        blocks.push(block);
        block = [];
      }
    }
    if (block.length > 0) blocks.push(block);
    return blocks;
  }

  // get_as_colorblocks: COLOR_CHANGE までを 1 ブロック（COLOR_CHANGE 自身を含む）
  function getAsColorBlocks(stitches) {
    const blocks = [];
    let start = 0;
    for (let pos = 0; pos < stitches.length; pos++) {
      if ((stitches[pos][2] & COMMAND_MASK) === COLOR_CHANGE) {
        blocks.push(stitches.slice(start, pos + 1));
        start = pos + 1;
      }
    }
    if (start !== stitches.length) blocks.push(stitches.slice(start));
    return blocks;
  }

  // ------------------------------------------------------------------
  // PEC サムネイル（PecGraphics.py）
  // ------------------------------------------------------------------
  const BLANK = (function () {
    const g = [];
    g.push(0x00, 0x00, 0x00, 0x00, 0x00, 0x00);
    g.push(0xF0, 0xFF, 0xFF, 0xFF, 0xFF, 0x0F);
    g.push(0x08, 0x00, 0x00, 0x00, 0x00, 0x10);
    g.push(0x04, 0x00, 0x00, 0x00, 0x00, 0x20);
    for (let i = 0; i < 30; i++) g.push(0x02, 0x00, 0x00, 0x00, 0x00, 0x40);
    g.push(0x04, 0x00, 0x00, 0x00, 0x00, 0x20);
    g.push(0x08, 0x00, 0x00, 0x00, 0x00, 0x10);
    g.push(0xF0, 0xFF, 0xFF, 0xFF, 0xFF, 0x0F);
    g.push(0x00, 0x00, 0x00, 0x00, 0x00, 0x00);
    return g; // 6 x 38 = 228 バイト
  })();

  function getBlank() {
    return BLANK.slice();
  }

  // graphic_mark_bit。Python のリストと同じく負の添字は後ろから数え、範囲外は無視（IndexError を握る元実装と同じ）
  function graphicMarkBit(graphic, x, y, stride) {
    let idx = (y * stride) + Math.trunc(x / 8);
    if (idx < 0) idx += graphic.length;
    if (idx < 0 || idx >= graphic.length) return;
    graphic[idx] |= 1 << pyMod(x, 8);
  }

  function drawScaled(extends_, points, graphic, stride, buffer) {
    if (buffer === undefined) buffer = 5;
    const left = extends_[0];
    const top = extends_[1];
    const right = extends_[2];
    const bottom = extends_[3];
    let diagramWidth = right - left;
    let diagramHeight = bottom - top;
    const graphicWidth = stride * 8;
    const graphicHeight = graphic.length / stride;
    if (diagramWidth === 0) diagramWidth = 1;
    if (diagramHeight === 0) diagramHeight = 1;
    const scaleX = (graphicWidth - buffer) / diagramWidth;
    const scaleY = (graphicHeight - buffer) / diagramHeight;
    const scale = Math.min(scaleX, scaleY);
    const cx = (right + left) / 2;
    const cy = (bottom + top) / 2;
    let tx = -cx;
    let ty = -cy;
    tx *= scale;
    ty *= scale;
    tx += graphicWidth / 2;
    ty += graphicHeight / 2;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      graphicMarkBit(graphic, Math.floor((p[0] * scale) + tx), Math.floor((p[1] * scale) + ty), stride);
    }
  }

  // ------------------------------------------------------------------
  // PEC 部（PecWriter.py）
  // ------------------------------------------------------------------
  function writeValue(w, value, long, flag) {
    if (!long && -64 < value && value < 63) {
      w.u8(value & MASK_07_BIT);
    } else {
      value &= 0x0FFF;
      value |= 0x8000;
      value |= (flag || 0) << 8;
      w.u8((value >> 8) & 0xFF);
      w.u8(value & 0xFF);
    }
  }
  function writeTrimJump(w, dx, dy) {
    writeValue(w, dx, true, TRIM_CODE);
    writeValue(w, dy, true, TRIM_CODE);
  }
  function writeJump(w, dx, dy) {
    writeValue(w, dx, true, JUMP_CODE);
    writeValue(w, dy, true, JUMP_CODE);
  }
  function writeStitch(w, dx, dy) {
    // GROUP_LONG = False なので常に短い形を試す
    writeValue(w, dx, false, 0);
    writeValue(w, dy, false, 0);
  }

  function pecEncode(w, stitches) {
    let colorTwo = true;
    let jumping = true;
    let init = true;
    let xx = 0;
    let yy = 0;
    for (let i = 0; i < stitches.length; i++) {
      const s = stitches[i];
      const data = s[2] & COMMAND_MASK;
      const dx = Math.trunc(pyRound(s[0] - xx));
      const dy = Math.trunc(pyRound(s[1] - yy));
      xx += dx;
      yy += dy;
      if (data === STITCH) {
        if (jumping) {
          if (dx !== 0 && dy !== 0) writeStitch(w, 0, 0);
          jumping = false;
        }
        writeStitch(w, dx, dy);
      } else if (data === JUMP) {
        jumping = true;
        if (init) writeJump(w, dx, dy);
        else writeTrimJump(w, dx, dy);
      } else if (data === COLOR_CHANGE) {
        if (jumping) {
          writeStitch(w, 0, 0);
          jumping = false;
        }
        w.bytes([0xFE, 0xB0]);
        w.u8(colorTwo ? 0x02 : 0x01);
        colorTwo = !colorTwo;
      } else if (data === END) {
        w.u8(0xFF);
        break;
      }
      // STOP と TRIM は何も書かない（糸切りはジャンプ側の TRIM_CODE で表す）
      init = false;
    }
  }

  function writePecHeader(w, pattern) {
    w.utf8('LA:' + pattern.name.slice(0, 8).padEnd(16, ' ') + '\r');
    w.bytes([0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0xFF, 0x00]);
    w.u8(PEC_ICON_WIDTH / 8);
    w.u8(PEC_ICON_HEIGHT);
    const colorIndexList = buildUniquePalette(pattern.threads);
    const count = colorIndexList.length;
    if (count !== 0) {
      w.bytes([0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20]);
      if (count - 1 >= 255) throw new Error('pes: 色替えが多すぎます（' + (count + 1) + '）。PEC に書ける色の数は 255 未満です');
      w.u8(count - 1);
      w.bytes(colorIndexList);
    } else {
      w.bytes([0x20, 0x20, 0x20, 0x20, 0x64, 0x20, 0x00, 0x20, 0x00, 0x20, 0x20, 0x20, 0xFF]);
    }
    for (let i = count; i < 463; i++) w.u8(0x20);
    return colorIndexList;
  }

  function writePecBlock(w, pattern, ext) {
    const width = ext[2] - ext[0];
    const height = ext[3] - ext[1];
    const start = w.tell();
    w.bytes([0x00, 0x00]);
    w.u24le(0); // あとで長さを書く
    w.bytes([0x31, 0xFF, 0xF0]);
    w.u16le(Math.trunc(pyRound(width)));
    w.u16le(Math.trunc(pyRound(height)));
    w.u16le(0x1E0);
    w.u16le(0x1B0);
    pecEncode(w, pattern.stitches);
    w.patch24le(start + 2, w.tell() - start);
  }

  function writePecGraphics(w, pattern, ext) {
    let blank = getBlank();
    getAsStitchBlocks(pattern.stitches).forEach(function (block) {
      drawScaled(ext, block, blank, 6, 4);
    });
    w.bytes(blank);
    getAsColorBlocks(pattern.stitches).forEach(function (block) {
      const stitches = block.filter(function (s) { return s[2] === STITCH; });
      blank = getBlank();
      drawScaled(ext, stitches, blank, 6);
      w.bytes(blank);
    });
  }

  function writePec(w, pattern) {
    const ext = bounds(pattern.stitches);
    writePecHeader(w, pattern);
    writePecBlock(w, pattern, ext);
    writePecGraphics(w, pattern, ext);
  }

  // ------------------------------------------------------------------
  // PES v1 部（PesWriter.py）
  // ------------------------------------------------------------------
  function writePesString16(w, s) {
    const b = utf8Bytes(s);
    w.u16le(s.length);
    w.bytes(b);
  }

  function writePesSewSegHeader(w, left, top, right, bottom) {
    const width = right - left;
    const height = bottom - top;
    const hoopHeight = 1800;
    const hoopWidth = 1300;
    for (let i = 0; i < 8; i++) w.u16le(0);
    let transX = 0;
    let transY = 0;
    transX += 350;
    transY += 100 + height;
    transX += hoopWidth / 2;
    transY += hoopHeight / 2;
    transX += -width / 2;
    transY += -height / 2;
    w.f32le(1);
    w.f32le(0);
    w.f32le(0);
    w.f32le(1);
    w.f32le(transX);
    w.f32le(transY);
    w.u16le(1);
    w.u16le(0);
    w.u16le(0);
    w.u16le(Math.trunc(width));
    w.u16le(Math.trunc(height));
    w.bytes([0, 0, 0, 0, 0, 0, 0, 0]);
    const placeholder = w.tell();
    w.u16le(0); // 区間の数（あとで書く）
    return placeholder;
  }

  // get_as_segments_blocks
  function getAsSegmentBlocks(pattern, chart, adjustX, adjustY) {
    const out = [];
    let colorIndex = 0;
    // 糸が 1 本もないとき（空のデザイン）は pyembroidery ではランダムな糸になるが、区間が無いので使われない
    let colorCode = pattern.threads.length > 0 ? findNearestColorIndex(pattern.threads[0], chart) : null;
    colorIndex += 1;
    let stitchedX = 0;
    let stitchedY = 0;
    const blocks = getAsCommandBlocks(pattern.stitches);
    for (let i = 0; i < blocks.length; i++) {
      const cb = blocks[i];
      const command = cb[0][2] & COMMAND_MASK;
      const block = [];
      let flag;
      if (command === JUMP) {
        block.push([stitchedX - adjustX, stitchedY - adjustY]);
        const last = cb[cb.length - 1];
        block.push([last[0] - adjustX, last[1] - adjustY]);
        flag = 1;
      } else if (command === COLOR_CHANGE) {
        if (colorIndex >= pattern.threads.length) throw new Error('pes: 内部エラー（糸の数が足りません）');
        colorCode = findNearestColorIndex(pattern.threads[colorIndex], chart);
        colorIndex += 1;
        continue;
      } else if (command === STITCH) {
        for (let k = 0; k < cb.length; k++) {
          stitchedX = cb[k][0];
          stitchedY = cb[k][1];
          block.push([stitchedX - adjustX, stitchedY - adjustY]);
        }
        flag = 0;
      } else {
        continue;
      }
      out.push([block, colorCode, flag]);
    }
    return out;
  }

  function writePesEmbSewSegSegments(w, pattern, chart, left, bottom, cx, cy) {
    let section = 0;
    const colorlog = [];
    let previousColorCode = -1;
    let flag = -1;
    const adjustX = left + cx;
    const adjustY = bottom + cy;
    const segs = getAsSegmentBlocks(pattern, chart, adjustX, adjustY);
    for (let i = 0; i < segs.length; i++) {
      if (flag !== -1) w.u16le(0x8003); // 区間の終わり
      const segments = segs[i][0];
      const colorCode = segs[i][1];
      flag = segs[i][2];
      if (previousColorCode !== colorCode) {
        colorlog.push([section, colorCode]);
        previousColorCode = colorCode;
      }
      w.u16le(flag);
      w.u16le(colorCode);
      w.u16le(segments.length);
      for (let k = 0; k < segments.length; k++) {
        w.u16le(Math.trunc(segments[k][0]));
        w.u16le(Math.trunc(segments[k][1]));
      }
      section += 1;
    }
    w.u16le(colorlog.length);
    for (let i = 0; i < colorlog.length; i++) {
      w.u16le(colorlog[i][0]);
      w.u16le(colorlog[i][1]);
    }
    return section;
  }

  function writePesBlocks(w, pattern, chart, left, top, right, bottom, cx, cy) {
    if (pattern.stitches.length === 0) return;
    writePesString16(w, 'CEmbOne');
    const placeholder = writePesSewSegHeader(w, left, top, right, bottom);
    w.u16le(0xFFFF);
    w.u16le(0x0000); // FFFF0000 = 続きのブロックあり
    writePesString16(w, 'CSewSeg');
    const sections = writePesEmbSewSegSegments(w, pattern, chart, left, bottom, cx, cy);
    w.patch16le(placeholder, sections);
    w.u16le(0x0000);
    w.u16le(0x0000); // 00000000 = ブロックの終わり
  }

  function writeVersion1(w, pattern) {
    const chart = getThreadSet();
    w.utf8('#PES0001');
    const ext = bounds(pattern.stitches);
    const cx = (ext[2] + ext[0]) / 2.0;
    const cy = (ext[3] + ext[1]) / 2.0;
    const left = ext[0] - cx;
    const top = ext[1] - cy;
    const right = ext[2] - cx;
    const bottom = ext[3] - cy;
    const placeholderPec = w.tell();
    w.u32le(0); // PEC 部の位置（あとで書く）
    if (pattern.stitches.length === 0) {
      w.u16le(0x01); // scale to fit
      w.u16le(0x01); // 枠 130x180
      w.u16le(0);
      w.u16le(0x0000);
      w.u16le(0x0000);
    } else {
      w.u16le(0x01);
      w.u16le(0x01);
      w.u16le(1);
      w.u16le(0xFFFF);
      w.u16le(0x0000);
      writePesBlocks(w, pattern, chart, left, top, right, bottom, cx, cy);
    }
    w.patch32le(placeholderPec, w.tell());
    writePec(w, pattern);
  }

  // ------------------------------------------------------------------
  // 公開 API
  // ------------------------------------------------------------------
  function write(design) {
    const pattern = normalize(design);
    const w = new ByteWriter();
    writeVersion1(w, pattern);
    return new Uint8Array(w.b);
  }

  function toStitchList(design) {
    return normalize(design).stitches.map(function (s) { return [s[0], s[1], s[2] & COMMAND_MASK]; });
  }

  ES.pes = {
    CMD: Object.freeze({ STITCH: STITCH, JUMP: JUMP, TRIM: TRIM, STOP: STOP, END: END, COLOR_CHANGE: COLOR_CHANGE }),
    PEC_PALETTE: PEC_PALETTE,
    nearestPec: nearestPec,
    write: write,
    toStitchList: toStitchList,
    // テスト用の内部関数（UI からは使わない）
    _internal: {
      pyRound: pyRound,
      pythonSetOrder: pythonSetOrder,
      buildUniquePalette: buildUniquePalette,
      prepare: prepare,
      normalize: normalize,
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
