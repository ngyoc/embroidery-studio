# Embroidery Studio

A browser-based embroidery digitizer: trace a picture, turn it into stitch blocks, choose stitch types, order and thread colors, and export a Brother **PES** file ready for the sewing machine. It is plain HTML/CSS/JavaScript with no server, no build step and no dependencies, and your images and designs never leave the browser.

> The user interface is currently in **Japanese**. The built-in sample (a bird patch) lets you try every step without preparing any artwork.

![Design view: blocks traced over a sample bird patch](docs/manual/m11_design.jpg)

## Try it

- **Live demo:** https://digital-k.mods.jp/embroidery/ (the same files as this repository, v0.27)
- **Run locally:** clone the repository and open `index.html` in a browser. It works straight from `file://`; no server is needed.

  ```sh
  git clone https://github.com/ngyoc/embroidery-studio.git
  open embroidery-studio/index.html   # macOS; or double-click index.html
  ```

  Any static file server works too (for example `python3 -m http.server`), and the app can live in any sub-folder.

Quick tour: on the start screen press **見本を開く** (Open sample), then move through the four tabs at the top: **デザイン** (Design) → **縫い方** (Stitch) → **縫い順** (Order) → **書き出し** (Export).

## Features

- **Drawing tools** – pen with Bézier handles, rectangle / ellipse / polygon / star, lasso, magic-wand color selection on the underlay image, and text (straight, on a circle, vertical)
- **Auto-punch** – turn a flat-colored picture into stitch blocks in one go (color reduction, small-area cleanup, thin parts become satin)
- **Manual punch** – straight / curved blocks, running and jump stitches, in the style of commercial digitizing software
- **Many stitch types** – tatami, satin (including satin that follows the shape), contour, spiral, radial, concentric circles, hand-embroidery styles (stem, long & short, fishbone, flame, basket weave), motif fills and lines, E-stitch, triple run, chain and more
- **Stitch controls** – density, stitch length, angle, Bézier direction lines that bend the thread flow, underlay, pull compensation, tapered ends, density gradients
- **Symmetry and guides** – mirror / point symmetry / kaleidoscope with automatic joining of open paths, rotatable guides, rulers and snapping
- **Overlap handling** – areas hidden under upper layers are not stitched (with a configurable overlap margin), so designs stay soft
- **Sequencing** – automatic ordering presets (by color, front to back, shortest travel, …), drag-to-reorder, trims and color stops, and a stitch-by-stitch simulator
- **Realistic preview** – thread shading, twist, sheen and fabric texture, density map, PNG export
- **Craft helpers** – appliqué, patches (with cut line), towel underlay, basting, align / group / lock, paste settings, 1:1 print
- **Library** – save parts and your own motif shapes and reuse them across designs (`.stitchlib` export / import)
- **Files** – PES export (Brother), PES / SVG / image import, autosave to IndexedDB, and a single work file that bundles the underlay image
- **Keyboard first** – Illustrator-style tools mixed with Blender-style in-place G / R / S transforms (see `docs/keymap.md`)
- **Help built in** – manual, eight step-by-step tutorials and patch notes, all reachable from the Help menu

| Stitch settings | Realistic preview | Stitch order and simulator |
|---|---|---|
| ![Stitch settings](docs/manual/m12_stitch.jpg) | ![Realistic preview](docs/manual/m16_real.jpg) | ![Stitch order](docs/manual/m13_order.jpg) |

## Tech stack

- Vanilla HTML, CSS and JavaScript (classic scripts, so it also runs from `file://`)
- Canvas 2D for the editor, simulator and realistic preview
- IndexedDB for autosave and the parts library
- No frameworks, no external CDN or API calls, no build step
- PES writer and reader ported from [pyembroidery](https://github.com/EmbroidePy/pyembroidery) (MIT License); the output is checked byte-for-byte against pyembroidery 1.5.1

## Project layout

```
index.html          app entry point
js/                 app code (stitch engine, geometry, PES I/O, UI)
css/app.css         styles
manual.html         user manual (Japanese)      → docs/manual/   screenshots
tutorials.html      tutorials (Japanese)        → docs/tutorial/ screenshots
patchnotes.html     patch notes (reads changelog.js)
tests/engine/       stitch-engine tests that run on plain Node
tests/pes/          helpers for the PES round-trip check against pyembroidery
```

## Tests

The stitch engine has no DOM dependencies, so its tests run with plain Node.js:

```sh
node tests/engine/run.js        # sample bird → stitches, numeric checks
node tests/engine/fills2.js     # fill patterns: needle inside shape, max length, coverage
node tests/engine/pesread.js    # write a PES file and read it back
```

Every file in `tests/engine/` can be run the same way.

## License

[MIT](LICENSE) © 2026 ngyoc

The PES writer and reader (`js/pes.js`, `js/pesread.js`) are ports of [pyembroidery](https://github.com/EmbroidePy/pyembroidery), also MIT-licensed; its notice is in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## 日本語

下絵の画像をなぞって刺繍のブロックを作り、縫い方・縫い順・糸の色を決めて、ブラザー用の PES ファイルを書き出すブラウザツールです。素の HTML/CSS/JS だけで作っていて、サーバー・ビルド・外部への通信はありません。画像や作業データは使う人のブラウザの中だけで扱います。

- ライセンス：MIT（LICENSE を参照）
- 試す：公開版 https://digital-k.mods.jp/embroidery/ を開くか、このリポジトリの `index.html` をブラウザで開く
- はじめの画面の「見本を開く」で、鳥のワッペンの見本を使って一通り試せます
- 使い方はツールのヘルプメニューの「マニュアル」「チュートリアル」から読めます
