# Paper: PDF Looker Pro

A systems paper describing the application, its PDF writers and the verification methodology.

**Published as [arXiv:2612.25222](https://arxiv.org/abs/2612.25222) — CC BY 4.0.**
Version 1 (October 2026) describes release 2.0.0. Version 2 (this tree, revised for
release 3.0.0) was submitted as a replacement on 2026-12-17 and is awaiting announcement;
until it is announced the abstract page still shows version 1.

## Files

| Path | Purpose |
|---|---|
| `main.tex` | Root document: preamble, title, abstract, `\input` of each section |
| `sections/01-intro.tex` … `sections/05-annotations.tex` | The argument of the 2.0 paper, as revised |
| `sections/06-search.tex` | Search, and the form layer that followed |
| `sections/06b-extensions.tex` | **New in v2** — release 3.0: page edits, embedded text, OCR, forms, signatures |
| `sections/07-verification.tex` … `sections/09-discussion.tex` | Verification, evaluation, discussion and limitations |
| `sections/11-bibliography.tex` | Inline bibliography (no BibTeX pass) |
| `figures/screenshot.png` | Figure 2, captured with `tools/make-screenshots.mjs` |
| `metrics/results.json` | Per-suite assertion counts, from `tools/collect-metrics.mjs` |
| `metrics/benchmark.json` | Timings, from `tools/benchmark.mjs` |
| `main.pdf`, `arxiv-submission.zip` | The built paper and the LaTeX archive that was uploaded |

## Build

Two `pdflatex` passes; nothing else is required and there is no BibTeX step.

```powershell
cd paper
pdflatex -interaction=nonstopmode main.tex
pdflatex -interaction=nonstopmode main.tex
```

The 3.0 revision builds to **19 pages** with no overfull boxes, no undefined references and
no font warnings.

## Every number in the paper

The measurements are reproducible, and the scripts refuse to invent a value:

```powershell
# runs the 42 scripts of `npm test` and the three packaged suites;
# writes per-suite counts to paper/metrics/results.json
node tools/collect-metrics.mjs

# timings, written to paper/metrics/benchmark.json
# (requires the preview server: npx vite preview --port 4173)
node tools/benchmark.mjs
```

One suite is conditional. `e2e-encrypted` needs an encrypted sample supplied through
`ENCRYPTED_PDF` and `ENCRYPTED_PASSWORD`; without it the suite prints `SKIP` and the run
reports 40 result groups and 885 assertions instead of the 41 groups and 898 that the paper
quotes. Any AES-encrypted PDF works as the sample (a `pypdf` `PdfWriter.encrypt(...,
algorithm="AES-256")` copy of `public/fixtures/test.pdf` is what the 2026-12-17 measurement
used).

## What version the numbers describe

Release **3.0.0**, measured on 2026-12-17: 23,763 lines of application source over 62 files,
four runtime dependencies, a 1,224.5 kB renderer bundle (334.9 kB gzip), a 128.9 MiB portable
executable, 41 browser-side result groups totalling 898 assertions, 29 desktop IPC checks and
60 packaged-application checks.

The numbers in version 1 of the preprint (commit `c521d6b`) were the 2.0.0 snapshot of
2026-10-18: 31 suites, 789 assertions, 17,323 lines over 47 files, one runtime dependency.
Those figures are in the repository history and in `arXiv:2612.25222v1`; they are not
restated by this tree.

## Submitting a new version

`arXiv:2612.25222` is already announced. A correction is a **replacement** (v2, v3, …), not
a new submission:

1. Build the archive from the repository root:

   ```powershell
   cd paper
   tar -a -c -f arxiv-submission.zip main.tex sections figures
   ```

   `pdflatex` artefacts (`.aux`, `.log`, `.out`) and `preview/` must not be included; the
   command lists only the three directories the document needs.

2. On arXiv: **Replace** the article → upload the archive → check the compiled PDF.
   arXiv compiles with its own TeX Live; the archive was verified to build from an empty
   directory to the same byte count as the local `main.pdf`.

3. Metadata that changes for v2:

   - **Comments** — `19 pages, 6 tables, 2 figures. Source code and verification suites:
     https://github.com/dongfangxy/pdf-looker-pro`
   - **Abstract** — `paper/abstract.txt` (1,881 characters; the arXiv field takes plain text
     and rejects typographic quotes and dashes, so this file is the ASCII form of the
     abstract; the PDF keeps the LaTeX punctuation)
   - Title, author, ORCID, licence (CC BY 4.0) and the categories are unchanged from v1:
     primary `cs.HC`, cross-listed `cs.DL` and `cs.SE`. (The v1 submission asked for primary
     `cs.SE` with `cs.HC` cross-listed; arXiv moderation announced it as `cs.HC` with
     `cs.DL` and `cs.SE`.)

## Build notes

No BibTeX pass, no shell escape, no external tool, and no CJK fonts: the document is plain
pdflatex with Latin text only.

## Disclosure

The Acknowledgements state that the software and this preprint were developed with the
assistance of DeepSeek AI and DSH (DeepSeek Harness), that this is the reason the software is
released as open source in full, and that the author thanks Liang Shengren and this era. The
disclosure is deliberate and should not be edited out before submission: a reader is
entitled to know how a document was produced.

## What the paper does and does not claim

It claims: the design of the writers, the invariants they satisfy, the verification
methodology and the measured size, cost and defect record, including the 3.0 extensions.

It does not claim: a new algorithm, ISO conformance, a rendering-quality comparison against
other readers, or test coverage as a percentage. `sections/08-evaluation.tex` states the
threats to validity and `sections/09-discussion.tex` lists the known limitations.
