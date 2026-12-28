# Chemistry Question Bank

The Chemistry workspace opens at `#home` under `/chemQB/`. The hash routes `#library`, `#quiz`, `#saved`, `#collection/<id>`, `#sources` and `#settings` use the DSE Study Library interface. `questions.mjs` joins the Aristo PDF catalogue, the existing answer-keyed questions and the source page index by stable source and question IDs. Multiple choice and assertion-reason items use the supplied keys. Written questions use the original marking schemes for self-assessment. Question and answer images are cropped from the source PDFs on demand.

The current index has 5,026 questions from 183 PDFs across 60 chapters, sample papers and supplementary files. It includes 3,689 auto-marked questions and 1,337 written questions. A shared introduction with two separately keyed subquestions counts as two quiz items. The interface is adapted from the DSE-Note study workspace. Original question text stays in English.

## Run locally

Use Node.js 22 or later. Serve the static build over HTTP for relative URLs, JSON, modules and PDF workers.

```sh
node scripts/build-catalog.mjs
node scripts/validate-quiz-data.mjs
node scripts/validate-workspace.mjs
node scripts/build-site.mjs
python3 -m http.server 4173 --directory dist --bind 127.0.0.1
```

Open `http://localhost:4173`.

To run the desktop, tablet and phone workflows with Playwright and its Chromium browser installed, run `node scripts/browser.mjs http://localhost:4173/`. Tests use fresh browser contexts, mock the DeepSeek request and save screenshots and test downloads in the temporary `chemqb-check` folder. A second argument overrides that folder.

## Update question data

After changing the PDFs, regenerate the catalogue first. On macOS run `swift scripts/extract-quiz-questions.swift` to refresh the legacy PDFKit quiz keys, then `python3 scripts/index-pages.py` with `pypdfium2` installed to update `page-index.json`. This index records PDF regions and adds written, paired and supplementary items. Re-run the validation and build commands above. Review changed pages, especially any with a new printed layout. The checked-in indexes allow Pages builds to run without PDFKit or Python.

## Progress and privacy

The browser stores a single resumable quiz, the latest results, up to 50 session summaries, question and document bookmarks, collections, selected paper items, recent documents and preferences. The library reads earlier `chemqb-state-v1` progress and accepts previous JSON backups. A finished quiz contributes incorrect multiple-choice answers to the mistake notebook. Paper exports use the original question images and support up to 100 selected items with optional keys.

DeepSeek is optional. A learner can add a key in the quiz or settings. It stays in tab-scoped session storage and is excluded from backups. Each request sends the current question text, the learner’s response and recent chat messages for that question. The source key and explanation are included only after feedback becomes available. Diagrams are not sent. The tutor is prompted for hints during an exam, but its replies cannot be guaranteed to omit solutions. This is a self-study tool. The question and answer files are public on a published Pages site.

## Publish with GitHub Pages

The workflow in `.github/workflows/pages.yml` validates and publishes `dist/` on pushes to `main` with GitHub Actions as the Pages deployment source. The build includes all indexed PDFs, study assets and the derived question and marking data. Font and bundled library licenses are in `assets/DM-Sans-OFL.txt` and `vendor/LICENSES.txt`.
