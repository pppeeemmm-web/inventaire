# Scan reader — the machine turns the page, and never makes up text

Status: **built in `scripts/ai-agent/scan.mjs`** (Pem 2026-11-29: « It belongs to the machine to rotate it if
needed », « Yes, both », « Yes, download », « Yes, fix then commit »). Tesseract 5.4.0 on the PC; eng + fra + osd and
Tesseract's `configs` in `%LOCALAPPDATA%\pem-tessdata`. Job 18 (Ganesh) read again for real 29/11 15:01: 718 words,
5 s, turned 270°, heading « in America' · Other good lies · Janan Ganesh » (« Only » is lost over the photo).
Trial page « Article ft 2026 2811 »: 2 pages, 528 + 857 words, ≈ 5 s each, no heading (none clear in the top third;
the old guess was a line from another article). The § 6 « did not end » on that page was Claude's own bug (below),
not the drawing. Still open: a page in French; the end of a page that curves away is garbled (trial page 2, last
lines); a misread letter is not yet marked on the card.

Three bugs of the first build, all fixed the same day: `--psm 0` prints the orientation on stderr (read from stdout,
the page was read on its side); the cleaned page went out with three colour channels declared as one (scrambled
picture); Tesseract looks up its « tsv » output setting in the language folder (the new one lacked `configs`, so
plain text came back).

## 1. Which kind of thing, which home, what changes

- **Kind:** the reading step of the PC agent (`scripts/ai-agent/scan.mjs`). No new record, no new door, no SQL.
- **Home:** the PC agent; the job (`ai_job` kind `scan`), the Vault document and the Journal card stay as they are.
- **What changes:** which program turns a page photo into text. Today a vision model (`qwen2.5vl:7b`) writes the text.
  Proposed: Tesseract, a free text reader (OCR) used by libraries and archives, finds which way up the page is and
  reads it. The vision model stops writing text.

## 2. What happened (first real scan, 29/11)

Pem's scan of Janan Ganesh, FT 28/11, « Only in America and other good lies » (job 18, one page):

1. The page was stored on its side (1 600 × 1 200, a quarter turn left). The model went round in circles in 34 s; the
   loop guard threw the text away and marked the page « not read ». Pem was not shown that the page lay on its side,
   and turning it is not his job.
2. Turned by hand on the PC — **upside down, Claude's mistake** (a quarter turn the wrong way) — the same model read
   a few lines, then **made up sentences** (« the "baby" gene », « Japan's market-size recession ») and repeated one
   until it ran out (163 s, 4 734 words). The loop guard catches repeats; nothing catches invented text.
3. Truly upright (proof run, §6), the model read cleanly in 55 s but **left out a whole column** (« social order … »
   to « … what else », ≈ 110 words: « Plato » is not in its text), without saying so.

The trial of 29/11 morning (« Article ft 2026 2811 ») read well: a flat, upright page. A curved newspaper page
photographed at an angle, with columns and shadow, is the ordinary case and it fails.

## 3. Proposed reader

| Step | Who does it | Why |
|---|---|---|
| Which way up | Tesseract's orientation detection (`--psm 0`) | Reads the letter shapes; the vision model could not tell (trial notes in `scan.mjs`) |
| Straighten, light | `sharp` on the PC: turn, greyscale, even out the light | Tesseract reads clean black on white best |
| Columns | Tesseract's page layout; if it mixes columns, cut the page by its white gutters first and read each column alone | The field's usual fix for newspaper pages |
| Text | Tesseract, English + French (`eng+fra`) | Misreads a letter at worst; never writes a sentence that is not on the page |
| Confidence | Tesseract's word confidence → a page under a threshold is marked « read badly — check » | The card says so instead of passing doubtful text on |

The vision model may come back later for what Tesseract cannot do (handwriting, a layout to describe), never as the
writer of a scan's text without a mark saying so.

## 4. Proof before anything changes (scenario Pem can check)

1. Pem OKs the download: Tesseract for Windows from Mannheim University Library (UB Mannheim, the source the
   Tesseract project points to; also on winget as `UB-Mannheim.TesseractOCR`), ≈ 50 MB, with the English and French
   language files. Exact version read on their page at download time.
2. On the PC, nothing written to the database: Tesseract reads the Ganesh page as stored (on its side).
   Pass = it finds the turn by itself, the text follows the columns, no invented sentence (checked line by line
   against the photo), time per page noted.
3. Same on the morning trial page and on one page in French.
4. Only then: a change to `scan.mjs` (one commit, Flow trace: the job result → the Journal card → « Mettre dans le
   Journal » — the card's shape does not change), proved on the throwaway copy, then job 18 read again for real.

If step 2 fails (columns mixed, curve too strong), next tries in order: cut columns by their gutters; flatten the
curve; then a stronger model. Each is reported to Pem before the next.

## 6. Proof run 2026-11-29 (PC, nothing written to the database)

Tesseract 5.4.0.20240606 installed with Pem's OK (winget `UB-Mannheim.TesseractOCR`, installer hash verified;
English + orientation data only — French not yet added). Page: the Ganesh scan as stored in the Vault (1 600 × 1 200).

| Step | Result |
|---|---|
| Orientation (`--psm 0`) on the page as stored | « Rotate: 270 », confidence 4.7 → turned that way the page is upright (checked by eye; Tesseract on the turned page answers 0, confidence 11.5). On the 1 200 px copy the confidence fell to 0.02: read at full size |
| Text, page as is (`--psm 3`) | 1 s, 608 words, lines lost in the shadow of the fold |
| Text, light evened out (grey ÷ heavy blur, 3 200 px wide) | ≈ 2 s, 774 words, mean word confidence 91; every column, in order (title, three columns, the pull quote, the e-mail at the end) |
| Faults left | ≈ 20 letter slips (« froma », « 30 » for « go », « | » from column rules), and a few noise lines from the photo and the headline over the portrait — all low confidence, so they can be dropped or marked |
| Invented text | none found |
| Vision model, same upright page | 55 s, 637 words, clean, **one column missing** (§2.3) |

Reading: Tesseract wins on this page — it turns the page itself, misses nothing, and its slips are visible and
scored. Next before any code: the morning's trial page, one French page (needs `fra.traineddata`, a second
download from the Tesseract project's own `tessdata` repository — ask first), and one page with a strong curve.

**Second page, same day — « Article ft 2026 2811 » page 1** (big headline, drawn illustration, the back page showing
through): the turn was found right; the reading **did not end** — Tesseract worked over 5 minutes on the drawing's
lines and was stopped. Needed in the build: a time limit per page (≈ 60 s) and a page that runs over it marked
« not read — too long », never left hanging; perhaps text areas found first, the picture skipped. Page 2 not run yet.
French: `fra.traineddata` (14 MB, tesseract-ocr/tessdata) is on the PC (`%LOCALAPPDATA%\pem-tessdata`); no French
page in the Vault yet — Pem scans one.

## 5. Open, for Pem

- Pages read badly: show the text marked « check », or keep it off the card until Pem looks at the photo?
- The PC agent runs only when started. A regular pass while the PC is on (Task Scheduler) is still Pem's call
  (STATE, 29/11).
- File names: scan day first, then Pem's title in plain words (e.g. `2026-11-29_scan_Ganesh-FT-2026-11-28`) — to be
  OK'd; the key pattern in `scan.mjs` (`SCAN_KEY_RE`) and `submitDocScanCapture` change together.

## Sources

- UB Mannheim Windows installers: https://github.com/UB-Mannheim/tesseract/wiki
- Tesseract downloads note (points to UB Mannheim for Windows): https://github.com/tesseract-ocr/tessdoc/blob/main/Downloads.md
- Page segmentation modes (psm 0 / 1 / 3 / 4 / 6): https://pyimagesearch.com/2021/11/15/tesseract-page-segmentation-modes-psms-explained-how-to-improve-your-ocr-accuracy/
- Columns on newspaper pages, cut by gutters first (forum, 2016, dated): https://groups.google.com/g/tesseract-ocr/c/4JruAToLD84
