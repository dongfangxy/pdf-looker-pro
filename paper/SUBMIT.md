# Submitting this paper to arXiv

Everything below is ready to paste. The upload is `arxiv-submission.zip` in this directory.

The one thing this sheet cannot do for you is make the licence choice and accept the
submission agreement. arXiv's own licence page is explicit about why: *"the submitter must
certify that they have the right to grant that license"* and *"The license chosen is
irrevocable and cannot be changed."* That is your act as the author, not a formality a tool
can tick.

## 1. Upload the archive

| Step | Value |
|---|---|
| Start | <https://arxiv.org/submit> → **Start New Submission** |
| File | `paper/arxiv-submission.zip` (110 kB, LaTeX source) |
| Format | LaTeX, not PDF — arXiv compiles it with its own TeX Live, so the source is preferred and the archive was verified to build from an empty directory |

Expected result: arXiv compiles 15 pages. If it reports errors, the cause is almost always
a missing file in the archive; re-create it with

```powershell
cd paper
tar -a -c -f arxiv-submission.zip main.tex sections figures
```

## 2. Metadata

**Title**

```
PDF Looker Pro: an open-source annotating PDF reader and document editor
```

**Authors**

```
Chengxi Zhang
```

(ORCID, if arXiv offers the field: `0000-0002-3130-6497`. Affiliation: Jiangnan University,
Wuxi 214122, China.)

**Abstract** — plain text, 274 words, in `paper/abstract.txt`. It is the same text as the
PDF's abstract with the LaTeX markup removed.

**Comments**

```
15 pages, 2 figures, 5 tables. Source code and verification suites:
https://github.com/dongfangxy/pdf-looker-pro
```

**Primary category**

```
cs.SE  — Computer Science > Software Engineering
```

**Cross-list**

```
cs.HC  — Human-Computer Interaction
```

**Journal reference / DOI / ACM class** — leave empty. This is a preprint of no accepted
journal version.

## 3. Licence — your decision, with the options

arXiv offers six, listed at <https://info.arxiv.org/help/license/index.html>. The choice is
permanent and cannot be revised for a given version.

| Option | What it means here |
|---|---|
| **CC BY 4.0** (recommended) | Anyone may reuse with attribution, including commercially. Most publishers accept a CC BY preprint; the software is MIT, so this is the closest match in spirit. |
| arXiv perpetual non-exclusive | arXiv may distribute; everyone else needs permission. Choose this if a funder or journal requires a licence arXiv does not list — you then state that licence on the paper's first page. |
| CC BY-SA 4.0 | As CC BY, but adaptations must carry the same licence. |
| CC BY-NC-SA / CC BY-NC-ND | Non-commercial, and ND forbids derivatives. Publishers often prefer ND for accepted manuscripts. |
| CC Zero | You give up copyright entirely. Incompatible with most publishers. |

If the paper is intended for a specific journal, check that journal's preprint policy first:
several allow CC BY, some require the arXiv licence plus an embargo.

## 4. The blocker that actually stopped it: endorsement for `cs`

A first attempt on 2026-10-18 reached arXiv's start page and stopped there. The archive
dropdown offered **only `eess`**, so neither `cs` nor `cs.SE` could be chosen, and the form
refused to advance with *You must select an archive*.

The cause is account-level and visible on <https://arxiv.org/user/>:

| Field | Value |
|---|---|
| Groups | `eess` |
| Default category | `eess.SY` |
| E-mail | `dongfangxy@163.com` (not an institutional address) |

arXiv accepts a submission only into a group the account belongs to, and an account joins a
group by being **endorsed** for it. Per <https://info.arxiv.org/help/endorsement.html>,
endorsement is required before a first submission to arXiv or to a new category. Three routes
exist, cheapest first:

1. **Claim authorship of work already on arXiv.** The account page offers *Claim Authorship*
   and a paper-password form, and lists an unclaimed identifier (`2608.11549`). Claiming
   papers you wrote is the cheapest route and also makes your other work findable under your
   name.
2. **Use an institutional address.** With claimed papers *and* an institutional e-mail
   (`…@jiangnan.edu.cn`), arXiv can grant endorsement without a human endorser.
3. **Ask a colleague for a personal endorsement code.** The endorser generates a
   six-character code; it is entered at <https://arxiv.org/auth/endorse>. Choose someone who
   publishes in computer science on arXiv and knows the work.

Submitting to `eess` instead would be a miscategorisation: arXiv classifies by content, and
moderation declines papers that do not fit their category.

### The incomplete submission that is waiting

Submission `8247521` exists and stays resumable until **2026-11-01**. A rejected validation
clears the form, so none of the choices below are stored — they are listed here so they can be
re-entered in one pass after endorsement:

- contact information certified
- submission agreement accepted
- authorship: *I am submitting as an author of this article*
- licence: **CC BY 4.0**
- archive `cs`, subject class `cs.SE`, cross-list `cs.HC`
- upload `arxiv-submission.zip`

Resume at <https://arxiv.org/submit/8247521/resume>, or delete it from the user page to start
afresh.

## 4b. What still applies once the archive is selectable

**Moderation.** Submissions are announced only after moderation, typically a day or two. A
paper describing a single piece of software may attract a question about research
contribution; `sections/08-evaluation.tex` and the abstract are written to answer it
(invariants, verification methodology, measured costs), and the acknowledgements disclose
how the work was produced.


## 5. Submitted

**2026-10-18 — submission `8247580`, status `submitted`.**

| Field | Value as submitted |
|---|---|
| Title | PDF Looker Pro: an open-source annotating PDF reader and document editor |
| Author | Chengxi Zhang (Jiangnan University, Wuxi 214122, China) |
| Abstract | 1,737 characters, the text in `abstract.txt` |
| Comments | 15 pages, 2 figures, 5 tables. Source code and verification suites: the repository URL |
| Primary | `cs.SE` — Software Engineering |
| Cross-list | `cs.HC` — Human-Computer Interaction |
| Licence | **CC BY 4.0** (`creativecommons.org/licenses/by/4.0/`) |
| Files | LaTeX source, `main.tex` as the top-level file, compiled by arXiv with pdflatex |
| Compile | `[SUCCEEDED]`, `main.tex => main.pdf`, 15 pages |

The first attempt (submission `8247521`) could not proceed because the archive list held only
`eess`; the account was in the `eess` group alone. Changing the account e-mail to the
institutional address `cxzhang@jiangnan.edu.cn` resolved it: the groups became
`eess, cs, and math`, `cs` appeared in the archive list, and the second submission went
through in one pass.

### Before the identifier was assigned

arXiv assigns the identifier at announcement, not at submission. Until then the user page
shows `submit/8247580` with status `submitted`, and the submission can still be revised or
unsubmitted. Moderation typically takes a day or two.

### Announced: arXiv:2612.25222

arXiv assigned the identifier at announcement on **2026-12-17**. The abstract page is
<https://arxiv.org/abs/2612.25222>; the citable DOI is
<https://doi.org/10.48550/arXiv.2612.25222>.

| Field | As announced |
|---|---|
| Identifier | arXiv:2612.25222 (v1, submitted 18 Oct 2026) |
| Primary | cs.HC — Human-Computer Interaction |
| Cross-lists | cs.DL — Digital Libraries; cs.SE — Software Engineering |
| Licence | CC BY 4.0 |
| Length | 15 pages, 2 figures, 5 tables |

As submitted the primary category was cs.SE with cs.HC cross-listed; moderation
reclassified it to cs.HC with cs.SE and cs.DL alongside. The paper is unchanged.

Corrections after announcement go in as a **replacement** (v2), not a new submission.

## 6. Version 2 — revised for release 3.0.0

Version 1 was submitted on 18 October 2026 and announced in December 2026; it describes
release 2.0.0. By December the application had moved on to 3.0.0 (OCR, AcroForm filling,
CMS signature verification, page edits as annotations, an embedded Unicode font). Version 2
brings the paper up to that state. The changes are deliberately additive:

| Section | Change |
|---|---|
| Abstract | 3.0 in one paragraph; numbers to 898 assertions / 41 result groups / 60 packaged checks / 23,763 lines over 62 files |
| §1 | second version stated; dependencies now four; a seventh contribution for 3.0; scope updated |
| Table 1 | dependencies: tesseract.js 7.0, pkijs 3.4, asn1js 3.1 added; pdf.js 6.2 |
| §3, Table 2 | module table for 3.0 (62 files, 23,763 lines); three new modules; bundle 1,224.5 kB |
| §5 | twenty-one annotation kinds; the `/PLP /PE` page-edit marker |
| §6.5 | the form layer that 3.0 added |
| **§7 (new)** | release 3.0: page edits as annotations, the embedded font, OCR, forms, signatures, cost |
| §8, Table 4 | 41 browser-side groups / 898 assertions, 29 IPC checks, 60 packaged checks |
| §9, Tables 5–6 | sizes and timings re-measured on 3.0.0 |
| §10 | limitations rewritten for what 3.0 does and does not do |
| References | three added (Tesseract.js, PKI.js, Droid Sans Fallback) |

No claim of version 1 was withdrawn; the invariant sections are unchanged.

### To submit the replacement

1. Upload `arxiv-submission.zip` through **Replace** on arXiv:2612.25222 (the archive is
   rebuilt for v2; it compiles to 19 pages).
2. Update the **Comments** field: `19 pages, 6 tables, 2 figures. Source code and
   verification suites: https://github.com/dongfangxy/pdf-looker-pro`
3. Paste `abstract.txt` (1,885 characters) into the abstract field.
4. Title, author, ORCID, licence (CC BY 4.0) and categories stay as announced: cs.HC
   primary, cs.DL and cs.SE cross-listed.

### Submitted

Submitted **2026-12-17** as replacement `submit/8545058` (Replacement of 2612.25222);
the account page reports status `submitted`. At the time of writing the abstract page
still shows v1 and the submission history lists only v1 --- the replacement appears after
arXiv announces it.

- arXiv compiled the uploaded archive with pdflatex (TeX Live 2025): 19 pages.
- The preview PDF was inspected: December 2026, 898 assertions, 23,763 lines, §7 present.
- arXiv's metadata field rejected six typographic characters in the LaTeX abstract (two
  curly quotes, four em dashes), so `abstract.txt` is the ASCII form (1,881 characters);
  the PDF keeps the LaTeX punctuation.
- Comments: `19 pages, 6 tables, 2 figures. Source code and verification suites:
  https://github.com/dongfangxy/pdf-looker-pro`.
- Categories as announced: cs.HC primary; cs.DL, cs.SE cross-listed. Licence CC BY 4.0.

## Files

| File | Use |
|---|---|
| `arxiv-submission.zip` | upload this |
| `abstract.txt` | paste into the abstract field |
| `main.pdf` | the local build, for comparison against arXiv's compiled PDF |
| `metrics/` | the measurements the paper reports, for anyone who asks |
