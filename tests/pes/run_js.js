// PES 書き出しテスト（JS 側）
// テストケースを作り、js/pes.js で PES を書き出して out/ に置く。
// 比較は check_py.py（pyembroidery）が行う。使い方: tests/pes/run.sh
'use strict';
const fs = require('fs');
const path = require('path');

require(path.join(__dirname, '..', '..', 'js', 'pes.js'));
const pes = globalThis.ES.pes;

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

// 再現できる乱数（mulberry32）
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function ri(r, lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); }

// 走り縫い風の run を作る（ランダムウォーク）
function randomRun(r, n, x0, y0, step) {
  const pts = [[x0, y0]];
  let x = x0;
  let y = y0;
  for (let i = 1; i < n; i++) {
    x += ri(r, -step, step);
    y += ri(r, -step, step);
    pts.push([x, y]);
  }
  return pts;
}

function randomDesign(seed, opts) {
  const r = rng(seed);
  const nColors = ri(r, 3, 6);
  const colors = [];
  for (let c = 0; c < nColors; c++) {
    const runs = [];
    const nRuns = ri(r, 1, 5);
    for (let k = 0; k < nRuns; k++) {
      runs.push(randomRun(r, ri(r, 200, 900), ri(r, -600, 600), ri(r, -600, 600), opts.step));
    }
    const col = { rgb: [ri(r, 0, 255), ri(r, 0, 255), ri(r, 0, 255)], runs: runs };
    if (opts.withPec && r() < 0.5) col.pec = ri(r, 1, 64);
    colors.push(col);
  }
  return { name: 'RND' + seed, colors: colors };
}

const cases = {};

cases.empty = { name: 'EMPTY', colors: [] };
cases.empty_noname = {};
cases.empty_runs = { name: 'EMPTYRUN', colors: [{ rgb: [255, 0, 0], runs: [] }, { rgb: [0, 0, 255], runs: [[]] }] };
cases.one_color = {
  name: 'HELLO',
  colors: [{ rgb: [254, 158, 50], pec: 52, runs: [[[0, 0], [30, 0], [30, 30], [0, 30], [0, 0]]] }],
};
cases.one_color_trims = {
  name: 'TRIMS',
  colors: [{ rgb: [10, 85, 163], runs: [
    [[100, 100], [120, 100], [140, 110]],
    [[400, 100], [420, 130]],
    [[-50, -80], [-40, -60], [-30, -40], [-20, -20]],
  ] }],
};
cases.multi_color = {
  name: 'MULTI',
  colors: [
    { rgb: [237, 23, 31], runs: [[[0, 0], [50, 0], [50, 50]], [[200, 0], [250, 10]]] },
    { rgb: [0, 135, 119], pec: 3, runs: [[[60, 60], [90, 70], [120, 60]]] },
    { rgb: [12, 34, 56], runs: [[[-100, 20], [-80, 40], [-60, 20]]] },
  ],
};
cases.same_color_merge = {
  name: 'SAME',
  colors: [
    { rgb: [255, 255, 0], runs: [[[0, 0], [10, 10], [20, 0]]] },
    { rgb: [255, 255, 0], runs: [[[100, 0], [110, 10]]] }, // 直前と同じ色: 糸切りでつなぐ
    { rgb: [0, 0, 0], runs: [[[50, 50], [60, 60]]] },
    { rgb: [255, 255, 0], runs: [[[200, 200], [210, 220]]] }, // 離れた同じ色: 色替えのまま
    { rgb: [255, 255, 0], pec: 13, runs: [[[300, 300], [310, 320]]] }, // rgb 同じ・pec 同じ: まとめる
  ],
};
cases.stop_same_color = {
  name: 'STOP',
  colors: [
    { rgb: [255, 200, 200], pec: 64, runs: [[[0, 0], [100, 0], [100, 100]]] },
    { rgb: [255, 200, 200], pec: 64, stop: true, runs: [[[0, 10], [90, 10], [90, 90]]] }, // 同じ色だが止める（アップリケの押さえの前）
    { rgb: [200, 0, 0], runs: [[[0, 0], [5, 50], [10, 0]]] },
    { rgb: [200, 0, 0], stop: true, runs: [[[20, 0], [25, 50]]] },
  ],
};
cases.long_jumps = {
  name: 'LONGJUMP',
  colors: [
    { rgb: [0, 0, 0], runs: [
      [[5000, 3000], [5010, 3000], [5010, 3010]], // 原点から 2047 を超える移動
      [[-4000, -2500], [-3990, -2500]], // run の間の長い移動
      [[0, 0], [2500, 0], [2500, 4500], [-1800, 100]], // run の中の長い針目（ジャンプが入る）
    ] },
    { rgb: [240, 240, 240], runs: [[[6000, -6000], [6005, -6005]]] }, // 色替えのあとの長い移動
  ],
};
cases.single_points = {
  name: 'POINTS',
  colors: [
    { rgb: [168, 168, 168], runs: [[[10, 10]], [[20, 20]], [[20, 20]]] },
    { rgb: [42, 19, 1], runs: [[[-30, 40]]] },
  ],
};
cases.float_coords = {
  name: 'FLOAT',
  colors: [{ rgb: [100, 150, 200], runs: [[[0.5, 1.5], [2.5, -0.5], [-1.5, -2.5], [10.49, 10.51], [3.25, 7.75]]] }],
};
cases.name_long_jp = {
  name: '刺繍テストDESIGN_LONGNAME',
  colors: [{ rgb: [1, 2, 3], runs: [[[0, 0], [5, 5]]] }],
};
cases.name_all_jp = {
  name: 'ことり',
  colors: [{ rgb: [200, 30, 90], runs: [[[0, 0], [5, 5]]] }],
};
// pec 指定と、同じ PEC が一番近い別の色が取り合うケース
cases.pec_conflict = {
  name: 'CONFLICT',
  colors: [
    { rgb: [250, 160, 60], runs: [[[0, 0], [40, 0], [40, 40]]] }, // 一番近いのは 52 Tangerine
    { rgb: [254, 158, 50], pec: 52, runs: [[[100, 0], [140, 0]]] },
    { rgb: [254, 180, 60], runs: [[[0, 100], [40, 100]]] },
  ],
};
// 取り合いで、指定した pec が PEC ヘッダーでは別の番号にずれるケース（pyembroidery の set の順番で決まる）
cases.pec_conflict_lose = {
  name: 'CONFLIC2',
  colors: [
    { rgb: [230, 140, 33], runs: [[[0, 0], [40, 0], [40, 40]]] }, // 一番近いのは 52
    { rgb: [254, 158, 50], pec: 52, runs: [[[100, 0], [140, 0]]] },
  ],
};
// 64 色を超える色数（パレットを使い切る）
(function () {
  const r = rng(777);
  const colors = [];
  for (let i = 0; i < 80; i++) {
    colors.push({ rgb: [ri(r, 0, 255), ri(r, 0, 255), ri(r, 0, 255)], runs: [randomRun(r, 20, ri(r, -300, 300), ri(r, -300, 300), 15)] });
  }
  cases.many_colors = { name: 'MANY', colors: colors };
})();
// ランダム（3〜6 色・数千針）
[11, 22, 33, 44, 55].forEach(function (seed) {
  cases['random_' + seed] = randomDesign(seed, { step: 40, withPec: false });
});
[66, 88].forEach(function (seed) {
  cases['random_pec_' + seed] = randomDesign(seed, { step: 40, withPec: true });
});
cases.random_longstep_99 = randomDesign(99, { step: 1600, withPec: true }); // 長い針目が多い

const names = Object.keys(cases);
names.forEach(function (name) {
  const design = cases[name];
  fs.writeFileSync(path.join(OUT, name + '.case.json'), JSON.stringify(design));
  fs.writeFileSync(path.join(OUT, name + '.js.pes'), Buffer.from(pes.write(design)));
  fs.writeFileSync(path.join(OUT, name + '.js.stitches.json'), JSON.stringify(pes.toStitchList(design)));
});

// 色まわりの単体テスト用データ（nearestPec、set の順番、build_unique_palette）
const r = rng(4242);
const nearest = [];
for (let i = 0; i < 3000; i++) {
  const rgb = [ri(r, 0, 255), ri(r, 0, 255), ri(r, 0, 255)];
  nearest.push({ rgb: rgb, pec: pes.nearestPec(rgb) });
}
pes.PEC_PALETTE.forEach(function (p) { nearest.push({ rgb: p.rgb.slice(), pec: pes.nearestPec(p.rgb) }); });
const palettes = [];
for (let i = 0; i < 400; i++) {
  const n = ri(r, 0, 120);
  const colors = [];
  for (let k = 0; k < n; k++) {
    if (colors.length && r() < 0.15) colors.push(colors[ri(r, 0, colors.length - 1)]); // 重複も混ぜる
    else if (r() < 0.2) colors.push(ri(r, 0, 31)); // 小さい値（ハッシュの衝突が起きやすい）
    else colors.push(ri(r, 0, 0xFFFFFF));
  }
  palettes.push({
    colors: colors,
    setOrder: pes._internal.pythonSetOrder(colors),
    palette: pes._internal.buildUniquePalette(colors),
  });
}
fs.writeFileSync(path.join(OUT, 'color_tests.json'), JSON.stringify({ nearest: nearest, palettes: palettes }));
fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(names));
console.log('JS: ' + names.length + ' ケースを書き出しました（' + OUT + '）');
