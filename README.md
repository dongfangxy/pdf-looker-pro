# PDF Looker Pro

**A desktop PDF reader built from scratch: fast continuous scrolling, real annotations, measurement tools and a toolbar you can shape yourself.**

[简体中文](README.zh-CN.md) · English

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.0.0-green.svg)](CHANGELOG.md)
[![arXiv](https://img.shields.io/badge/arXiv-2612.25222-b31b1b.svg)](https://arxiv.org/abs/2612.25222)
[![Platform](https://img.shields.io/badge/platform-Windows-0078d4.svg)](#download)
[![Electron](https://img.shields.io/badge/Electron-44-47848f.svg)](https://www.electronjs.org/)
[![pdf.js](https://img.shields.io/badge/pdf.js-6.2-orange.svg)](https://mozilla.github.io/pdf.js/)

![PDF Looker Pro](docs/screenshots/main.png)

---

## What it is

PDF Looker Pro is a desktop PDF reader with an interface written from scratch. It renders
with [pdf.js](https://mozilla.github.io/pdf.js/) and wraps it in an Electron shell — both
permissively licensed — but every piece of the application around them is original code:
the viewer, the annotation engine, the icon set, the bundled font, and the resource
container that packs them.

It began as a reconstruction exercise and grew into a reader that is genuinely pleasant to
use for reading and marking up papers.

## Features

### Reading

- **Continuous, single-page, two-page and full-screen** view modes
- **Virtualised rendering** — only pages near the viewport are drawn, so a 200-page
  document opens as quickly as a two-page one
- **Text layer** with selection and copy
- **Find** with match highlighting (`Ctrl+F`)
- **Zoom** to fit width or page, free zoom, `Ctrl` + wheel
- **Rotate** in 90° steps
- **Actual size** and **fit visible area**, alongside fit width and fit page
- **A magnifier** that follows the pointer, read from the rendered page itself
- **Previous and next view** on `Alt`+`←` / `Alt`+`→`
- **Print** with a page range, scale and orientation (`Ctrl+P`)
- **Outline, thumbnails and an annotation list** in a collapsible sidebar
- **Four themes** — light, dark, sepia and high contrast
- **Chinese and English** throughout, switchable at runtime
- **Multiple documents in tabs**, each keeping its own scroll position and zoom

### Annotating

- **Everyday annotation types** — highlight, underline, strikeout, replace text,
  freehand ink, sticky note, rectangle, ellipse, arrow, text box, callout, standard
  stamps, custom image stamps, polygons, polylines and clouds. Polygon/polyline/cloud
  points can be edited individually, and marks can be written to and read back from the PDF
- **Select without switching tools** — clicking an existing annotation selects it under any
  tool, and the toolbar returns to the pointer after you create one
- **Drag to move**, with a visible selection frame and a corner grip
- **Edit text where it lives** — double-click a text box and type in place; there is no
  dialog in the way
- **Boxes that fit their text** — a box made by clicking shrinks to its content, while a
  box you dragged out keeps the size you gave it
- **Adjustable colour, line style, line width and text size**, applied to the selection or
  to the next annotation
- **Style presets** — save the current combination under a name and reuse it
- **Six standard stamps** — approved, confidential, draft, reviewed, void, final —
  written as `/Stamp` with the name other readers recognise
- **Replies**, written as `/IRT` annotations so other readers show the thread
- **AcroForm filling** — text, checkbox, radio, combo and list fields can be edited,
  reset and round-tripped through JSON; field highlighting remains optional
- **A named author** on every annotation, written as `/T`
- **Flatten** annotations into the page, or **summarise** the annotated pages

### Manageable page edits as standard annotations

- **White cover, page text and page image** commands in the **Annotate** menu produce standard `Square`, `FreeText` and `Stamp` annotations. After saving and reopening they remain selectable, movable, resizable, deletable and undoable
- Chinese page text is stored as real Unicode text and can be edited again by double-clicking in this reader. An Apache-2.0 Droid Sans Fallback font and ToUnicode map are embedded; other readers see standard annotation structures, although their exact FreeText editing UI depends on their own implementation
- Saves reuse the existing annotation replacement and de-duplication path instead of stacking new content layers. Page deletion, reordering, copy/paste and merging move them with their pages
- The first page-text save embeds the complete Chinese font (about 3.94 MB). Later saves and whole-document rewrites reuse that font object without embedding it again
- **A white cover is only a visual mask; it does not remove underlying text, vectors or images and is not redaction.** Page text belongs to annotation `/Contents`, not to the original page body's ordinary text-selection/search results

### Measuring

- **Distance**, rectangular perimeter/area, and **free-form polyline perimeter / polygon area**, drawn on the page with the value beside them
- Free-form measurements support point editing and PDF round trips; millimetres, centimetres, inches or points
- Honours each page's `/UserUnit`, so large-format drawings measure correctly

### Everything else

- **Customisable toolbar** — tick a command in the *More* menu and it appears on the bar
- **Annotations are written into the PDF itself** — an incremental update appends to
  the file, so the original bytes are untouched and other readers see the markup
- **Existing PDF annotations are read back** when you open a file that has them
- **Export** the current page as an image, or annotations as JSON or `.arpk`
- **Save as** a new PDF location; edit document title, author, subject and keywords in Properties and persist them with the PDF
- **Form-data exchange** through JSON plus XFDF and conventional FDF name/value records
- **Offline OCR** for selected page ranges, rendered at about 216 DPI and recognised locally in English or Simplified Chinese + English. Copy the text or export it as UTF-8. The worker, WASM core and language data ship with the app; no cloud OCR is used. Results are not written back into the PDF and no original text layer is reconstructed
- **Digital-signature verification** — inspect signature fields, reason, time, ByteRange, revision data and certificate subject/issuer/serial/validity; verify the `adbe.pkcs7.detached` CMS SignedData signature and message digest over the signed bytes, and report separately whether the range ends exactly at the current end of file. Other SubFilters, multiple SignerInfos, missing certificates and unsupported algorithms are marked unverifiable rather than reported as tampering; only a digest mismatch or a false signature value is a cryptographic failure. **No trusted-root chain building, CRL/OCSP revocation or signing is provided**
- **Native menus grouped into File, Edit, View, Pages, Tools, Annotate, Forms & recognition, Document and Help**, instead of piling page operations and recognition tools into File. The More menu provides the same commands alongside toolbar customisation
- **Recent files and window geometry**, restored between launches

### The document

- **Merge another document** into this one, before any page, with references
  renumbered so the incoming pages keep pointing at their own content
- **A whole-document rewrite** — rebuilds the page tree, copies every object through
  and recomputes the cross-reference, so pages can be deleted, reordered and inserted
- **Delete, rotate, insert, extract, crop and reorder** page ranges, with annotations
  travelling with their pages
- **New blank documents**, and **one-page documents from an image**
- **A search panel** listing every match by page, **folder search** across documents,
  and **saved searches** that re-run in one click

## Download

Grab `PDFLookerPro-portable.exe` from the [latest release](https://github.com/dongfangxy/pdf-looker-pro/releases/latest).
It is a portable build: no installer, no registry entries, just run it.

> ### A note on the download size
>
> The current portable build is around **129 MiB (135 MB)**. Most of that is still the
> Electron runtime; the UI bundle is about 1.2 MB, while the bundled OCR models, worker
> and WASM core take about 23 MB uncompressed and add roughly 11 MB to the compressed
> portable download.
>
> Shrinking the base remains on the roadmap: a lighter packaging path and a trimmed
> runtime should help, and optional on-demand OCR language downloads could reduce the
> package further. See [Release notes for 2.0.0](docs/RELEASE-2.0.0.md) for earlier
> analysis of the download size.

## Getting started

### Requirements

- **Node.js 24+**
- **Windows** for packaging (the app itself is cross-platform Electron code)

### Run from source

```bash
git clone https://github.com/dongfangxy/pdf-looker-pro.git
cd pdf-looker-pro
npm install
npm run fixtures     # generates the test PDFs used by the test suites
npm run dev          # browser renderer debugging at http://127.0.0.1:5173
npm run build        # produce dist/, which the Electron shell loads
npm run electron     # launch the desktop shell
```

### Build

```bash
npm run build        # type-check and bundle the renderer into dist/
npm run pack         # produce release/PDFLookerPro-portable.exe
```

## Verification

Every feature in this project is verified by running the real application, not by
asserting against mocks. The suites drive a headless browser and the packaged Electron
binary:

```bash
npm test             # all browser suites
npm run test:desktop # the packaged application
```

| Suite | Covers |
| --- | --- |
| `test-container` | the `.arpk` resource container |
| `test-font` | the bundled font |
| `e2e` | rendering, zoom, rotation, text layer |
| `e2e-i18n` | language packs and fallback |
| `e2e-resources` | the packed icons and font |
| `e2e-p5` | annotations |
| `e2e-settings` | settings, themes, wheel zoom |
| `e2e-ux` | toolbar, selection, in-place editing |
| `e2e-tabs` | multi-document tabs |
| `e2e-session-safety` | tab switching, empty annotation saves, three-way close and session isolation |
| `e2e-session-race` | switching tabs during async page operations |
| `e2e-encrypted` | encrypted-PDF password retry, direct-write refusal and image-only copy (temporary sample required) |
| `e2e-free-measure-image` | free-form perimeter/area measurement and image-stamp drawing/PDF round trips |
| `e2e-attachments` | attachment add/replace/delete, saving and real reopen |
| `e2e-layers` | layer toggles, pdf.js compatibility and per-document persistence |
| `e2e-styles` | style presets |
| `e2e-pdfwrite` | writing annotations into the PDF, verified by reading it back with pdf.js |
| `e2e-pdfroundtrip` | annotate, save, re-open, and find everything intact |
| `e2e-stamp` | standard-stamp placement, `✕` deletion/undo, PDF writing, read-back and flattening |
| `e2e-page-edits` | standard cover/text/image annotations, editing and deletion after reopen, Unicode font embedding, save de-duplication, pixels and page-tree rewrites |
| `e2e-polygons` | polygon/polyline/cloud drawing, vertex editing and PDF round trips |
| `e2e-form-fill` | AcroForm filling, saving and reopening |
| `e2e-form-fdf` | XFDF/FDF codecs, real file import and XFDF download |
| `e2e-ocr` | Real offline OCR: English, Chinese when SimHei is available, no external requests and text export; fixtures generated on demand |
| `e2e-signatures` | Real CMS signature/digest verification, certificate parsing, whole-file ByteRange coverage and tamper detection; skips if the sample is absent |
| `e2e-saveas-metadata` | Save As, `/Info` metadata writes and Unicode reopen |
| `e2e-electron` | the packaged desktop shell, plus real OCR/CMS checks over `app://` when those samples exist |
| `e2e-desktop` | native menus, recents, window state |

Use the actual output of `npm test` and `npm run test:desktop` as the current result.

The table is a selection, not the full list: `npm test` runs the 42 scripts chained in
`package.json`. `e2e-encrypted` only runs when an encrypted sample is supplied through
`ENCRYPTED_PDF` and `ENCRYPTED_PASSWORD`; without it that suite prints `SKIP` and the run
reports 885 assertions instead of 898. Coverage includes independent PDF read-back, real
browser interactions, session-safety regressions and isolated desktop IPC fault injection.

## Project layout

```
src/
  annotations/   annotation model, layer, sidecar, style presets
  pdf/           PDF object syntax, cross-reference reader, incremental writer, import
  i18n/          language packs and command descriptor registry
  platform/      Electron bridge
  resources/     .arpk container reader
  sidebar/       outline, thumbnails, annotation list
  tabs/          document sessions and the tab strip
  tools/         tool state, measurement geometry and unit conversion
  ui/            dialogs
  viewer/        rendering, virtualisation, zoom, text layer
electron/        main process and preload bridge
tools/           build scripts and the verification suites
docs/            format documentation and design notes
```

## Documentation

A systems paper describing the PDF writers, the annotation model and the verification
methodology is in [`paper/`](paper/) — [read the PDF](paper/main.pdf), or the LaTeX source
behind it. It is published as [arXiv:2612.25222](https://arxiv.org/abs/2612.25222)
(cs.HC; cross-listed cs.DL and cs.SE; CC BY 4.0). Version 1 (October 2026) describes
release 2.0. Version 2, revised for release 3.0, was submitted in December 2026 and will
appear at the same identifier once announced. See [Citing](#citing).

- [`docs/format-arpk.md`](docs/format-arpk.md) — the `.arpk` resource container format
- [`docs/design-notes.md`](docs/design-notes.md) — decisions, pitfalls and how bugs were found
- [`docs/RELEASE-3.0.0.md`](docs/RELEASE-3.0.0.md) — 3.0.0 release notes: page edits, embedded fonts, OCR, forms and signatures
- [`docs/RELEASE-2.0.0.md`](docs/RELEASE-2.0.0.md) — 2.0.0 release notes
- [`docs/RELEASE-1.0.0.md`](docs/RELEASE-1.0.0.md) — 1.0.0 release notes, including the size discussion
- [`docs/PUBLISHING.md`](docs/PUBLISHING.md) — how to cut a release

## Known limitations

Stated plainly, because a reader that hides its gaps is hard to trust:

- **Encrypted sources are never overwritten.** Password-protected standard PDFs can be
  read, and an image-only unencrypted copy can be exported; the encrypted original is preserved.
  The rebuilt copy has JPEG page images but no text layer, forms, links or attachments.
- **Text in a text box is preserved but may render with a substitute font** in other
  readers. The text is stored in full; the box asks for Helvetica, and a viewer that
  cannot find a glyph falls back. This reader always shows it correctly.
- **An incremental update grows the file.** Saving the same document repeatedly
  appends another section each time; a PDF optimiser will compact it again.
- **Windows portable build only.** There is no installer and no signed build.
- **Common AcroForm text, checkbox, radio, combo and list fields can be filled, reset and round-tripped through JSON.** XFA and dynamic JavaScript are not executed. Digital signatures are displayed and cryptographically verified at the CMS level only; signing, trusted-chain building and CRL/OCSP revocation checks are not provided. OCR produces copyable/exportable text only; it does not write a text layer back into the PDF or reconstruct the original one.
- **Password-protected standard PDFs can be opened for reading.** Annotation, form and page edits cannot be written back to an encrypted source. An image-only unencrypted copy can be exported, but it deliberately has no text layer, forms, links, bookmarks or attachments; use another tool for a lossless decrypted copy. Complex security handlers may still be unsupported.
- Attachments can be listed, added, replaced by name, removed and exported. Add/remove operations are written to the document name tree when the PDF is saved and do not touch the source before then. Optional-content visibility is toggled and persisted per document on this machine; reading bookmarks are also stored locally.
- Pages can be copied, pasted, extracted, reordered, merged and exported as PNG/JPEG/text. White covers, page text and images are saved as manageable standard annotations, but existing page objects still cannot be directly edited or removed like a layout editor's. Older `PLPE` edits already flattened into page content cannot be reconstructed automatically as annotations.
- Only the ASCII/Latin and CJK ranges the bundled font covers are guaranteed; the font
  carries no hinting or kerning.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please run
the verification suites before opening a pull request.

## Citing

If the software or the paper is useful in your work, please cite the preprint:

```bibtex
@misc{zhang2026pdflookerpro,
  title         = {PDF Looker Pro: an open-source annotating PDF reader and document editor},
  author        = {Zhang, Chengxi},
  year          = {2026},
  eprint        = {2612.25222},
  archivePrefix = {arXiv},
  primaryClass  = {cs.HC},
  doi           = {10.48550/arXiv.2612.25222},
  url           = {https://arxiv.org/abs/2612.25222}
}
```

The software itself is MIT licensed; see [LICENSE](LICENSE).

## Licence

[MIT](LICENSE) © Paolu

Third-party components are used under their own licences: [pdf.js](https://mozilla.github.io/pdf.js/)
(Apache-2.0), [Electron](https://www.electronjs.org/) (MIT), [Vite](https://vite.dev/) (MIT),
[TypeScript](https://www.typescriptlang.org/) (Apache-2.0),
[Tesseract.js](https://github.com/naptha/tesseract.js) and the Tesseract WASM core (Apache-2.0),
and [Pki.js](https://github.com/PeculiarVentures/PKI.js) / ASN.1.js (BSD-3-Clause).
The bundled English and Simplified Chinese OCR models come from Tesseract `tessdata_fast`;
their licence texts are under `public/ocr/`. No third-party artwork, fonts or interface
strings are included — the icons and the bundled UI font were produced for this project.

## Contact

**Paolu** — dongfangxy@163.com · [github.com/dongfangxy](https://github.com/dongfangxy)
