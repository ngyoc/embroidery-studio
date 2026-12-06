// PES の読み込み：見本の鳥を書き出して読み直し、針の位置が書き出し前と同じか（pyembroidery の正規化と比べる）
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['geom', 'fills2', 'pes', 'threads', 'model', 'stitch', 'pesread'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
let fail = 0; const check = (ok, msg) => { console.log((ok ? 'OK  ' : 'NG  ') + msg); if (!ok) fail++; };
const TH = ES.threads.TH, threads = Object.fromEntries(Object.values(TH).map((t) => [t.no, { rgb: t.rgb, pec: t.pec }]));
const blocks = ES.model.sampleBird();
blocks[3].stopBefore = true; blocks[3].c = blocks[2].c;   // 同じ色への色替え（止める所）も入れる
const R = ES.stitch.compile(blocks, { name: 'BIRD', threads });
const bytes = ES.pes.write(R.design), back = ES.pesread.read(bytes);
const list = ES.pes.toStitchList(R.design), C = ES.pes.CMD;
const want = list.filter((s) => s[2] === C.STITCH).map((s) => [s[0], s[1]]);
const got = [].concat(...back.colors.map((c) => [].concat(...c.runs)));
check(back.name === 'BIRD', `名前 ${back.name}`);
check(got.length === want.length, `針の数 読み ${got.length} / 書き ${want.length}`);
check(got.every((p, i) => want[i] && p[0] === Math.round(want[i][0]) && p[1] === Math.round(want[i][1])), '針の位置がすべて一致');
const wantColors = list.filter((s) => s[2] === C.COLOR_CHANGE || s[2] === C.STOP).length + 1;
check(back.colors.length === wantColors, `色のまとまり ${back.colors.length} / ${wantColors}`);
check(back.colors.some((c) => c.stop), '同じ色への色替えを「止める所」として読む');
check(back.colors.every((c) => c.rgb && c.rgb.length === 3), '糸の色（PEC の色）');
// 壊れたファイル
let err = null; try { ES.pesread.read(new Uint8Array(20)); } catch (e) { err = e.message; } check(!!err, 'PES でないファイルはエラー：' + err);
console.log(fail ? `失敗 ${fail}件` : 'すべて OK'); process.exit(fail ? 1 : 0);
