// pyembroidery が書いた PES（v1・v6）を js/pesread.js で読み、pyembroidery で読んだ針の位置と比べる
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
['pes', 'pesread'].forEach((f) => require(path.join(ROOT, 'js', f + '.js')));
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'out', 'read', 'cases.json'), 'utf8'));
let fail = 0;
for (const [fn, want] of Object.entries(cases)) {
  const r = ES.pesread.read(fs.readFileSync(fn)), got = [].concat(...r.colors.map((c) => [].concat(...c.runs)));
  const same = got.length === want.stitches.length && got.every((p, i) => p[0] === want.stitches[i][0] && p[1] === want.stitches[i][1]);
  const ok = same && r.colors.length === want.colors;
  console.log(`${ok ? 'OK ' : 'NG '} 読み込み ${path.basename(fn)}：針 ${got.length}/${want.stitches.length}・色 ${r.colors.length}/${want.colors}`);
  if (!ok) fail++;
}
console.log(fail ? `読み込み：失敗 ${fail}件` : '読み込み：すべて合格'); process.exit(fail ? 1 : 0);
