// PES（と PEC）の読み込み。pyembroidery（MIT）の PesReader / PecReader と同じ読み方
// DOM には触らない（Node でテストできる）。座標は 0.1mm 単位（PES と同じ）
'use strict';
(function (root) {
  const ES = root.ES = root.ES || {};

  // 戻り値 { name, version, colors: [{ pec, rgb, stop, runs: [[[x, y], …], …] }], count, trims, jumps }
  //   runs は「針を落とす点」の並び。ジャンプや糸切りで新しい run になる
  function read(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const str = (o, n) => String.fromCharCode(...u8.slice(o, o + n));
    const sig = str(0, 8);
    let pec = 0, version = null;
    if (sig === '#PEC0001') pec = 8;
    else if (/^#PES\d{4}$/.test(sig)) { pec = u8[8] | (u8[9] << 8) | (u8[10] << 16) | (u8[11] << 24); version = sig.slice(4); }
    else throw new Error('PES のファイルではありません');
    if (pec <= 0 || pec + 532 > u8.length) throw new Error('PES の中の縫い目データ（PEC）が見つかりません');
    let p = pec + 3;                                            // "LA:"
    const name = str(p, 16).replace(/\s+$/, ''); p += 16;
    p += 0xF + 2 + 0xC;                                         // 不明な並び・縮小画像の幅と高さ
    const changes = u8[p++], nColors = changes + 1, colorBytes = Array.from(u8.slice(p, p + nColors)); p += nColors;
    p += 0x1D0 - changes;
    p += 3;                                                     // 縫い目ブロックの長さ（3バイト）
    p += 0x0B;
    // 縫い目
    const pal = ES.pes ? ES.pes.PEC_PALETTE : [];
    const colorOf = (b) => { const e = pal.find((x) => x.pec === b); return e ? e.rgb.slice() : [128, 128, 128]; };
    let ci = 0, x = 0, y = 0, run = null, trims = 0, jumps = 0, count = 0;
    const colors = [{ pec: colorBytes[0], rgb: colorOf(colorBytes[0]), stop: false, runs: [] }];
    const s7 = (b) => (b > 63 ? b - 128 : b), s12 = (v) => { v &= 0xFFF; return v > 0x7FF ? v - 0x1000 : v; };
    while (p + 1 < u8.length) {
      let v1 = u8[p++], v2 = u8[p++];
      if (v1 === 0xFF && v2 === 0x00) break;
      if (v1 === 0xFE && v2 === 0xB0) {   // 色替え
        p++; ci++; run = null;
        const b = colorBytes[Math.min(ci, colorBytes.length - 1)];
        colors.push({ pec: b, rgb: colorOf(b), stop: b === colors[colors.length - 1].pec, runs: [] });
        continue;
      }
      let jump = false, trim = false, dx, dy;
      if (v1 & 0x80) { if (v1 & 0x20) trim = true; if (v1 & 0x10) jump = true; dx = s12((v1 << 8) | v2); if (p >= u8.length) break; v2 = u8[p++]; }
      else dx = s7(v1);
      if (v2 & 0x80) { if (v2 & 0x20) trim = true; if (v2 & 0x10) jump = true; if (p >= u8.length) break; dy = s12((v2 << 8) | u8[p++]); }
      else dy = s7(v2);
      x += dx; y += dy;
      if (jump || trim) { if (trim) trims++; else jumps++; run = null; continue; }
      if (!run) { run = []; colors[colors.length - 1].runs.push(run); }
      run.push([x, y]); count++;
    }
    colors.forEach((c) => { c.runs = c.runs.filter((r) => r.length); });
    return { name, version, colors: colors.filter((c) => c.runs.length), count, trims, jumps };
  }
  ES.pesread = { read };
})(typeof window !== 'undefined' ? window : globalThis);
