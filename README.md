# Chemistry Question Bank

A static HKDSE chemistry question library built from the supplied PDFs in `Chem question bank for revision/`. It indexes each source document and includes answer-keyed multiple-choice and assertion-reason questions with original-page references. Practice quizzes support chapter selection, exercise and exam modes, answer review, saved progress, and a DeepSeek tutor.

## Run locally

Serve this directory over HTTP so the catalogue and PDFs can load in the browser.

```sh
node scripts/build-catalog.mjs
python3 -m http.server 4173
```

Open `http://localhost:4173`.

To regenerate the question catalog after changing source PDFs, run `node scripts/build-catalog.mjs`, then `swift scripts/extract-quiz-questions.swift`, and finish with `node scripts/validate-quiz-data.mjs` on macOS. The extractor uses PDFKit and preserves source-page references for diagrams and image-based choices. Structured-response question sets remain available as source PDFs in the library.

`node scripts/validate-workspace.mjs` checks quiz restoration, question navigation, answer progress, exam-mode source visibility, and the DeepSeek request flow.

DeepSeek tutoring uses the browser user's API key. A key entered in the quiz is kept in tab-scoped session storage and is excluded from local backups.

## Publish with GitHub Pages

The workflow in `.github/workflows/pages.yml` builds and publishes the static site on pushes to `main`. In the repository's GitHub Pages settings, select **GitHub Actions** as the deployment source. The workflow generates a catalogue from the actual PDF filenames and includes the supplied documents in the published site.
