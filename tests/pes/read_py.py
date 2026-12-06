# PES の読み込みテスト（js/pesread.js）の相手役：pyembroidery で PES v1 と v6 を書き、pyembroidery で読んだ針の位置を JSON に残す
import json, os, random, sys
import pyembroidery as pe
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "read")
os.makedirs(OUT, exist_ok=True)
random.seed(7)
p = pe.EmbPattern()
for ci, col in enumerate(["#ff0000", "#00a000", "#ff0000", "#0000ff"]):
    p.add_thread(pe.EmbThread(col))
    x, y = random.randint(-300, 300), random.randint(-300, 300)
    p.add_stitch_absolute(pe.JUMP, x, y)
    for i in range(300):
        x += random.randint(-40, 40); y += random.randint(-40, 40)
        p.add_stitch_absolute(pe.STITCH, x, y)
        if i == 150: p.add_command(pe.TRIM); x += 200; p.add_stitch_absolute(pe.JUMP, x, y)
    if ci < 3: p.add_command(pe.COLOR_CHANGE)
p.add_command(pe.END)
cases = {}
for ver in ["1", "6"]:
    fn = os.path.join(OUT, f"py_v{ver}.pes")
    pe.write_pes(p, fn, {"version": ver})
    r = pe.read(fn)
    pts = [[s[0], s[1]] for s in r.stitches if (s[2] & 0xFF) == pe.STITCH]
    cases[fn] = {"stitches": pts, "colors": sum(1 for s in r.stitches if (s[2] & 0xFF) in (pe.COLOR_CHANGE, pe.STOP)) + 1}
json.dump(cases, open(os.path.join(OUT, "cases.json"), "w"))
print("pyembroidery で", len(cases), "件書きました")
