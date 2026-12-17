# PDF Looker Pro 3.0.0

Released 2026-12-08.

This release turns the experimental page-decoration tools into manageable PDF annotations, adds Chinese text support for those annotations, and brings together the OCR, form, signature, attachment and document-management work completed since 2.0.0.

## Manageable page edits

- **White cover, page text and page image** are written as standard PDF annotations: `Square`, `FreeText` and `Stamp`, with a private `/PLP /PE` marker preserving the specialized page-edit type.
- After saving and reopening, all three remain selectable, movable, resizable, editable and deletable. Undo/redo, the annotation sidebar, JSON sidecars and page operations use the same model as other annotations.
- Repeated saves replace the previous annotation objects instead of stacking permanent content layers. Deleting an annotation and saving removes its live `/Annots` reference; historical orphan objects may remain in incremental updates but are not displayed or imported.
- Page deletion, reordering, copy/paste and merging carry these annotations with their pages. Pending edits are positioned correctly after zoom, rotation, scrolling and view changes.

## Chinese text with a real embedded font

Page text is stored as Unicode text in the annotation `/Contents`, not as a raster image. The writer embeds Droid Sans Fallback under Apache-2.0 with Type0/CIDFontType2, Identity-H widths and ToUnicode mappings.

The first Chinese page-text save adds about 3.94 MB for the complete font. Later saves and whole-document rewrites reuse the embedded font objects. Other PDF readers can parse the standard annotation and font structures; their FreeText editing experience depends on their own implementation.

## More of the document workflow

- Offline English and Simplified Chinese + English OCR for selected page ranges, with progress, confidence, copy and UTF-8 text export. OCR does not contact a cloud service or reconstruct the PDF text layer.
- CMS signature-value and digest verification for `adbe.pkcs7.detached`, certificate details, ByteRange coverage and explicit unsupported/inconclusive states. This is not trusted-chain validation or signature creation.
- Common AcroForm filling, reset and appearance generation, plus JSON, XFDF and conventional FDF data exchange.
- PDF attachments, optional-content layers, document properties and Save As.
- Polygons, polylines, clouds, free-form measurements and custom image stamps with vertex editing and PDF round trips.
- Local reading bookmarks, page copy/paste, page-image export, text export and improved folder/saved search.
- Nine grouped native menus and synchronized More-menu commands in Chinese and English.

## Reliability and desktop behavior

This release also addresses indirect `/Annots` arrays, duplicate imports after tab activation, saving after the last annotation is deleted, reply replacement, queued saves, background page operations completing in the wrong tab, unsaved-state tracking and close confirmation. Recent files regain their exact read/write authorization after restart, and desktop writes use a temporary file, flush and atomic replacement so a failed save preserves the previous file.

## Verification

Before tagging, the release sources passed:

- `npm run build` and the version consistency check for `package.json`, `package-lock.json`, the About dialog and release metadata.
- `npm test`: 41 result groups, 898 assertions, 0 failures, plus 29 desktop IPC checks.
- `npm run test:desktop`: 60/60 checks across Electron startup, desktop integration and real PDF saves.
- Focused reopen, deletion, Unicode rendering, font-reuse and whole-document rewrite tests.

The GitHub Actions release workflow rebuilds the application, generates fixtures, packages the portable executable and runs the desktop suites before publishing the artifact. The executable attached to this release is the Actions-built 3.0.0 artifact; its size and SHA-256 are recorded in the workflow/release verification, not inherited from earlier development packages.

## Known boundaries

- A white cover is only a visual mask. It does not remove underlying text, vectors or images and is **not redaction**.
- Page text belongs to annotation `/Contents`; it is not part of the original page body's ordinary text-selection/search layer.
- Old page content already flattened by the former `PLPE` mechanism cannot be converted back into annotations automatically.
- Chinese annotation flattening does not yet have specialized embedded-font support.
- Encrypted sources remain read-only for direct overwrite. The optional image-only copy does not preserve the text layer, forms, links, bookmarks or attachments.
- No digital-signature creation, trusted-root chain building or CRL/OCSP revocation checking; no XFA, direct page-object editing, OCR write-back or lossless decryption with the text layer preserved.
- Windows portable build only; there is no installer or code-signing certificate, so SmartScreen may warn on first launch.

See [CHANGELOG.md](https://github.com/dongfangxy/pdf-looker-pro/blob/main/CHANGELOG.md) for the detailed change and verification history.

## Release artefact

`PDFLookerPro-portable.exe` — 135,190,848 bytes (128.93 MiB), SHA-256
`eb9f915594a931cd0dd2d0b8699228a7cddb809f4a5b0c3cbd3b8f96428427d2`. Built by the Release
workflow on GitHub Actions from tag `v3.0.0`.
