# PES 書き出しテスト（pyembroidery 側）
# run_js.js が out/ に置いたケースを pyembroidery で書き出し、JS の出力とバイト単位で比べる。
# さらに JS の PES を pyembroidery で読み直し、針の座標と色の数が元のデザインと合うかを確かめる。
import json
import os
import re
import sys

import pyembroidery
from pyembroidery import EmbPattern, EmbThread, STITCH, JUMP, TRIM, END, COLOR_CHANGE, STOP
from pyembroidery.EmbThread import build_unique_palette, find_nearest_color_index, color_rgb
from pyembroidery.EmbThreadPec import get_thread_set

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")


def sanitize_name(name):
    # pes.js と同じ規則: 表示できる ASCII だけ残す。空なら名前を設定しない（pyembroidery の既定 'Untitled'）
    if name is None:
        return None
    s = re.sub(r"[^\x20-\x7E]", "", str(name))
    return s if s else None


def prepare_blocks(design):
    """pes.js の prepare と同じ規則で色ブロックを作る（こちらは pyembroidery の関数で独立に実装）"""
    blocks = []
    for c in design.get("colors", []):
        rgb = list(c["rgb"])
        pec = c.get("pec")
        if pec is not None:
            color = get_thread_set()[pec].color  # 指定された PEC 色の RGB を糸の色にする
        else:
            color = color_rgb(*rgb)
            pec = find_nearest_color_index(color, get_thread_set())
        runs = [r for r in c.get("runs", []) if len(r) > 0]
        if not runs:
            continue
        if blocks and not c.get("stop") and blocks[-1]["pec"] == pec and blocks[-1]["rgb"] == rgb:
            blocks[-1]["runs"].extend(runs)
        else:
            # stop つきで直前と同じ色なら、pyembroidery の STOP（同じ色への色替えとして書かれる）で表す
            same = bool(blocks) and blocks[-1]["pec"] == pec and blocks[-1]["rgb"] == rgb
            blocks.append({"rgb": rgb, "pec": pec, "color": color, "runs": runs, "stop": bool(c.get("stop")) and same})
    return blocks


def build_pattern(design):
    blocks = prepare_blocks(design)
    p = EmbPattern()
    name = sanitize_name(design.get("name"))
    if name is not None:
        p.metadata("name", name)
    for bi, b in enumerate(blocks):
        if b.get("stop"):
            p.add_command(STOP)
        else:
            p.add_thread(EmbThread(b["color"]))
            if bi > 0:
                p.add_command(COLOR_CHANGE)
        for ri, run in enumerate(b["runs"]):
            if ri > 0:
                p.add_command(TRIM)
            p.add_stitch_absolute(JUMP, run[0][0], run[0][1])
            for x, y in run:
                p.add_stitch_absolute(STITCH, x, y)
    p.add_command(END)
    return p, blocks


def first_diff(a, b):
    for i in range(min(len(a), len(b))):
        if a[i] != b[i]:
            return i
    return min(len(a), len(b))


def check_readback(js_path, blocks):
    """JS の PES を読み直して、針の座標と色の数を確かめる。問題があれば文字列で返す"""
    rp = pyembroidery.read_pes(js_path)
    expected = [(round(x), round(y)) for b in blocks for run in b["runs"] for x, y in run]
    # 読み込んだコマンド列から STITCH を取り出す。
    # pyembroidery の PEC 書き出しは「ジャンプの直後で dx と dy がどちらも 0 でない針」の前に
    # ジャンプ先へ 0 の針を 1 つ足す（run の中の長い針目を分割したとき）。その点は余分として数える。
    got = []
    prev_cmd = None
    prev_pos = None
    for x, y, cmd in rp.stitches:
        c = cmd & 0xFF
        if c == STITCH:
            got.append(((x, y), prev_cmd == JUMP and prev_pos == (x, y)))
        prev_cmd = c
        prev_pos = (x, y)
    j = 0
    extra = 0
    for pos, after_jump in got:
        if j < len(expected) and pos == expected[j]:
            j += 1
        elif after_jump:
            extra += 1
        else:
            return "針の座標が違う（%d 針目付近: 読み込み %r / 期待 %r）" % (j, pos, expected[j] if j < len(expected) else None)
    if j != len(expected):
        return "針の数が足りない（%d / %d）" % (j, len(expected))
    changes = sum(1 for s in rp.stitches if (s[2] & 0xFF) in (COLOR_CHANGE, STOP))
    n_colors = (changes + 1) if expected else 0
    if n_colors != len(blocks):
        return "色の数が違う（読み込み %d / 期待 %d）" % (n_colors, len(blocks))
    if len(blocks) > 0 and len(rp.threadlist) == 0:
        return "糸が読み込めない"
    return None, extra


def main():
    names = json.load(open(os.path.join(OUT, "cases.json")))
    failed = 0
    byte_ok = 0
    read_ok = 0
    for name in names:
        design = json.load(open(os.path.join(OUT, name + ".case.json")))
        pattern, blocks = build_pattern(design)
        py_path = os.path.join(OUT, name + ".py.pes")
        js_path = os.path.join(OUT, name + ".js.pes")
        pyembroidery.write_pes(pattern, py_path)
        a = open(py_path, "rb").read()
        b = open(js_path, "rb").read()
        msgs = []
        if a == b:
            byte_ok += 1
        else:
            i = first_diff(a, b)
            msgs.append(
                "バイト不一致（py %d バイト / js %d バイト、最初の違い 0x%X: py %s / js %s）"
                % (len(a), len(b), i, a[i:i + 8].hex(), b[i:i + 8].hex())
            )
        # toStitchList と pyembroidery の正規化結果の比較
        settings = {"max_jump": 2047, "max_stitch": 2047, "full_jump": True, "round": True,
                    "sequin_contingency": pyembroidery.CONTINGENCY_SEQUIN_JUMP}
        norm = pattern.get_normalized_pattern(settings)
        # 止める（STOP）は PES の中では色替えと同じ書き方なので、比べるときは色替えとして扱う
        py_list = [[s[0], s[1], (pyembroidery.COLOR_CHANGE if (s[2] & 0xFF) == pyembroidery.STOP else s[2] & 0xFF)] for s in norm.stitches]
        js_list = json.load(open(os.path.join(OUT, name + ".js.stitches.json")))
        if py_list != js_list:
            msgs.append("toStitchList が pyembroidery の正規化結果と違う（py %d / js %d 件）" % (len(py_list), len(js_list)))
        rb = check_readback(js_path, blocks)
        extra = 0
        if isinstance(rb, tuple):
            extra = rb[1]
            read_ok += 1
        else:
            msgs.append("読み直し: " + rb)
        n_st = sum(len(r) for bl in blocks for r in bl["runs"])
        if msgs:
            failed += 1
            print("NG  %-22s %s" % (name, " / ".join(msgs)))
        else:
            note = ("（ジャンプ直後の 0 針 %d）" % extra) if extra else ""
            print("OK  %-22s %6d 針 %2d 色 %7d バイト%s" % (name, n_st, len(blocks), len(b), note))

    # 色まわりの単体テスト
    ct = json.load(open(os.path.join(OUT, "color_tests.json")))
    ng_nearest = 0
    for t in ct["nearest"]:
        want = find_nearest_color_index(color_rgb(*t["rgb"]), get_thread_set())
        if want != t["pec"]:
            ng_nearest += 1
    ng_order = 0
    ng_palette = 0
    for t in ct["palettes"]:
        threads = [EmbThread(c) for c in t["colors"]]
        order = [th.color for th in set(threads)]
        if order != t["setOrder"]:
            ng_order += 1
        if build_unique_palette(get_thread_set(), threads) != t["palette"]:
            ng_palette += 1
    total_color = len(ct["nearest"]) + 2 * len(ct["palettes"])
    print("色: nearestPec %d 件中 NG %d / set の順番 %d 件中 NG %d / build_unique_palette %d 件中 NG %d"
          % (len(ct["nearest"]), ng_nearest, len(ct["palettes"]), ng_order, len(ct["palettes"]), ng_palette))
    color_failed = ng_nearest + ng_order + ng_palette

    print("")
    print("ケース %d 件: バイト一致 %d 件、読み直し OK %d 件、NG %d 件" % (len(names), byte_ok, read_ok, failed))
    if failed or color_failed:
        print("結果: 失敗")
        sys.exit(1)
    print("結果: すべて合格")


if __name__ == "__main__":
    main()
